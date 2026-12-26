// 화면 확인: Playwright(Chromium) 로 주요 사용 흐름을 실제로 조작한다.
// 실행: (프로젝트 폴더에서) python3 -m http.server 8771 &  →  node tests/browser_check.mjs [http://localhost:8771/] [스크린샷 폴더]
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = process.argv[2] || 'http://localhost:8771/';
const SHOTS = process.argv[3] || '/tmp/ifh-shots';
mkdirSync(SHOTS, { recursive: true });
const results = [];
const ok = (name, cond, extra = '') => { results.push([name, !!cond]); console.log(`${cond ? '통과' : '실패'}  ${name} ${extra}`); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
const ready = () => page.waitForFunction(() => document.querySelector('#pbar span') && !document.getElementById('status').textContent.trim());

// U7 첫 화면
const t0 = Date.now();
await page.goto(BASE);
await ready();
const ms = Date.now() - t0;
ok('U7 첫 화면 2초 안에 표시', ms < 2000, `${ms}ms`);
ok('F1 기본 대한민국 vs 일본', (await page.inputValue('#inA')) === '대한민국' && (await page.inputValue('#inB')) === '일본');

// D2 한국–일본 전적 = 원본 재계산(73경기 38승 21무 14패, 110:66)
const rec = await page.textContent('#record');
ok('D2 한국–일본 전적 원본 일치', /38\s*대한민국 승/.test(rec) && /21\s*무/.test(rec) && /14\s*일본 승/.test(rec) && rec.includes('73경기') && rec.includes('110:66'), rec.slice(0, 50));

// F13 맞대결 득점자(지연 로딩, 원본: 대한민국 1위 Chung Soon-cheon 3골)
await page.waitForSelector('#h2hScorers ol.scorers');
const hsc = await page.textContent('#h2hScorers');
ok('F13 경기 목록에 경기별 득점자 줄', (await page.locator('#listWrap .goals').count()) >= 1, (await page.locator('#listWrap .goals').first().textContent()).slice(0, 40));
ok('F13 맞대결 득점자(한일전) = 원본', /Chung Soon-cheon\s*3골/.test(hsc) && hsc.includes('Toshio Iwatani') && hsc.includes('득점자 기록이 있는'), hsc.replace(/\s+/g, ' ').slice(0, 80));

// F9 최근 맞대결 흐름(최근 5경기 칩 = 글자 집계)
const formLi = await page.locator('#record li', { hasText: '최근 5경기' }).textContent();
const chips = await page.$$eval('#record .form.inline .res', (xs) => xs.map((x) => x.textContent));
const fm = formLi.match(/(\d)승 (\d)무 (\d)패/);
ok('F9 최근 맞대결 5경기 흐름', chips.length === 5 && fm && +fm[1] === chips.filter((c) => c === '승').length && +fm[3] === chips.filter((c) => c === '패').length, formLi.trim().slice(0, 60));
ok('U9 Elo 용어 설명 제공', (await page.textContent('.model:has(summary:text("Elo 점수란?"))')).includes('1500점에서 시작'));

// F4 예측: 합 100%, 장소 변경 반영
const probsOf = async () => (await page.$$eval('#plegend b', (bs) => bs.map((b) => parseInt(b.textContent))));
const pN = await probsOf();
ok('F4 확률 합 ≈ 100%', Math.abs(pN.reduce((a, b) => a + b, 0) - 100) <= 2, pN.join('/'));
await page.check('input[name=venue][value=A]');
const pA = await probsOf();
ok('F4 장소 A 홈 → 대한민국 승 확률 상승', pA[0] > pN[0], `${pN[0]} → ${pA[0]}`);
const evd = await page.textContent('#evidence');
ok('F4 근거 문장(비슷한 전력 차 과거 경기)', /Elo 차 [+−]\d+점/.test(evd) && /\d[\d,]*경기의 실제 결과/.test(evd), evd.slice(0, 70));
ok('F4 모델 검증 성능 표시', (await page.textContent('#modelInfo')).includes('정답률') && (await page.textContent('#modelInfo')).includes('기준(장소별 평균 비율)'));
await page.click('.model summary');
ok('U9 모델 성능 쉬운 말 설명', /쉽게 말해.*\d+% 맞았습니다/.test(await page.textContent('#modelInfo .plain')) && /최대 \d+%p/.test(await page.textContent('#modelInfo .plain')));
ok('E1 보정표 표시', (await page.locator('#modelInfo table').nth(1).locator('tbody tr').count()) >= 5);
await page.screenshot({ path: `${SHOTS}/01-h2h.png`, fullPage: true });

// F1 검색: 요르단(한국어) → Enter
await page.fill('#inB', '요르');
await page.waitForSelector('#lbB li');
ok('F1 자동완성 후보 표시', (await page.textContent('#lbB li')).includes('요르단'));
ok('U6 후보 수 알림', /^후보 \d개/.test(await page.textContent('#sr')));
await page.keyboard.press('Enter');
await page.waitForFunction(() => document.getElementById('inB').value === '요르단');
ok('U6 선택 결과를 화면 읽기 프로그램에 알림', /^대한민국 대 요르단: (\d+경기|맞대결 기록 없음).*예측 대한민국 승 \d+%/.test(await page.textContent('#sr')), (await page.textContent('#sr')).slice(0, 60));
ok('F1 Enter 로 선택 → 주소 갱신', decodeURIComponent(page.url()).includes('b=Jordan'));
// 영어·별칭
await page.fill('#inB', 'iran'); await page.keyboard.press('Enter');
await page.waitForFunction(() => document.getElementById('inB').value === '이란');
ok('F1 영어 이름 검색(iran)', true);
// ↓ 키로 두 번째 후보
await page.fill('#inB', '기니');
await page.waitForSelector('#lbB li:nth-child(2)');
await page.keyboard.press('ArrowDown');
const second = await page.textContent('#lbB li:nth-child(2)');
await page.keyboard.press('Enter');
await page.waitForTimeout(100);
ok('F1 ↓·Enter 로 두 번째 후보 선택', second.startsWith(await page.inputValue('#inB')), await page.inputValue('#inB'));

// U3 없는 이름, 같은 팀
await page.fill('#inB', 'zzzz'); await page.keyboard.press('Enter');
ok('U3 없는 이름 안내·이전 선택 유지', (await page.textContent('#pickMsg')).includes('해당하는 팀이 없습니다') && (await page.inputValue('#inB')) !== 'zzzz');
await page.fill('#inB', '대한민국'); await page.keyboard.press('Enter');
ok('U3 같은 팀 선택 안내', (await page.textContent('#pickMsg')).includes('같습니다'));

// 빠른 버튼 → 일본, 바꾸기
await page.click('#quick button[data-en="Japan"]');
await page.waitForFunction(() => document.getElementById('inB').value === '일본');
await page.click('#swap');
ok('F1 A/B 바꾸기', (await page.inputValue('#inA')) === '일본' && (await page.inputValue('#inB')) === '대한민국' && /38\s*대한민국 승/.test(await page.textContent('#record')));
await page.click('#swap');

// F2 필터
await page.selectOption('#kind', 'competitive');
let r2 = await page.textContent('#record');
const compN = +r2.match(/(\d+)경기/)[1];
await page.fill('#from', '2000'); await page.press('#from', 'Enter');
await page.waitForFunction(() => document.getElementById('record').textContent.includes('필터 적용'));
r2 = await page.textContent('#record');
const n2000 = +r2.match(/(\d+)경기/)[1];
ok('F2 공식 경기·2000년 이후 필터 재계산', compN < 73 && n2000 < compN && n2000 > 0, `73 → ${compN} → ${n2000}`);
const rowsShown = await page.locator('#listWrap tbody tr').count();
ok('F3 목록 행 수 = 필터 결과', rowsShown === Math.min(20, n2000), `${rowsShown}`);
const dates = await page.$$eval('#listWrap tbody tr td:first-child', (tds) => tds.map((t) => t.textContent));
ok('F3 최신순·필터 연도', dates.every((d, i) => i === 0 || dates[i - 1] >= d) && dates.every((d) => d >= '2000'));

// F3 CSV
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnCsv')]);
const csv = readFileSync(await dl.path(), 'utf8').replace(/^\ufeff/, '').trim().split('\r\n');
ok('F3 CSV 머리글·행 수', csv[0].startsWith('날짜,홈,원정') && csv.length === n2000 + 1 && dl.suggestedFilename() === 'h2h_South-Korea_vs_Japan.csv', `${csv.length - 1}행 ${dl.suggestedFilename()}`);

// F7 요약 복사·공유 주소
await page.click('#btnCopy');
const sum = await page.evaluate(() => navigator.clipboard.readText());
ok('F7 요약 문구에 전적·출처', sum.includes(`2000년 이후 공식 경기 역대 전적: ${n2000}경기`) && sum.includes('출처: martj42/international_results (CC0)'), sum.slice(0, 60));
ok('F7 요약 문구에 두 팀 현재 Elo', /Elo 예측\([^,]+, \S+ \d{4} vs \S+ \d{4}\)/.test(sum), (sum.match(/Elo 예측\([^)]*\)/) || [''])[0]);
ok('F9 요약 문구에 최근 맞대결 흐름', n2000 < 3 || /최근 \d경기 \d승 \d무 \d패/.test(sum), (sum.match(/최근[^,]*/) || [''])[0]);
await page.click('#btnShare');
const shared = await page.evaluate(() => navigator.clipboard.readText());
const p2 = await ctx.newPage();
await p2.goto(shared);
await p2.waitForFunction(() => document.querySelector('#pbar span'));
ok('F7 공유 주소 → 상태 복원', (await p2.inputValue('#kind')) === 'competitive' && (await p2.inputValue('#from')) === '2000' && (await p2.isChecked('input[name=venue][value=A]')), shared.split('#')[1]);
await p2.close();

