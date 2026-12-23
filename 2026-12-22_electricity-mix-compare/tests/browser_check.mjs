// 화면 확인: Playwright(Chromium) 로 주요 사용 흐름을 실제로 조작한다.
// 실행: (프로젝트 폴더에서) python3 -m http.server 8765 &  →  node tests/browser_check.mjs [http://localhost:8765/] [스크린샷 폴더]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.argv[3] || '/tmp/emc-shots';
mkdirSync(SHOTS, { recursive: true });
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const y2024 = JSON.parse(readFileSync(path.join(DATA, 'y', '2024.json'), 'utf8'));
const index = JSON.parse(readFileSync(path.join(DATA, 'index.json'), 'utf8'));

const results = [];
const ok = (name, cond, extra = '') => { results.push([name, !!cond, extra]); console.log(`${cond ? '통과' : '실패'}  ${name} ${extra}`); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
let bytes = 0;
page.on('response', async (r) => { if (r.url().includes('/data/')) { try { bytes += (await r.body()).length; } catch { /* 무시 */ } } });

// P1 첫 화면 + U4 속도/크기
const t0 = Date.now();
await page.goto(BASE);
await page.waitForFunction(() => document.getElementById('pName').textContent.includes('대한민국') && document.querySelector('#pBar span'));
const ms = Date.now() - t0;
const firstBytes = bytes;
ok('P1 첫 화면 대한민국 프로필', await page.isVisible('#pArea path.area'), `${ms}ms`);
ok('U4 첫 화면 데이터 100KB 미만', firstBytes < 100_000, `${(firstBytes / 1024).toFixed(1)}KB`);
ok('U4 1초 안에 표시', ms < 1000, `${ms}ms`);
await page.screenshot({ path: `${SHOTS}/01-profile.png`, fullPage: true });

// A3 대한민국 2024 숫자
await page.locator('#pYear').fill('2024');
await page.waitForFunction(() => document.getElementById('pYearOut').textContent === '2024년');
const stats = await page.textContent('#pStats');
const legend = await page.textContent('#pLegend');
ok('A3 대한민국 2024 총발전량·탄소 집약도·석탄', stats.includes('625.4 TWh') && stats.includes('416 g/kWh') && legend.includes('석탄30.5%'), stats.slice(0, 60));

// P3 연도 2010
await page.locator('#pYear').fill('2010');
await page.waitForFunction(() => document.getElementById('pYearOut').textContent === '2010년');
ok('P3 연도 변경 → 2010 값', (await page.textContent('#pStats')).includes('495.0 TWh'));
ok('P3 추이 차트 표시선', (await page.locator('#pArea line.mark').count()) === 1);

// U3 차트 값 읽기: 키보드 ←/→ 와 마우스
await page.focus('#pArea');
await page.keyboard.press('ArrowLeft');
const ro = await page.textContent('#pReadout');
ok('U3 추이 차트 키보드 값 읽기', ro.startsWith('2009년:') && ro.includes('석탄'), ro.slice(0, 40));
await page.keyboard.press('Enter');
await page.waitForFunction(() => document.getElementById('pYearOut').textContent === '2009년');
ok('U3 추이 차트 Enter → 그 해로 이동', true);
const box = await page.locator('#pArea').boundingBox();
await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2);
ok('U3 추이 차트 마우스 값 읽기', /^20(2[3-5])년:/.test(await page.textContent('#pReadout')), await page.textContent('#pReadout'));

// E1 검색 결과 없음
await page.fill('#q-profile', '없는나라');
ok('E1 검색 결과 없음 안내', (await page.textContent('#q-profile-list')).includes('일치하는 나라·지역이 없습니다'));
// P2 검색: 영어 + 화살표 + Enter
await page.fill('#q-profile', 'germ');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
await page.waitForFunction(() => document.getElementById('pName').textContent.includes('독일'));
ok('P2 영어 검색 + 화살표 + Enter → 독일', true);
await page.fill('#q-profile', 'JPN');
await page.keyboard.press('Enter');
await page.waitForFunction(() => document.getElementById('pName').textContent.includes('일본'));
ok('P2 코드 검색 → 일본', true);

// P4 2025 자료 없는 나라 → 마지막 연도
const no2025 = index.find((e) => e.kind === 'country' && e.last === 2024 && e.first <= 2000);
await page.evaluate(() => { location.hash = ''; });
await page.fill('#q-profile', no2025.ko);
await page.keyboard.press('Enter');
await page.waitForFunction((n) => document.getElementById('pName').textContent.includes(n), no2025.ko);
ok('P4 2025 자료 없는 나라 → 2024년', (await page.textContent('#pYearOut')) === '2024년' && (await page.getAttribute('#pYear', 'max')) === '2024', no2025.ko);

