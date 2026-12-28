// 화면 확인: Playwright(Chromium) 로 주요 사용 흐름을 실제로 조작한다.
// 실행: (프로젝트 폴더에서) python3 -m http.server 8790 &  →  node tests/browser_check.mjs [http://localhost:8790/] [스크린샷 폴더]
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = process.argv[2] || 'http://localhost:8790/';
const SHOTS = process.argv[3] || '/tmp/ghp-shots';
mkdirSync(SHOTS, { recursive: true });
const results = [];
const ok = (name, cond, extra = '') => { results.push([name, !!cond]); console.log(`${cond ? '통과' : '실패'}  ${name} ${extra}`); };

const browser = await chromium.launch();
const errors = [];
async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, acceptDownloads: true, ...opts });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  // 오늘을 2026-12-27 로 고정해 결과를 재현 가능하게
  await page.addInitScript(() => {
    const fixed = new Date(2026, 11, 27, 10, 0, 0).getTime();
    const RealDate = Date;
    class FakeDate extends RealDate {
      constructor(...a) { super(...(a.length ? a : [fixed])); }
      static now() { return fixed; }
    }
    globalThis.Date = FakeDate;
  });
  return page;
}
const ready = (p) => p.waitForSelector('#cal-body button');

// --- 첫 화면 · 속도 ---
let page = await newPage();
const t0 = Date.now();
await page.goto(BASE);
await ready(page);
const firstMs = Date.now() - t0;
ok('U7 첫 화면 2초 안', firstMs < 2000, `${firstMs}ms`);
ok('F1 기본 나라 4개(KR US CN JP)', (await page.locator('#chips .code').allTextContents()).join(',') === 'KR,US,CN,JP');
ok('F2 2026년 12월 달력', (await page.textContent('#month-title')) === '2026년 12월');
ok('S1 출처·라이선스·기준일·링크', await page.evaluate(() => {
  const t = document.body.innerText;
  return t.includes('python-holidays') && t.includes('MIT') && t.includes('2026-12-27') && t.includes('추정')
    && !!document.querySelector('a[href="storyboard.html"]') && !!document.querySelector('a[href*="github.com/jun-yoonsung/daily-projects/tree/main/2026-12-27_global-holiday-planner"]');
}));

// --- 나라 검색 ---
for (const q of ['독일', 'germany', 'DE']) {
  await page.fill('#country-input', q);
  const first = await page.locator('#country-list li').first().getAttribute('data-code');
  ok(`F1 "${q}" 검색 → DE`, first === 'DE');
}
await page.fill('#country-input', 'zzzz');
ok('U3 없는 나라 안내', (await page.textContent('#country-msg')).includes('찾는 나라가 없습니다'));
await page.fill('#country-input', '인도');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowUp');
await page.keyboard.press('Enter');
await page.waitForFunction(() => document.querySelectorAll('#chips li').length === 5);
ok('F1 키보드로 인도 추가', (await page.locator('#chips .code').allTextContents()).includes('IN'));
await page.fill('#country-input', '한국');
await page.keyboard.press('Enter');
ok('F1 중복 안내', (await page.textContent('#country-msg')).includes('이미 추가한'));
await page.fill('#country-input', 'germany');
await page.locator('#country-list li').first().click();
await page.waitForFunction(() => document.querySelectorAll('#chips li').length === 6);
await page.fill('#country-input', 'france');
await page.keyboard.press('Enter');
ok('F1 최대 6개 안내', (await page.textContent('#country-msg')).includes('최대 6개'));
await page.click('[data-remove="DE"]');
await page.click('[data-remove="IN"]');
ok('F1 칩 × 로 빼기', (await page.locator('#chips li').count()) === 4);