// 새로고침 후 상태 유지
await page.reload(); await ready();
ok('새로고침 후 상태 유지', (await page.inputValue('#from')) === '2000');

// U2 맞대결 없음
await page.fill('#inB', '산마리노'); await page.keyboard.press('Enter');
await page.waitForFunction(() => document.getElementById('inB').value === '산마리노');
ok('F13 맞대결 없음 → 득점자 안내', (await page.textContent('#h2hScorers')).includes('득점자도 없습니다'));
ok('U2 맞대결 없음 안내 + 예측 유지', (await page.textContent('#record')).includes('맞대결 기록이 없습니다') && (await page.locator('#pbar span').count()) === 3);
await page.click('#clearF').catch(() => {});

// 잘못된 연도
await page.fill('#from', '1500'); await page.press('#from', 'Enter');
ok('잘못된 시작 연도 안내', (await page.textContent('#pickMsg')).includes('1872 이상'));

// Elo 차트 키보드 값 읽기
await page.focus('#h2hChart svg');
await page.keyboard.press('Home');
const ro = await page.textContent('#h2hReadout');
ok('U6 Elo 차트 키보드 값 읽기', /^\d{4}년 말: /.test(ro), ro);

// F5 팀 프로필
await page.click('#tab-team');
await page.waitForSelector('#scorers table');
const ts = await page.textContent('#teamStats');
ok('F5 팀 프로필(Elo·순위·전적)', ts.includes('현재 Elo') && ts.includes('1,006경기') && /\d+위/.test(ts));
ok('F5 최근 10경기', (await page.locator('#recent tbody tr').count()) === 10);
const sc = await page.textContent('#scorers');
ok('D4 최다 득점자 + 기록 범위', sc.includes('Son Heung-min') && sc.includes('득점 기록이 있는 경기 기준') && sc.includes('1,788골 중 502골'));
const tourRow = await page.locator('#tours tbody tr', { hasText: 'FIFA 월드컵' }).first().textContent();
ok('F8 주요 대회 성적(월드컵 12회 41경기 8승 10무 23패 = 원본)', /12회/.test(tourRow) && /41\s*8\s*10/.test(tourRow) && tourRow.includes('41:81'), tourRow.replace(/\s+/g, ' ').slice(0, 80));
ok('U6 표마다 화면 읽기용 제목(caption)', await page.$$eval('#panel-team table', (ts) => ts.length >= 3 && ts.every((t) => t.querySelector('caption')?.textContent.trim())));
const opp1 = await page.locator('#opps tbody tr').first().textContent();
ok('F10 가장 많이 만난 상대(대한민국 1위 일본 73경기 = 원본)', opp1.includes('일본') && /73\s*38\s*21\s*14/.test(opp1.replace(/\s+/g, ' ')), opp1.replace(/\s+/g, ' ').slice(0, 40));
ok('F10 가장 어려운 상대 문장', /가장 어려웠던 상대: .+ — \d+경기 \d+승 \d+무 \d+패\(승점률 \d+%/.test(await page.textContent('#tough')), (await page.textContent('#tough')).slice(0, 70));
await page.click('#btnTeamCopy');
const tsum = await page.evaluate(() => navigator.clipboard.readText());
ok('F12 팀 요약 문구(전적·월드컵·출처)', /^대한민국 국가대표: Elo \d+\(활동 팀 \d+개 중 \d+위, AFC 아시아 \d+팀 중 \d+위\), 역대 1,?006경기/.test(tsum) && tsum.includes('FIFA 월드컵 12회 출전 41경기 8승 10무 23패') && tsum.includes('(CC0)'), tsum.slice(0, 70));
ok('F12 복사 안내', (await page.textContent('#teamCopyMsg')).includes('복사했습니다'));
ok('F8 아시안컵 행 표시', (await page.textContent('#tours')).includes('AFC 아시안컵'));
await page.screenshot({ path: `${SHOTS}/02-team.png`, fullPage: true });
await page.fill('#inT', 'brazil'); await page.keyboard.press('Enter');
await page.waitForFunction(() => document.getElementById('teamStats').textContent.includes('브라질'));
ok('F5 다른 팀으로 바꾸기', decodeURIComponent(page.url()).includes('team=Brazil'));
ok('F8 팀을 바꾸면 대회 성적도 바뀜(브라질 코파 아메리카)', (await page.textContent('#tours')).includes('코파 아메리카'));
await page.fill('#inT', 'Alderney'); await page.keyboard.press('Enter');
await page.waitForFunction(() => document.getElementById('teamStats').textContent.includes('Alderney'));
ok('F8 주요 대회 기록 없는 팀 안내', (await page.textContent('#tours')).includes('경기 기록이 없습니다'));
await page.fill('#inT', 'brazil'); await page.keyboard.press('Enter');
await page.waitForFunction(() => document.getElementById('teamStats').textContent.includes('브라질'));
await page.click('#recent button[data-opp]');
await page.waitForFunction(() => !document.getElementById('panel-h2h').hidden);
ok('F5 상대 이름 → 맞대결', (await page.inputValue('#inA')) === '브라질');

// F6 순위
await page.click('#tab-rank');
await page.waitForSelector('#rankWrap tbody tr');
const nDefault = await page.locator('#rankWrap tbody tr').count();
await page.selectOption('#ractive', '0');
const nAll = await page.locator('#rankWrap tbody tr').count();
ok('F6 활동 필터 재계산', nAll > nDefault, `${nDefault} → ${nAll}`);
await page.fill('#rmin', '500'); await page.press('#rmin', 'Enter');
const n500 = await page.locator('#rankWrap tbody tr').count();
ok('F6 최소 경기 수 필터', n500 < nAll && n500 > 0, `${n500}`);
await page.click('#rankWrap button[data-sort="played"]');
const played = await page.$$eval('#rankWrap tbody tr td:nth-child(4)', (t) => t.map((x) => +x.textContent.replace(/,/g, '')));
ok('F6 열 정렬(경기 수 내림차순)', played.every((v, i) => i === 0 || played[i - 1] >= v));
await page.fill('#rq', '한국');
ok('F6 검색', (await page.locator('#rankWrap tbody tr').count()) === 1);
await page.fill('#rq', 'zzzz');
ok('F6 검색 결과 없음 안내', (await page.textContent('#rankWrap')).includes('조건에 맞는 팀이 없습니다'));
await page.fill('#rq', '');
await page.click('#rankWrap button[data-team]');
await page.waitForFunction(() => !document.getElementById('panel-team').hidden);
ok('F6 팀 이름 → 프로필', true);

// F14 대륙 연맹 필터·연맹 안 등수
const cp = await ctx.newPage();
cp.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
cp.on('pageerror', (e) => errors.push(String(e)));
await cp.goto(BASE + '#tab=rank&rmin=30&ractive=2&rconf=AFC');
await cp.waitForSelector('#rankWrap tbody tr');
ok('F14 공유 주소로 연맹 필터 복원', (await cp.inputValue('#rconf')) === 'AFC');
const afcRows = await cp.$$eval('#rankWrap tbody tr', (trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent.trim())));
const korRow = afcRows.find((r) => r[2] === '대한민국');
ok('F14 AFC 순위: 연맹 순위 1..n·전체 순위 오름차순·대한민국·일본 포함', afcRows.every((r, i) => +r[0] === i + 1 && (i === 0 || +afcRows[i - 1][1] < +r[1])) && korRow && afcRows.some((r) => r[2] === '일본') && !afcRows.some((r) => r[2] === '브라질'),
  `${afcRows.length}팀, 대한민국 ${korRow && korRow[0]}위(전체 ${korRow && korRow[1]}위)`);