// X3 인용 복사
await page.goto(BASE + '#t=profile&c=KOR&y=2024');
await page.reload();
await page.waitForFunction(() => document.getElementById('pYearOut').textContent === '2024년');
await page.click('#pCite');
const clip = await page.evaluate(() => navigator.clipboard.readText());
ok('X3 인용 문구 복사', clip.startsWith('대한민국의 2024년 석탄 비중은 30.5%이다 (출처: Ember (2026)') && await page.isVisible('#toast'), clip.slice(0, 50));

// C1 비교 추가
await page.click('#tab-compare');
for (const q of ['일본', 'Germany', 'FRA']) { await page.fill('#q-compare', q); await page.keyboard.press('Enter'); await page.waitForTimeout(150); }
await page.waitForFunction(() => document.querySelectorAll('#cChips li').length === 4);
ok('C1 4곳 비교 막대·표', (await page.locator('#cBars .cbar').count()) === 4 && (await page.locator('#cTable tbody tr').count()) === 4);
ok('C1 5번째 추가 막힘', await page.isDisabled('#q-compare'));
ok('C3 공통 최근 연도 안내', (await page.textContent('#cYearNote')).includes('가장 최근 해'), await page.textContent('#cYearNote'));
await page.selectOption('#cMetric', 'ci');
await page.waitForFunction(() => document.querySelectorAll('#cLine path.line').length === 4);
ok('C2 탄소 집약도 선 4개·범례', (await page.locator('#cLegend li').count()) === 4);
await page.focus('#cLine');
await page.keyboard.press('ArrowLeft');
const cro = await page.textContent('#cReadout');
ok('C2 선 그래프 키보드 값 읽기(4개국)', cro.split(', ').length === 4 && cro.includes('gCO₂e/kWh'), cro.slice(0, 60));
await page.screenshot({ path: `${SHOTS}/02-compare.png`, fullPage: true });

// X2 CSV
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#cCsv')]);
const csv = readFileSync(await dl.path(), 'utf8');
ok('X2 비교 CSV(BOM·출처·4행)', csv.startsWith('\ufeff# 출처:') && csv.trim().split('\r\n').length === 6 && /^electricity-mix_compare_KOR-JPN-DEU-FRA_20\d\d\.csv$/.test(dl.suggestedFilename()), dl.suggestedFilename());

// X1 공유 주소 새로고침 복원
const url = page.url();
const page2 = await ctx.newPage();
await page2.goto(url);
await page2.waitForFunction(() => document.querySelectorAll('#cLine path.line').length === 4);
ok('X1 공유 주소 → 같은 비교 화면', (await page2.inputValue('#cMetric')) === 'ci' && (await page2.locator('#cChips li').count()) === 4, url.split('#')[1]);
await page2.close();
// 칩 삭제
await page.click('#cChips li:nth-child(4) .x');
await page.waitForFunction(() => document.querySelectorAll('#cChips li').length === 3);
ok('C1 비교에서 빼기', !(await page.isDisabled('#q-compare')));