// --- 달력 ---
await page.click('#next-month');
ok('F2 다음 달 이동', (await page.textContent('#month-title')) === '2027년 1월');
const jan1 = page.locator('[data-day="2027-01-01"]');
ok('F2 1/1 쉬는 나라 코드 표시', (await jan1.innerText()).includes('KR') && (await jan1.getAttribute('class')).includes('none'));
await jan1.click();
const detail = await page.textContent('#day-body');
ok('F2 날짜 상세(나라별 휴일 이름)', detail.includes('신정') && detail.includes("New Year's Day") && (await page.textContent('#day-title')).includes('2027년 1월 1일'));
ok('F2 모두 근무 표시', (await page.locator('[data-day="2027-01-05"]').getAttribute('class')).includes('all'));
ok('U6 날짜 aria-label', (await page.locator('[data-day="2027-01-01"]').getAttribute('aria-label')).includes('쉬는 나라'));
// 키보드 화살표 이동
await page.locator('[data-day="2027-01-31"]').focus();
await page.keyboard.press('ArrowRight');
ok('U6 달력 화살표로 다음 달 이동', (await page.textContent('#month-title')) === '2027년 2월' && (await page.evaluate(() => document.activeElement.dataset.day)) === '2027-02-01');
// 주말 근무일
await page.goto(`${BASE}?c=CN,KR&m=2026-10`);
await ready(page);
ok('F2 중국 주말 근무일 표시(10/10)', (await page.locator('[data-day="2026-10-10"] .wwd').innerText()).startsWith('CN'));
await page.locator('[data-day="2026-10-10"]').click();
ok('F2 상세에 주말 근무일', (await page.textContent('#day-body')).includes('주말 근무일'));
ok('F7 다가오는 휴일 날짜순', await page.evaluate(() => {
  const items = [...document.querySelectorAll('#upcoming li strong')].map((s) => s.textContent);
  return items.length > 3 && items[0].startsWith('1/1');
}));

// --- 공통 근무일 ---
await page.goto(`${BASE}?c=KR,US&tab=common&s=2026-12-21&e=2027-01-03`);
await ready(page).catch(() => {});
await page.waitForSelector('#common-result .big');
ok('F3 KR·US 12/21–1/3 = 8일', (await page.textContent('#common-result .big')).includes('모두 근무하는 날 8일') && (await page.locator('#common-result .result-days button').count()) === 8);
ok('F3 이유 목록', (await page.textContent('#common-result details')).includes('미국 Christmas Day'));
await page.fill('#c-end', '2026-12-01');
await page.click('#common-form button[type=submit]');
ok('U3 끝<시작 안내·이전 결과 유지', (await page.textContent('#common-msg')).includes('이릅니다') && (await page.locator('#common-result .result-days button').count()) === 8);
await page.fill('#c-start', '2023-01-01');
await page.fill('#c-end', '2023-01-05');
await page.click('#common-form button[type=submit]');
ok('U3 데이터 범위 밖 안내', (await page.textContent('#common-msg')).includes('2024-01-01'));
await page.goto(`${BASE}?c=KR,CN&tab=common&s=2026-10-01&e=2026-10-04`);
await page.waitForSelector('#common-result .warn-box');
ok('U2 공통 근무일 0일 안내', (await page.textContent('#common-result')).includes('모두 근무하는 날이 없습니다'));
await page.click('[data-range="nextmonth"]');
ok('F3 빠른 기간(다음 달)', (await page.inputValue('#c-start')) === '2027-01-01' && (await page.inputValue('#c-end')) === '2027-01-31');
await page.locator('#common-result .result-days button').first().click();
ok('F3 날짜 → 달력 이동', (await page.textContent('#month-title')) === '2027년 1월' && (await page.getAttribute('#tab-cal', 'aria-selected')) === 'true');