ok('F14 안내 문구에 연맹 이름', (await cp.textContent('#rankInfo')).includes('AFC 아시아'));
const [cdl] = await Promise.all([cp.waitForEvent('download'), cp.click('#btnRankCsv')]);
const ccsv = readFileSync(await cdl.path(), 'utf8').replace(/^\ufeff/, '').trim().split(/\r?\n/);
ok('F14 연맹 CSV(머리글·행 수·파일 이름)', ccsv[0].startsWith('순위,전체 순위,팀(한국어),team,연맹') && ccsv.length === afcRows.length + 1 && ccsv.slice(1).every((l) => l.split(',')[4] === 'AFC') && cdl.suggestedFilename().startsWith('elo_ranking_AFC_'), `${ccsv.length - 1}행 ${cdl.suggestedFilename()}`);
await cp.selectOption('#rconf', '');
ok('F14 연맹 "전체"로 되돌리면 전체 순위', (await cp.locator('#rankWrap tbody tr').count()) > afcRows.length * 3 && !cp.url().includes('rconf'));
await cp.goto(BASE + '#tab=team&team=South+Korea');
await cp.waitForSelector('#teamStats b');
const tsx = await cp.textContent('#teamStats');
ok('F14 팀 프로필 연맹·연맹 안 등수 = 순위표', tsx.includes('AFC 아시아') && tsx.includes(`아시아 ${korRow[0]}위`), (tsx.match(/활동 팀[^)]*?위[^0-9]*\d+[^가-힣]*[가-힣]* \d+위/) || [''])[0]);
await cp.click('#teamStats button[data-conf="AFC"]');
await cp.waitForFunction(() => !document.getElementById('panel-rank').hidden && document.querySelector('#rankWrap tbody tr'));
const linkRows = await cp.$$eval('#rankWrap tbody tr', (trs) => trs.map((tr) => tr.cells[2].textContent.trim()));
ok('F14 팀 프로필 "아시아 순위표 보기" → 연맹 순위 탭(같은 등수)', (await cp.inputValue('#rconf')) === 'AFC' && linkRows.indexOf('대한민국') + 1 === +korRow[0] && cp.url().includes('rconf=AFC'), `${linkRows.length}팀`);
await cp.goto(BASE);
await cp.waitForSelector('#elos b');
ok('F14 예측 카드 연맹 안 등수', (await cp.textContent('#elos')).includes(`아시아 ${korRow[0]}위`));
await cp.close();

