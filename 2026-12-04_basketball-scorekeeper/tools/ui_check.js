// 화면 인수 기준 확인 스크립트 (개발 확인용, Playwright 필요: 저장소 의존성 아님)
// 실행: node tools/ui_check.js [스크린샷 저장 폴더]
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const url = 'file://' + path.join(__dirname, '..', 'index.html');
const shotDir = process.argv[2] || null;
const results = [];
const check = (name, ok, extra) => { results.push({ name, ok: !!ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  const text = (sel) => page.textContent(sel);
  const score = async () => (await text('#scoreHome')) + ':' + (await text('#scoreAway'));
  const pick = (id) => page.click(`button[data-player-id="${id}"]`);
  const act = (type) => page.click(`#actions button[data-type="${type}"]`);
  const boxRow = (id) => page.$$eval(`tr[data-player-id="${id}"] td`, (tds) => tds.map((t) => t.textContent));

  // A1-4 설정 검증 (등번호 중복)
  await page.fill('#homeName', '테스트 홈');
  await page.fill('#homeRoster', '7 가나다\n7 라마바');
  await page.fill('#awayName', '테스트 원정');
  await page.fill('#awayRoster', '1 사아자');
  await page.click('#btnStart');
  const setupErr = await text('#setupError');
  check('setup validation', /등번호 7 이\(가\) 중복/.test(setupErr) && await page.isVisible('#setup') && !(await page.isVisible('#game')), setupErr);

  // A1-3 샘플 로스터 → 경기 시작
  await page.click('#btnSample');
  await page.click('#btnStart');
  const nHome = await page.$$eval('#playersHome button', (b) => b.length);
  const nAway = await page.$$eval('#playersAway button', (b) => b.length);
  check('setup sample', await page.isVisible('#game') && nHome === 8 && nAway === 8 &&
    (await text('#nameHome')) === '한강 레이커스' && (await text('#nameAway')) === '북악 불스', `${nHome}/${nAway}`);

  // A2-3 / A3-3 기록 흐름
  await act('FG2_MADE');
  const noSel = await text('#msg');
  const noSelOk = /먼저 선수를 선택/.test(noSel) && (await score()) === '0:0';
  await pick('h2');
  await act('FG2_MADE');
  const firstLog = await text('#log li:first-child .who');
  const row = await boxRow('h2');
  check('record flow', noSelOk && (await score()) === '2:0' && /이준호 2점 성공/.test(firstLog) && row[2] === '2' && row[3] === '1-1',
    `${await score()} | ${firstLog} | PTS ${row[2]} FG ${row[3]}`);
  if (shotDir) await page.screenshot({ path: path.join(shotDir, 'record.png'), fullPage: true });

  // A4-5 팀 파울 페널티 · 퇴장
  for (const id of ['a1', 'a2', 'a3', 'a4']) { await pick(id); await act('PF'); }
  const before = await page.innerHTML('#foulsAway');
  await pick('a5'); await act('PF');
  const after = await page.innerHTML('#foulsAway');
  await pick('h1');
  for (let i = 0; i < 5; i++) await act('PF');
  const h1btn = page.locator('button[data-player-id="h1"]');
  const outText = await h1btn.textContent();
  const disabled = await h1btn.isDisabled();
  check('fouls & penalty', !/페널티/.test(before) && /^5/.test(after) && /페널티/.test(after) && /퇴장/.test(outText) && disabled,
    `${before} → ${after}; ${outText} disabled=${disabled}`);
  if (shotDir) await page.screenshot({ path: path.join(shotDir, 'fouls.png'), fullPage: true });

  // A5-3 되돌리기 · 삭제
  await page.click('#btnUndo'); // h1 의 5번째 파울 취소 → 퇴장 해제
  const reEnabled = !(await h1btn.isDisabled());
  await pick('h3'); await act('FG3_MADE');
  const s1 = await score();
  const seq = await page.getAttribute('#log li:first-child', 'data-seq');
  await page.click(`#log button[data-seq="${seq}"]`);
  const s2 = await score();
  const h3 = await boxRow('h3');
  check('undo & delete', reEnabled && s1 === '5:0' && s2 === '2:0' && h3[2] === '0', `퇴장 해제=${reEnabled} ${s1} → ${s2}`);

  // F7 리더
  const lead = await text('#leadersHome');
  check('leaders', /득점 #7 이준호 2점/.test(lead), lead);

  // F8 단축키
  await pick('h4');
  await page.keyboard.press('3');
  const k1 = await score();
  await page.keyboard.press('1');
  const k2 = await score();
  await page.keyboard.press('f');
  const pf = (await boxRow("h4"))[14];
  await page.keyboard.press('z');
  const pfAfter = (await boxRow("h4"))[14];
  await page.keyboard.press('2');
  const k3 = await score();
  check('shortcuts', k1 === '5:0' && k2 === '6:0' && pf === '1' && pfAfter === '0' && k3 === '8:0', `${k1} ${k2} PF ${pf}→${pfAfter} ${k3}`);

  // 쿼터 진행 → 점수표
  await page.click('#btnNext');
  await pick('a6'); await act('FT_MADE');
  const ptab = await page.$$eval('#periodTable tr', (trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent)));
  check('period table', (await text('#periodLabel')) === '2Q' && ptab[1][1] === '8' && ptab[2][2] === '1' && ptab[2][5] === '1', JSON.stringify(ptab));

  // A6-4 새로 고침 복원
  const beforeReload = { s: await score(), p: await text('#periodLabel'), n: await page.$$eval('#log li', (l) => l.length) };
  await page.reload();
  const afterReload = { s: await score(), p: await text('#periodLabel'), n: await page.$$eval('#log li', (l) => l.length) };
  check('persist reload', await page.isVisible('#game') && JSON.stringify(beforeReload) === JSON.stringify(afterReload) && /자동 저장/.test(await text('#saveStatus')),
    JSON.stringify(afterReload));

  // A6-5 내보내기 / 불러오기
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bbsk-'));
  let dl = page.waitForEvent('download');
  await page.click('#btnExportJSON');
  const dj = await dl;
  const jsonPath = path.join(tmp, dj.suggestedFilename());
  await dj.saveAs(jsonPath);
  dl = page.waitForEvent('download');
  await page.click('#btnExportCSV');
  const dc = await dl;
  const csvPath = path.join(tmp, dc.suggestedFilename());
  await dc.saveAs(csvPath);
  const csv = fs.readFileSync(csvPath, 'utf8');
  const names = /^game_\d{8}\.json$/.test(dj.suggestedFilename()) && /^game_\d{8}\.csv$/.test(dc.suggestedFilename());
  const csvOk = csv.charCodeAt(0) === 0xfeff && csv.includes('한강 레이커스,7,이준호,2,');

  // 새 경기 (확인 창 수락) → 설정 화면 → JSON 불러오기
  page.once('dialog', (d) => d.accept());
  await page.click('#btnNewGame');
  const backToSetup = await page.isVisible('#setup');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#btnImportSetup')]);
  await fc.setFiles(jsonPath);
  await page.waitForSelector('#game:not(.hidden)', { timeout: 5000 });
  const restored = await score();

  // 잘못된 파일
  const badPath = path.join(tmp, 'bad.json');
  fs.writeFileSync(badPath, '{"format":"other"}');
  const [fc2] = await Promise.all([page.waitForEvent('filechooser'), page.click('#btnImportJSON')]);
  await fc2.setFiles(badPath);
  await page.waitForFunction(() => document.getElementById('ioError').textContent.length > 0);
  const ioErr = await text('#ioError');
  check('export/import', names && csvOk && backToSetup && restored === beforeReload.s && /경기 파일 형식이 아닙니다/.test(ioErr) && (await score()) === restored,
    `${dj.suggestedFilename()}, ${dc.suggestedFilename()}, 복원 ${restored}, 오류 "${ioErr}"`);

  // 좁은 화면 가로 스크롤 없음
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('mobile no horizontal scroll', overflow <= 0, 'overflow=' + overflow);
  if (shotDir) await page.screenshot({ path: path.join(shotDir, 'mobile.png'), fullPage: true });

  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  const fail = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - fail}/${results.length} 통과`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