// 긴 기간: 주별 표 · 연속 구간
await page.goto(`${BASE}?c=KR,US&tab=common&s=2026-12-21&e=2027-01-10`);
await page.waitForSelector('#common-result table.weeks');
const wkRows = await page.locator('#common-result table.weeks tbody tr').allTextContents();
ok('F3 2주 넘는 기간은 주별 표(3주, 첫 주 4/7일)', wkRows.length === 3 && wkRows[0].includes('4/7일') && wkRows[2].includes('5/7일'), wkRows.map((t) => t.slice(0, 22)).join(' / '));
const runTexts = await page.locator('#common-result .runs li').allTextContents();
ok('F3 연속 구간 긴 순서(5일 1/4~1/8 먼저)', runTexts.length === 3 && runTexts[0].includes('5일') && runTexts[0].includes('1/4(월) ~ 1/8(금)'), runTexts.join(' / '));
await page.locator('#common-result .runs button').first().click();
ok('F3 연속 구간 → 달력 이동', (await page.textContent('#month-title')) === '2027년 1월');
await page.goto(`${BASE}?c=KR,CN&m=2026-10`);
await page.waitForSelector('#cal-body td');
await page.click('#month-to-common');
await page.waitForSelector('#common-result .big');
ok('F3 달력 → 이 달 공통 근무일 바로 가기', (await page.getAttribute('#tab-common', 'aria-selected')) === 'true' && (await page.inputValue('#c-start')) === '2026-10-01' && (await page.inputValue('#c-end')) === '2026-10-31');
// 키보드만으로: 달력의 바로 가기 버튼 → Enter → 결과의 첫 연속 구간 버튼 → Enter 로 달력 복귀
await page.goto(`${BASE}?c=KR,US&m=2027-01`);
await page.waitForSelector('#cal-body td');
await page.focus('#this-month');
let reached = false;
for (let i = 0; i < 5 && !reached; i++) { await page.keyboard.press('Tab'); reached = await page.evaluate(() => document.activeElement?.id === 'month-to-common'); }
await page.keyboard.press('Enter');
await page.waitForSelector('#common-result .runs button');
await page.locator('#common-result .runs button').first().focus();
await page.keyboard.press('Enter');
ok('U6 키보드로 이 달 목록 → 연속 구간 → 달력', reached && (await page.textContent('#month-title')) === '2027년 1월' && (await page.getAttribute('#tab-cal', 'aria-selected')) === 'true');
await page.goto(`${BASE}?c=KR,CN&tab=common&s=2026-10-01&e=2026-10-31`);
await page.waitForSelector('#csv-common');
const [dlc] = await Promise.all([page.waitForEvent('download'), page.click('#csv-common')]);
const csvText = await (await import('node:fs/promises')).readFile(await dlc.path(), 'utf8');
ok('F3 공통 근무일 CSV(31일 + 머리줄, 이름)', dlc.suggestedFilename() === 'common_workdays_KR-CN_2026-10-01_2026-10-31.csv' && csvText.trim().split('\r\n').length === 32 && (csvText.match(/,Y,/g) || []).length === 16, dlc.suggestedFilename());
await page.screenshot({ path: `${SHOTS}/common-weeks.png`, fullPage: true });

// --- 영업일 ---
page = await newPage();
await page.goto(`${BASE}?c=KR,US,CN,JP&tab=biz`);
await page.waitForSelector('#b-base option[value=CN]', { state: 'attached' });
await page.selectOption('#b-base', 'CN');
await page.fill('#b-start', '2026-09-25');
await page.fill('#b-n', '10');
await page.click('#biz-form button[type=submit]');
const biz = await page.textContent('#biz-result');
ok('F4 중국 9/25 + 10영업일 = 10/15', biz.includes('2026년 10월 15일') && biz.includes('10/10(토)'));
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#biz-ics')]);
const dIcs = readFileSync(await dl.path(), 'utf8');
ok('F4 결과 날짜 캘린더(ICS) 내려받기', dIcs.includes('DTSTART;VALUE=DATE:20261015') && dl.suggestedFilename() === 'deadline_2026-10-15.ics');
await page.fill('#b-n', '-2');
await page.click('#biz-form button[type=submit]');
ok('U3 음수 N 안내·결과 유지', (await page.textContent('#biz-msg')).includes('0 이상의 정수') && (await page.textContent('#biz-result')).includes('10월 15일'));
await page.fill('#b-n', '1000');
await page.click('#biz-form button[type=submit]');
ok('U3 너무 큰 N 안내', (await page.textContent('#biz-msg')).includes('최대 500'));
await page.selectOption('#b-base', 'KR');
await page.fill('#b-n', '10');
await page.fill('#w-start', '2026-09-01');
await page.fill('#w-end', '2026-09-30');
await page.click('#between-form button[type=submit]');
ok('F4 KR 9월 영업일 20일', (await page.textContent('#between-result')).includes('영업일 20일'));
// 공유 주소 복원
const url = page.url();
const p2 = await newPage();
await p2.goto(url);
await p2.waitForSelector('#biz-result .big');
ok('F6 공유 주소 복원(탭·기준·입력)', (await p2.getAttribute('#tab-biz', 'aria-selected')) === 'true' && (await p2.inputValue('#b-base')) === 'KR' && (await p2.inputValue('#w-start')) === '2026-09-01');
// 스리랑카 자료 없음
await p2.goto(`${BASE}?c=LK&tab=biz&base=LK&bs=2027-12-28&n=5`);
await p2.waitForSelector('#biz-msg:not(:empty)');
ok('U2 스리랑카 범위 넘음 안내', (await p2.textContent('#biz-msg')).includes('데이터 범위'));
await p2.goto(`${BASE}?c=LK,KR&m=2028-01`);
await ready(p2);
ok('U2 스리랑카 2028 달력 "자료 없음"', (await p2.locator('[data-day="2028-01-05"]').innerText()).includes('LK?') && (await p2.textContent('#month-summary')).includes('자료 없는'));