// F15 조 예측
const gp = await ctx.newPage();
gp.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
gp.on('pageerror', (e) => errors.push(String(e)));
await gp.goto(BASE + '#tab=group');
await gp.waitForSelector('#gTable tbody tr');
const gRows = async () => gp.$$eval('#gTable tbody tr', (trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent.trim())));
let gr = await gRows();
const sumTop2 = gr.reduce((a, r) => a + parseInt(r[4], 10), 0), sumFirst = gr.reduce((a, r) => a + parseInt(r[3], 10), 0);
ok('F15 예시 조 4팀·기대 승점 내림차순·1위 합≈100%·2위 안 합≈200%', gr.length === 4 && gr.every((r, i) => i === 0 || +gr[i - 1][2] >= +r[2]) && Math.abs(sumFirst - 100) <= 3 && Math.abs(sumTop2 - 200) <= 4, gr.map((r) => `${r[0]} ${r[2]} ${r[4]}`).join(' / '));
ok('F15 경기별 확률 6경기·합 100%', await gp.$$eval('#gPairs tbody tr', (trs) => trs.length === 6 && trs.every((tr) => Math.abs([1, 2, 3].reduce((a, k) => a + parseInt(tr.cells[k].textContent, 10), 0) - 100) <= 2)));
await gp.fill('#inG3', '요르단'); await gp.press('#inG3', 'Enter');
await gp.waitForFunction(() => document.getElementById('gTable').textContent.includes('요르단'));
ok('F15 팀 바꾸기 → 다시 계산·주소 갱신', decodeURIComponent(gp.url()).includes('g3=Jordan') && !(await gp.textContent('#gTable')).includes('호주'));
await gp.fill('#inG2', '일본'); await gp.press('#inG2', 'Enter');
ok('F15 같은 팀 두 번 → 안내·이전 선택 유지', (await gp.textContent('#groupMsg')).includes('이미 2번 팀') && (await gp.inputValue('#inG2')) === '이란');
const korTop2 = async () => parseInt((await gRows()).find((r) => r[0].startsWith('대한민국'))[4], 10);
const before = await korTop2();
await gp.selectOption('#ghost', '0');
const after = await korTop2();
ok('F15 개최국(대한민국) 홈 이점 → 2위 안 확률 상승', after > before && (await gp.textContent('#gTable')).includes('(개최국)'), `${before}% → ${after}%`);
const gurl = gp.url();
const gp2 = await ctx.newPage(); await gp2.goto(gurl); await gp2.waitForSelector('#gTable tbody tr');
ok('F15 공유 주소 → 조·개최국 복원', (await gp2.inputValue('#inG3')) === '요르단' && (await gp2.inputValue('#ghost')) === '0' && (await gp2.textContent('#gTable')) === (await gp.textContent('#gTable')));
await gp2.close();
await gp.click('#gPairs button[data-h2h]');
await gp.waitForFunction(() => !document.getElementById('panel-h2h').hidden && document.querySelector('#record'));
ok('F15 경기 이름 → 맞대결(개최국 홈 반영)', (await gp.inputValue('#inA')) === '대한민국' && (await gp.inputValue('#inB')) === '일본' && (await gp.isChecked('input[name=venue][value=A]')));
await gp.close();