// R1 순위
await page.click('#tab-rank');
await page.selectOption('#rMetric', 'coal');
await page.selectOption('#rYear', '2024');
await page.waitForFunction(() => document.getElementById('rSentence').textContent.startsWith('2024년 석탄 비중'));
const countries = new Set(index.filter((e) => e.kind === 'country').map((e) => e.code));
const vals = Object.entries(y2024).filter(([c, s]) => countries.has(c) && s.coal !== null);
const kv = y2024.KOR.coal;
const expRank = 1 + vals.filter(([, s]) => s.coal > kv).length;
const sentence = await page.textContent('#rSentence');
ok('R1 대한민국 석탄 순위 = 원본 재계산', sentence.includes(`${vals.length}개 나라 중 대한민국 ${expRank}위`), sentence);
ok('R1 선택 국가 강조', (await page.locator('#rTable tr.focus').count()) === 1);
// R2 필터·정렬
await page.fill('#rMinGen', '10');
await page.waitForFunction((n) => !document.getElementById('rSentence').textContent.includes(`${n}개`), vals.length);
const exp10 = vals.filter(([, s]) => s.gen >= 10);
ok('R2 최소 발전량 10TWh 필터', (await page.textContent('#rSentence')).includes(`${exp10.length}개 나라`), await page.textContent('#rSentence'));
await page.click('[data-sort="value"]');
const firstVal = await page.textContent('#rTable tbody tr:first-child td:nth-child(3)');
ok('R2 값 열 오름차순 정렬', Number(firstVal.replace(/,/g, '')) === Math.min(...exp10.map(([, s]) => s.coal)), firstVal);
await page.uncheck('#rCountries');
await page.waitForFunction(() => document.getElementById('rSentence').textContent.includes('나라·지역'));
ok('R2 지역 포함 토글', true);
await page.fill('#rMinGen', '999999');
await page.waitForFunction(() => document.querySelector('.empty-row'));
ok('R 빈 결과 안내', (await page.textContent('.empty-row')).includes('조건에 맞는 나라가 없습니다'));
await page.fill('#rMinGen', '0');
await page.screenshot({ path: `${SHOTS}/03-rank.png`, fullPage: false });
const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#rCsv')]);
const csv2 = readFileSync(await dl2.path(), 'utf8');
ok('X2 순위 CSV', csv2.includes('대한민국') && csv2.startsWith('\ufeff#') && dl2.suggestedFilename() === 'electricity-mix_rank_coal_2024.csv', dl2.suggestedFilename());
// 이름 클릭 → 프로필
await page.click('#rTable tbody tr:first-child button.link');
await page.waitForFunction(() => !document.getElementById('panel-profile').hidden);
ok('순위 → 프로필 이동', true, await page.textContent('#pName'));

// 키보드 탭 이동
await page.focus('#tab-profile');
await page.keyboard.press('ArrowRight');
ok('U3 탭 화살표 키', (await page.getAttribute('#tab-compare', 'aria-selected')) === 'true');

// E2 잘못된 공유 주소
const pe = await ctx.newPage();
pe.on('pageerror', (e) => errors.push(String(e)));
await pe.goto(BASE + '#c=ZZZ&y=1800');
await pe.waitForFunction(() => !document.getElementById('notice').hidden && document.getElementById('pName').textContent.includes('대한민국'));
ok('E2 잘못된 주소 무시 + 안내', (await pe.textContent('#notice')).includes('ZZZ') && (await pe.textContent('#notice')).includes('1800'));
await pe.close();

// U6 출처·링크
const foot = await page.textContent('footer');
ok('U6 출처·라이선스·링크', foot.includes('CC BY 4.0') && foot.includes('Ember') && await page.isVisible('a[href="storyboard.html"]') && await page.isVisible('footer a[href*="github.com/jun-yoonsung"]'));

// U5 콘솔 오류
ok('U5 콘솔 오류 없음', errors.length === 0, errors.join(' | '));

// E3 불러오기 실패 → 다시 시도
const ctx3 = await browser.newContext();
const p3 = await ctx3.newPage();
let block = true;
await p3.route('**/data/index.json', (r) => (block ? r.abort() : r.continue()));
await p3.goto(BASE);
await p3.waitForSelector('#error:not([hidden])');
ok('E3 불러오기 실패 안내', (await p3.textContent('#error')).includes('다시 시도'));
block = false;
await p3.click('#retry');
await p3.waitForFunction(() => document.getElementById('pName').textContent.includes('대한민국'));
ok('E3 다시 시도 → 복구', true);
await ctx3.close();

// C3 연도를 고르지 않은 비교 → 모두 자료가 있는 가장 최근 해
const pc = await ctx.newPage();
await pc.goto(BASE + '#t=compare&c=KOR,JPN,DEU,FRA&m=ci');
await pc.waitForFunction(() => document.querySelectorAll('#cBars .cbar').length === 4);
ok('C3 기본 연도 = 공통 최근 해(2025)', (await pc.inputValue('#cYear')) === '2025' && (await pc.textContent('#cYearNote')).includes('2025년'));
ok('U1 빠른 추가 버튼 비활성(이미 있음·가득 참)', await pc.isDisabled('#cQuick button[data-code="WLD"]') && await pc.isDisabled('#cQuick button[data-code="FRA"]'));
await pc.goto(BASE + '#t=compare&c=KOR&m=ci');
await pc.reload();
await pc.waitForFunction(() => document.querySelectorAll('#cBars .cbar').length === 1);
for (const c of ['WLD', 'JPN', 'DEU']) { await pc.click(`#cQuick button[data-code="${c}"]`); await pc.waitForTimeout(100); }
await pc.waitForFunction(() => document.querySelectorAll('#cBars .cbar').length === 4);
ok('U1 빠른 추가 3번으로 4곳 비교', (await pc.textContent('#cChips')).includes('세계'));
await pc.goto(BASE + '#t=compare&c=KOR,ABW&m=ci');
await pc.reload();
await pc.waitForFunction(() => document.querySelectorAll('#cBars .cbar').length === 2);
ok('C3 마지막 연도가 다른 나라 → 2024', (await pc.inputValue('#cYear')) === '2024');
await pc.close();