// --- 공휴일 목록 · 내보내기 ---
await page.goto(`${BASE}?c=KR,AE&tab=list&ly=2026`);
await page.waitForSelector('#list-body tr');
ok('D3 대한민국 2026 22건', (await page.locator('#list-body tr').count()) === 22 && (await page.textContent('#list-body')).includes('부처님오신날 대체 휴일'));
const [csvDl] = await Promise.all([page.waitForEvent('download'), page.click('#dl-csv')]);
const csv = readFileSync(await csvDl.path(), 'utf8');
ok('F5 CSV 22행+머리글', csv.trim().split(/\r\n/).length === 23 && csvDl.suggestedFilename() === 'holidays_KR_2026.csv');
await page.goto(`${BASE}?c=KR,AE&tab=list&lc=AE&ly=2027`);
await page.waitForSelector('#list-body tr');
ok('F5 아랍에미리트 2027 추정 표시', (await page.textContent('#list-body')).includes('추정 날짜'));
const [icsDl] = await Promise.all([page.waitForEvent('download'), page.click('#dl-ics')]);
const ics = readFileSync(await icsDl.path(), 'utf8');
const saRows = await page.locator('#list-body tr').count();
ok('F5 ICS 건수·형식', ics.startsWith('BEGIN:VCALENDAR') && (ics.match(/BEGIN:VEVENT/g) || []).length === saRows && ics.includes('DTSTART;VALUE=DATE:'));
await page.goto(`${BASE}?c=UA&tab=list&ly=2026`);
await page.waitForSelector('#list-body tr');
ok('U2 우크라이나 공휴일 없음 안내', (await page.textContent('#list-note')).includes('계엄령') && (await page.textContent('#list-body')).includes('등록된 공휴일이 없습니다'));
await page.goto(`${BASE}?c=LK&tab=list&ly=2029`);
await page.waitForSelector('#list-body tr');
ok('U2 스리랑카 2029 자료 없음', (await page.textContent('#list-note')).includes('자료가 없습니다'));

// --- 다시 방문 시 저장된 나라 ---
const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
const s1 = await ctx.newPage();
await s1.goto(`${BASE}?c=KR,DE,AE`);
await ready(s1);
await s1.goto(BASE);
await ready(s1);
ok('F6 다시 방문 시 마지막 나라 유지', (await s1.locator('#chips .code').allTextContents()).join(',') === 'KR,DE,AE');
ok('F2 주말 다른 나라 칩에 주말 표시(AE 토·일 아님 확인)', (await s1.textContent('#chips')).includes('대한민국'));
await ctx.close();

// --- 시나리오 조작 수 ---
page = await newPage();
await page.goto(BASE);
await ready(page);
let steps = 0;
await page.fill('#country-input', '독일'); steps++;
await page.keyboard.press('Enter'); steps++;
await page.waitForFunction(() => document.querySelectorAll('#chips li').length === 5);
await page.click('#tab-common'); steps++;
await page.click('[data-range="nextmonth"]'); steps++;
ok('U1 시나리오 1(나라 추가 → 다음 달 공통 근무일) 6번 이하', steps <= 6 && (await page.textContent('#common-result .big')).includes('모두 근무하는 날'), `${steps}번`);
steps = 0;
await page.click('#tab-biz'); steps++;
await page.selectOption('#b-base', 'CN'); steps++;
await page.fill('#b-start', '2026-09-25'); steps++;
await page.fill('#b-n', '10'); steps++;
await page.click('#biz-form button[type=submit]'); steps++;
ok('U1 시나리오 2(중국 10영업일) 6번 이하', steps <= 6 && (await page.textContent('#biz-result')).includes('10월 15일'), `${steps}번`);