// U6 탭 키보드
await page.focus('#tab-team');
await page.keyboard.press('ArrowRight');
ok('U6 탭 ←/→ 키보드', (await page.getAttribute('#tab-rank', 'aria-selected')) === 'true');

// S1 출처
const foot = await page.textContent('footer');
ok('S1 출처·라이선스·기준일·링크', foot.includes('CC0') && foot.includes('2026-11-17') && (await page.locator('footer a[href="storyboard.html"]').count()) === 1 && (await page.locator('footer a[href*="github.com/jun-yoonsung/daily-projects"]').count()) >= 1);

// U5 375px
const m = await ctx.newPage();
await m.setViewportSize({ width: 375, height: 800 });
for (const tab of ['h2h', 'team', 'rank']) {
  await m.goto(BASE + '#tab=' + tab);
  await m.waitForFunction(() => !document.getElementById('status').textContent.trim() && document.querySelector('[role=tabpanel]:not([hidden])'));
  await m.waitForTimeout(150);
  const sw = await m.evaluate(() => document.documentElement.scrollWidth);
  ok(`U5 375px 가로 넘침 없음 (${tab})`, sw <= 375, `${sw}px`);
  if (tab !== 'rank') {
    // x축 연도 글자끼리 겹치지 않음(눈금 간격이 화면 폭에 맞음)
    const gaps = await m.$$eval(`#panel-${tab} .chart svg text[y]`, (ts) => {
      const xs = ts.filter((t) => t.getAttribute('text-anchor') === 'middle').map((t) => t.getBoundingClientRect());
      return xs.slice(1).map((r, i) => r.left - xs[i].right);
    });
    ok(`U5 375px 차트 연도 글자 안 겹침 (${tab})`, gaps.length >= 2 && Math.min(...gaps) >= 4, `최소 간격 ${Math.min(...gaps).toFixed(0)}px, 눈금 ${gaps.length + 1}개`);
  }
  await m.screenshot({ path: `${SHOTS}/03-mobile-${tab}.png`, fullPage: true });
}