// U1 쉼표로 여러 곳 한꺼번에 추가 + 별칭 검색
const pu = await ctx.newPage();
pu.on('pageerror', (e) => errors.push(String(e)));
await pu.goto(BASE + '#t=compare&c=KOR&m=ci');
await pu.reload();
await pu.waitForFunction(() => document.querySelectorAll('#cBars .cbar').length === 1);
await pu.fill('#q-compare', '일본, 독일, 프랑스');
const prev = await pu.textContent('#q-compare-list');
ok('U1 여러 곳 미리보기', prev.includes('Enter: 일본, 독일, 프랑스 추가'), prev);
ok('U3 여러 곳 미리보기를 화면 읽기 프로그램이 읽음(aria-activedescendant)', (await pu.getAttribute('#q-compare', 'aria-activedescendant')) === 'q-compare-list-multi');
await pu.keyboard.press('Enter');
await pu.waitForFunction(() => document.querySelectorAll('#cBars .cbar').length === 4);
ok('U3 비교 막대 aria-label 에 나라 이름', (await pu.getAttribute('#cBars .cbar:nth-child(2) [role=img]', 'aria-label')).startsWith('일본 발전원 비중: 석탄'));
ok('U1 쉼표 입력 1번으로 4곳 비교', (await pu.inputValue('#q-compare')) === '' && (await pu.textContent('#cChips')).includes('프랑스'));
await pu.click('#cChips li:nth-child(4) .x');
await pu.click('#cChips li:nth-child(3) .x');
await pu.waitForFunction(() => document.querySelectorAll('#cChips li').length === 2);
await pu.fill('#q-compare', '일본, 없는나라, 미국, 영국, 중국');
await pu.keyboard.press('Enter');
await pu.waitForFunction(() => document.querySelectorAll('#cChips li').length === 4);
const toastTxt = await pu.textContent('#toast');
ok('U1 여러 곳: 중복·못 찾음·한도 안내, 못 찾은 이름만 남김', (await pu.inputValue('#q-compare')) === '없는나라' && toastTxt.includes('이미 있음: 일본') && toastTxt.includes('찾지 못함: 없는나라') && toastTxt.includes('제외: 중국'), toastTxt);
await pu.click('#tab-profile');
await pu.fill('#q-profile', '한국');
ok('U1 "한국" 검색 → 대한민국', (await pu.textContent('#q-profile-list li:first-child')).includes('대한민국'));
await pu.fill('#q-profile', 'us');
await pu.keyboard.press('Enter');
await pu.waitForFunction(() => document.getElementById('pName').textContent.includes('미국'));
ok('U1 "us" 검색 → 미국', true);
// 프로필에서 고른 연도를 비교가 이어받을 때: 이유 안내 + 최근 해로 돌아가기
await pu.goto(BASE + '#t=profile&c=KOR,JPN&y=2010');
await pu.reload();
await pu.waitForFunction(() => document.getElementById('pYearOut').textContent === '2010년');
await pu.click('#tab-compare');
await pu.waitForFunction(() => document.querySelectorAll('#cBars .cbar').length === 2);
const yn = await pu.textContent('#cYearNote');
ok('U1 이어받은 연도 안내', (await pu.inputValue('#cYear')) === '2010' && yn.includes('프로필에서 고른 해'), yn);
await pu.click('#cYearNote button');
await pu.waitForFunction(() => document.getElementById('cYear').value === '2025');
ok('U1 최근 해로 버튼 → 2025, 포커스는 연도 선택으로', (await pu.textContent('#cYearNote')).includes('가장 최근 해(2025년)입니다') && (await pu.evaluate(() => document.activeElement.id)) === 'cYear');
await pu.close();