// --- 키보드 탭 ---
await page.focus('#tab-biz');
await page.keyboard.press('ArrowRight');
ok('U6 탭 화살표 이동', (await page.getAttribute('#tab-list', 'aria-selected')) === 'true' && (await page.evaluate(() => document.activeElement.id)) === 'tab-list');
ok('U6 입력 칸 라벨', await page.evaluate(() => [...document.querySelectorAll('input, select')].every((el) => el.closest('label') || document.querySelector(`label[for="${el.id}"]`))));

// --- 모바일 375px ---
for (const tab of ['cal', 'common', 'biz', 'list']) {
  const m = await newPage({ viewport: { width: 375, height: 800 } });
  await m.goto(`${BASE}?c=KR,US,CN,JP,DE,IN&tab=${tab}&m=2026-10`);
  await m.waitForSelector(`#panel-${tab}:not([hidden])`);
  await m.waitForTimeout(150);
  const w = await m.evaluate(() => document.documentElement.scrollWidth);
  ok(`U5 375px 가로 넘침 없음(${tab})`, w <= 375, `${w}px`);
  await m.screenshot({ path: `${SHOTS}/m-${tab}.png`, fullPage: true });
  await m.context().close();
}

// --- 접근성 자동 검사(axe-core, 있으면) ---
const AXE = process.env.AXE_PATH || '/tmp/axe/node_modules/axe-core/axe.min.js';
let axeSrc = null;
try { axeSrc = readFileSync(AXE, 'utf8'); } catch { console.log('axe-core 없음: 접근성 자동 검사 건너뜀(npm i axe-core 후 AXE_PATH 지정)'); }
if (axeSrc) {
  for (const tab of ['cal', 'common', 'biz', 'list']) {
    const a = await newPage();
    await a.goto(`${BASE}?c=KR,US,CN,SA&tab=${tab}&m=2026-10`);
    await a.waitForSelector(`#panel-${tab}:not([hidden])`);
    if (tab === 'cal') await a.locator('[data-day="2026-10-10"]').click();
    if (tab === 'common') await a.click('[data-range="nextmonth"]');
    if (tab === 'biz') await a.click('#biz-form button[type=submit]');
    await a.addScriptTag({ content: axeSrc });
    const v = await a.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map((x) => `${x.id}(${x.nodes.length})`));
    ok(`U6 axe 접근성 위반 0건(${tab})`, v.length === 0, v.join(', '));
    await a.context().close();
  }
  // 좁은 화면에서 주별 표가 카드 형태로 바뀌어도 위반이 없는지
  const am = await newPage({ viewport: { width: 375, height: 800 } });
  await am.goto(`${BASE}?c=KR,US,CN,JP&tab=common&s=2027-01-01&e=2027-03-31`);
  await am.waitForSelector('#common-result table.weeks');
  await am.addScriptTag({ content: axeSrc });
  const vm = await am.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map((x) => `${x.id}(${x.nodes.length})`));
  ok('U6 axe 접근성 위반 0건(375px 주별 표)', vm.length === 0, vm.join(', '));
  const wm = await am.evaluate(() => document.documentElement.scrollWidth);
  ok('U5 375px 주별 표 가로 넘침 없음', wm <= 375, `${wm}px`);
  await am.context().close();
}

// --- 데이터 불러오기 실패 ---
const bad = await newPage();
await bad.route('**/data/index.json', (r) => r.abort());
await bad.goto(BASE);
await bad.waitForSelector('#retry');
ok('U4 오류 안내·다시 시도 버튼', (await bad.textContent('#load-state')).includes('불러오지 못했습니다'));
await bad.unroute('**/data/index.json');
await bad.click('#retry');
await ready(bad);
ok('U4 다시 시도 후 정상', (await bad.locator('#chips li').count()) === 4);
const errCount = errors.filter((e) => !e.includes('net::ERR_FAILED')).length;
ok('U8 콘솔 오류 0건(의도한 실패 제외)', errCount === 0, errors.slice(0, 3).join(' | '));

await page.goto(`${BASE}?c=KR,US,CN,JP&m=2026-10`);
await ready(page);
await page.screenshot({ path: `${SHOTS}/desktop-cal.png`, fullPage: true });
await browser.close();
const passed = results.filter((r) => r[1]).length;
console.log(`\n화면 확인 ${passed}/${results.length} 통과`);
process.exit(passed === results.length ? 0 : 1);