await m.goto(BASE + '#tab=rank&rmin=30&ractive=2&rconf=AFC');
await m.waitForSelector('#rankWrap tbody tr');
await m.goto(BASE + '#tab=group');
await m.waitForSelector('#gTable tbody tr');
ok('U5 375px 가로 넘침 없음 (조 예측)', (await m.evaluate(() => document.documentElement.scrollWidth)) <= 375 && (await m.evaluate(() => { const t = document.querySelector('#gTable table'); return t.scrollWidth <= t.parentElement.clientWidth + 1; })));
ok('U5 375px 가로 넘침 없음 (연맹 순위)', (await m.evaluate(() => document.documentElement.scrollWidth)) <= 375);

// U11 긴 화면 바로 가기(375px): 해시(상태 주소)를 바꾸지 않고 제목으로 스크롤·초점 이동, 맨 위로
await m.goto(BASE);
await m.waitForFunction(() => document.querySelector('#listWrap tbody tr'));
const hashBefore = await m.evaluate(() => location.hash);
await m.click('.jump button[data-jump="listTitle"]');
await m.waitForTimeout(900);
const jumped = await m.evaluate(() => { const r = document.getElementById('listTitle').getBoundingClientRect(); return { focus: document.activeElement?.id, top: Math.round(r.top), hash: location.hash, y: Math.round(scrollY) }; });
ok('U11 바로 가기 → 경기 목록 제목으로 이동·초점, 상태 주소 유지', jumped.focus === 'listTitle' && jumped.top >= -2 && jumped.top < 200 && jumped.hash === hashBefore, JSON.stringify(jumped));
ok('U11 내려가면 맨 위로 버튼 표시', await m.isVisible('#toTop'));
await m.click('#toTop');
await m.waitForTimeout(900);
const back = await m.evaluate(() => ({ y: Math.round(scrollY), focus: document.activeElement?.id }));
ok('U11 맨 위로 → 팀 A 칸에 초점', back.y < 5 && back.focus === 'inA', JSON.stringify(back));
ok('U11 맨 위에서는 맨 위로 버튼 숨김', !(await m.isVisible('#toTop')));
await m.goto(BASE + '#tab=team');
await m.waitForFunction(() => document.querySelector('#tours table'));
await m.click('#panel-team .jump button[data-jump="tourTitle"]');
await m.waitForTimeout(900);
ok('U11 팀 프로필 바로 가기 → 대회 성적', await m.evaluate(() => document.activeElement?.id === 'tourTitle' && document.getElementById('tourTitle').getBoundingClientRect().top < 400));