// U1 시나리오 1–3 을 첫 방문 상태(주소 해시 없음)에서 실제 조작 수로 따라 하기
{
  const ctxU = await browser.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true });
  await ctxU.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
  const s = await ctxU.newPage();
  s.on('pageerror', (e) => errors.push(String(e)));
  let n = 0;
  // 시나리오 1: 첫 화면에서 한국 석탄 비중 확인 → 인용 복사
  await s.goto(BASE);
  await s.waitForFunction(() => document.getElementById('pName').textContent.includes('대한민국') && document.querySelector('#pBar span'));
  const seesCoal = (await s.textContent('#pLegend')).includes('석탄');
  await s.click('#pCite'); n++;
  const c1 = await s.evaluate(() => navigator.clipboard.readText());
  ok(`U1 시나리오 1 조작 ${n}번(≤5)`, seesCoal && /^대한민국의 \d{4}년 석탄 비중은 [\d.]+%이다 \(출처:/.test(c1) && n <= 5, c1.slice(0, 40));
  // 시나리오 2: 비교 탭 → 일본·독일·프랑스 → (기본 지표 탄소 집약도) → CSV → 공유
  n = 0;
  await s.click('#tab-compare'); n++;
  await s.fill('#q-compare', '일본, 독일, 프랑스'); await s.keyboard.press('Enter'); n++;
  await s.waitForFunction(() => document.querySelectorAll('#cLine path.line').length === 4);
  const isCi = (await s.inputValue('#cMetric')) === 'ci';
  const [d] = await Promise.all([s.waitForEvent('download'), s.click('#cCsv')]); n++;
  await s.click('#cShare'); n++;
  const shared = await s.evaluate(() => navigator.clipboard.readText());
  ok(`U1 시나리오 2 조작 ${n}번(≤5)`, isCi && d.suggestedFilename().endsWith('.csv') && shared.includes('c=KOR,JPN,DEU,FRA') && n <= 5, [isCi, d.suggestedFilename(), shared.split('#')[1]].join(' '));
  // 시나리오 3: 순위 탭 → 원자력 비중 → 최소 발전량 10
  n = 0;
  await s.click('#tab-rank'); n++;
  await s.selectOption('#rMetric', 'nuclear'); n++;
  await s.fill('#rMinGen', '10'); n++;
  await s.waitForFunction(() => /원자력 비중/.test(document.getElementById('rSentence').textContent) && /대한민국 \d+위/.test(document.getElementById('rSentence').textContent));
  const ry = Number(await s.inputValue('#rYear'));
  const yd = JSON.parse(readFileSync(path.join(DATA, 'y', `${ry}.json`), 'utf8'));
  const cs = new Set(index.filter((e) => e.kind === 'country').map((e) => e.code));
  const pool = Object.entries(yd).filter(([c, v]) => cs.has(c) && v.nuclear !== null && v.gen >= 10);
  const kr = 1 + pool.filter(([, v]) => v.nuclear > yd.KOR.nuclear).length;
  const sent3 = await s.textContent('#rSentence');
  ok(`U1 시나리오 3 조작 ${n}번(≤5), 순위 = 원본 재계산`, sent3.includes(`${pool.length}개 나라 중 대한민국 ${kr}위`) && n <= 5, sent3);
  await ctxU.close();
}

// P6 변화 요약: 원본으로 다시 계산한 값과 같고, 기준(5/10/20년)을 바꿀 수 있고, 앞선 해가 없으면 안내
{
  const pv = await ctx.newPage();
  pv.on('pageerror', (e) => errors.push(String(e)));
  await pv.goto(BASE + '#t=profile&c=KOR&y=2024');
  await pv.reload();
  await pv.waitForFunction(() => document.querySelectorAll('#pChange tbody tr').length > 0);
  const kor = JSON.parse(readFileSync(path.join(DATA, 'c', 'KOR.json'), 'utf8'));
  const sh = (k, y) => { const i = kor.years.indexOf(y); return (100 * kor[k][i]) / kor.gen[i]; };
  const coalRow = await pv.textContent('#pChange tbody tr:first-child');
  const exp = sh('coal', 2024) - sh('coal', 2014);
  ok('P6 변화 요약 석탄 2014→2024 = 원본 재계산', coalRow.includes(`${sh('coal', 2014).toFixed(1)}%`) && coalRow.includes(`▼ −${Math.abs(exp).toFixed(1)}%p`), coalRow);
  ok('P6 변화 요약 문장', (await pv.textContent('#pChangeLine')).startsWith('2014년 → 2024년(10년 동안)'));
  await pv.selectOption('#pSpan', '20');
  await pv.waitForFunction(() => document.getElementById('pChangeLine').textContent.startsWith('2004년'));
  ok('P6 기준 20년 전으로 바꾸기', true);
  await pv.locator('#pYear').fill('1985');
  await pv.waitForFunction(() => document.getElementById('pChangeLine').textContent.includes('앞선 자료가 없어'));
  ok('P6 앞선 해 없음 안내', await pv.isHidden('#pChange'));
  await pv.close();
}