// U10 글자 대비(WCAG AA 4.5:1): 결과 칩·확률 막대·범례·보조 글자
await m.goto(BASE);
await m.waitForFunction(() => document.querySelector('#pbar span') && document.querySelector('#record .res'));
const worst = await m.evaluate(() => {
  const rgb = (c) => (c.match(/[\d.]+/g) || []).slice(0, 4).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (e) => { for (let x = e; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c.length === 3 || c[3] > 0.5) return c; } return [255, 255, 255]; };
  let min = 99, who = '';
  for (const e of document.querySelectorAll('#record .res, #pbar span, #plegend li, .small, .hint, .asof, .quick button, .wdl div')) {
    if (!e.textContent.trim() || !e.getClientRects().length) continue;
    const a = lum(rgb(getComputedStyle(e).color)), b = lum(bgOf(e));
    const r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (r < min) { min = r; who = e.className || e.tagName; }
  }
  return [min, who];
});
ok('U10 주요 글자 대비 4.5:1 이상', worst[0] >= 4.5, `최저 ${worst[0].toFixed(2)} (${worst[1]})`);
await m.close();

// U1 시나리오 3·4 조작 수 (새 창, 처음 온 사용자)
const sc3 = await ctx.newPage();
await sc3.goto(BASE);
await sc3.waitForFunction(() => document.querySelector('#pbar span'));
let ops = 0;
await sc3.click('#tab-team'); ops++;                                  // 시나리오 3: 팀 프로필 탭 → 대한민국 기본
await sc3.waitForSelector('#teamChart svg');
const t3 = await sc3.textContent('#teamStats');
ok('U1 시나리오 3(요즘 전력) 1번 조작', ops <= 5 && /활동 팀 중 \d+위/.test(t3) && (await sc3.locator('#recent tbody tr').count()) === 10, `${ops}번`);
ops = 0;
await sc3.click('#tab-rank'); ops++;                                  // 시나리오 4: 순위 탭(최근 2년 기본)
await sc3.fill('#rq', '이란'); ops++;                                 // 아시아 팀 검색
await sc3.waitForFunction(() => document.querySelector('#rankWrap tbody tr') && document.querySelectorAll('#rankWrap tbody tr').length <= 3);
await sc3.click('#rankWrap button[data-team]'); ops++;                 // 눌러 프로필
await sc3.waitForFunction(() => document.getElementById('teamStats').textContent.includes('이란'));
ok('U1 시나리오 4(순위표→프로필) 3번 조작', ops <= 5, `${ops}번`);
await sc3.click('#tab-rank');
const shown = await sc3.locator('#rankWrap tbody tr').count();
const [rdl] = await Promise.all([sc3.waitForEvent('download'), sc3.click('#btnRankCsv')]);
const rcsv = readFileSync(await rdl.path(), 'utf8').replace(/^\ufeff/, '').trim().split('\r\n');
ok('F11 순위 CSV = 화면에 보이는 행(검색 반영)', rcsv[0].startsWith('순위,전체 순위,팀(한국어)') && rcsv.length === shown + 1 && rcsv[1].includes('Iran'), `${rcsv.length - 1}행 ${rdl.suggestedFilename()}`);
await sc3.close();