// R4 고른 나라가 순위에서 빠진 이유
{
  const pr = await ctx.newPage();
  pr.on('pageerror', (e) => errors.push(String(e)));
  await pr.goto(BASE + '#t=rank&c=ABW&rm=nuclear&mg=10');
  await pr.reload();
  await pr.waitForFunction(() => document.getElementById('rSentence').textContent.includes('아루바'));
  ok('R4 빠진 이유: 최소 발전량', (await pr.textContent('#rSentence')).includes('아루바는 총발전량(') && (await pr.textContent('#rSentence')).includes('최소 기준 10 TWh'));
  await pr.goto(BASE + '#t=rank&c=WLD&rm=nuclear');
  await pr.reload();
  await pr.waitForFunction(() => document.getElementById('rSentence').textContent.includes('세계는 지역이라'));
  await pr.uncheck('#rCountries');
  await pr.waitForFunction(() => /세계 \d+위/.test(document.getElementById('rSentence').textContent));
  ok('R4 빠진 이유: 지역 → 국가만 끄면 순위', true, await pr.textContent('#rSentence'));
  await pr.close();
}

// U2 모바일 375px
const ctxM = await browser.newContext({ viewport: { width: 375, height: 800 }, deviceScaleFactor: 1 });
const pm = await ctxM.newPage();
for (const t of ['profile', 'compare', 'rank']) {
  await pm.goto(BASE + `#t=${t}&c=KOR,JPN,DEU,FRA`);
  await pm.reload();
  await pm.waitForTimeout(600);
  const sw = await pm.evaluate(() => document.documentElement.scrollWidth);
  ok(`U2 375px ${t} 가로 스크롤 없음`, sw <= 375, `scrollWidth=${sw}`);
  // 차트 축 글자가 SVG 왼쪽 밖으로 잘리지 않는다(모바일은 글자가 커서 여백이 모자랄 수 있음)
  const clip = await pm.evaluate(() => Math.min(0, ...[...document.querySelectorAll('section:not([hidden]) svg.chart')].map((svg) => {
    const r = svg.getBoundingClientRect();
    return Math.min(...[...svg.querySelectorAll('text')].map((tx) => tx.getBoundingClientRect().left - r.left));
  })));
  ok(`U2 375px ${t} 차트 축 글자 잘림 없음`, clip >= 0, `left=${clip.toFixed(1)}`);
  await pm.screenshot({ path: `${SHOTS}/m-${t}.png`, fullPage: true });
}
await pm.goto(BASE + '#t=compare&c=KOR');
await pm.reload();
await pm.fill('#q-compare', '일본, 독일, 프랑스');
const sw2 = await pm.evaluate(() => document.documentElement.scrollWidth);
ok('U2 375px 여러 곳 미리보기', sw2 <= 375 && await pm.isVisible('#q-compare-list'), `scrollWidth=${sw2}`);
await pm.screenshot({ path: `${SHOTS}/m-multi.png` });
await pm.click('#q-compare-list li.multi');
await pm.waitForFunction(() => document.querySelectorAll('#cBars .cbar').length === 4);
ok('U2 375px 미리보기 눌러 한꺼번에 추가', (await pm.inputValue('#q-compare')) === '');
await ctxM.close();
// 더 작은 폰(320px)과 태블릿(768px)에서도 가로 스크롤 없음
for (const w of [320, 768]) {
  const cw = await browser.newContext({ viewport: { width: w, height: 800 }, deviceScaleFactor: 1 });
  const pw = await cw.newPage();
  for (const t of ['profile', 'compare', 'rank']) {
    await pw.goto(BASE + `#t=${t}&c=KOR,JPN,DEU,FRA`);
    await pw.reload();
    await pw.waitForTimeout(500);
    const sw = await pw.evaluate(() => document.documentElement.scrollWidth);
    ok(`U2 ${w}px ${t} 가로 스크롤 없음`, sw <= w, `scrollWidth=${sw}`);
  }
  await cw.close();
}

await browser.close();
const fail = results.filter((r) => !r[1]);
console.log(`\n${results.length - fail.length}/${results.length} 통과`);
process.exit(fail.length ? 1 : 0);