// U4 데이터 실패 → 다시 시도
const f = await ctx.newPage();
let block = true;
await f.route('**/data/matches.json', (route) => (block ? route.fulfill({ status: 500, body: '' }) : route.continue()));
await f.goto(BASE);
await f.waitForSelector('#retry');
ok('U4 불러오기 실패 안내 + 다시 시도 버튼', (await f.textContent('#status')).includes('불러오지 못했습니다'));
block = false;
await f.click('#retry');
await f.waitForFunction(() => document.querySelector('#pbar span'));
ok('U4 다시 시도 → 정상 표시', true);
await f.close();

// 득점 기록(goals.json)만 실패 → 맞대결 득점자 칸에만 안내, 나머지 정상
const g = await ctx.newPage();
await g.route('**/data/goals.json', (route) => route.fulfill({ status: 500, body: '' }));
await g.goto(BASE);
await g.waitForFunction(() => document.getElementById('h2hScorers').textContent.includes('불러오지 못했습니다'));
ok('F13 득점 기록 실패 안내(다른 기능은 정상)', (await g.locator('#pbar span').count()) === 3 && (await g.textContent('#record')).includes('73경기'));
await g.close();

ok('U8 콘솔 오류 0건', errors.filter((e) => !e.includes('500')).length === 0, errors.join(' | ').slice(0, 200));

await browser.close();
const pass = results.filter((r) => r[1]).length;
console.log(`\n화면 확인 ${pass}/${results.length} 통과`);
process.exit(pass === results.length ? 0 : 1);
