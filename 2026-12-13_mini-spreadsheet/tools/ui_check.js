// 화면 인수 기준 확인 스크립트 (개발 확인용, Playwright 필요: 저장소 의존성 아님)
// 실행: node tools/ui_check.js [스크린샷 저장 폴더]
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const M = require('../sheet.js');

const url = 'file://' + path.join(__dirname, '..', 'index.html');
const storyUrl = 'file://' + path.join(__dirname, '..', 'storyboard.html');
const shotDir = process.argv[2] || null;
const results = [];
const check = (name, ok, extra) => { results.push({ name, ok: !!ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); };

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  const text = (key) => page.$eval(`td[data-key="${key}"]`, (td) => td.textContent);
  const cls = (key) => page.$eval(`td[data-key="${key}"]`, (td) => td.className);
  const raw = (key) => page.evaluate((k) => window.__minisheet.sheet.getRaw(k), key);
  const selKey = () => page.textContent('#name');
  const click = (key) => page.click(`td[data-key="${key}"]`);
  const type = async (s) => { await page.keyboard.type(s); };
  const shot = async (name) => { if (shotDir) await page.screenshot({ path: path.join(shotDir, name) }); };

  // A19 첫 화면
  const nTd = await page.$$eval('td', (t) => t.length);
  const nColHead = await page.$$eval('thead th', (t) => t.length);
  const nRowHead = await page.$$eval('tbody th', (t) => t.length);
  check('A19 첫 화면: 26×50 그리드·머리글·예제·A1 선택',
    nTd === 1300 && nColHead === 27 && nRowHead === 50 && (await text('A1')) === '가계부 (가상 데이터)' &&
    (await text('B9')) === '1,050,000' && (await selKey()) === 'A1' && (await cls('A1')).includes('sel') && errors.length === 0,
    `td=${nTd}, B9=${await text('B9')}, 오류=${errors.length}`);
  await shot('01-first.png');

  // A20 입력·이동
  await click('B3');
  await type('1200');
  await page.keyboard.press('Enter');
  let ok = (await text('B3')) === '1,200' && (await cls('B3')).includes('num') && (await selKey()) === 'B4';
  const b9 = await text('B9');
  await type('7'); await page.keyboard.press('Tab');
  ok = ok && (await text('B4')) === '7' && (await selKey()) === 'C4';
  await page.keyboard.press('ArrowLeft');
  await type('999'); await page.keyboard.press('Escape');
  ok = ok && (await text('B4')) === '7' && (await selKey()) === 'B4';
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft');
  ok = ok && (await selKey()) === 'B4';
  await page.keyboard.press('F2'); await type('0'); await page.keyboard.press('Enter');
  ok = ok && (await text('B4')) === '70';
  await page.dblclick('td[data-key="B4"]'); await page.keyboard.press('Backspace'); await page.keyboard.press('Enter');
  ok = ok && (await text('B4')) === '7';
  await click('H20'); await type('지울값'); await page.keyboard.press('Enter');
  await click('H20'); await page.keyboard.press('Delete');
  ok = ok && (await text('H20')) === '' && (await raw('H20')) === '';
  check('A20 입력·Enter/Tab/Esc/방향키/F2/더블클릭/Delete', ok, `B9 ${b9}`);
  await shot('02-input.png');

  // A21 수식 입력줄
  await click('B9');
  ok = (await page.inputValue('#formula')) === '=SUM(B3:B8)';
  await click('C20'); await type('=A1+'); await page.keyboard.press('Enter');
  await click('C20');
  const msg = await page.textContent('#msg');
  ok = ok && (await text('C20')) === '#ERROR!' && (await cls('C20')).includes('err') && /수식 오류: 5번째 글자 근처/.test(msg);
  await page.click('#formula'); await page.fill('#formula', '=2*21'); await page.keyboard.press('Enter');
  ok = ok && (await text('C20')) === '42' && (await page.textContent('#msg')) === '' && (await selKey()) === 'C20';
  check('A21 수식 입력줄·오류 메시지·입력줄 편집', ok, msg);
  await click('C20'); await type('=A1+'); await page.keyboard.press('Enter'); await click('C20');
  await shot('03-error.png');
  await page.keyboard.press('Delete');

  // A22 되돌리기/다시 실행
  await click('J1'); await type('1'); await page.keyboard.press('Enter');
  await click('J1'); await type('2'); await page.keyboard.press('Enter');
  await click('J2'); await type('=J1*10'); await page.keyboard.press('Enter');
  const after = [await text('J1'), await text('J2')].join('|');
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  const undone = [await text('J1'), await text('J2')].join('|');
  await page.keyboard.press('Control+y'); await page.keyboard.press('Control+y');
  const redone = [await text('J1'), await text('J2')].join('|');
  await click('J3'); await type('x'); await page.keyboard.press('Enter');
  const redoDisabled = await page.$eval('#redo', (b) => b.disabled);
  check('A22 되돌리기 3번 → 원래, 다시 실행 2번 → 두 번째 편집 후, 새 편집 시 redo 비움',
    after === '2|20' && undone === '|' && redone === '2|' && redoDisabled, `${after} / ${undone} / ${redone}`);

  // A23 복사/붙여넣기
  await click('E1'); await type('1.1'); await page.keyboard.press('Enter');
  await click('K3'); await type('100'); await page.keyboard.press('Enter');
  await click('K4'); await type('200'); await page.keyboard.press('Enter');
  await click('L3'); await type('=K3*$E$1'); await page.keyboard.press('Enter');
  await click('L3'); await page.keyboard.press('Control+c');
  await click('L4'); await page.keyboard.press('Control+v');
  ok = (await raw('L4')) === '=K4*$E$1' && (await text('L4')) === '220';
  await page.keyboard.press('Control+z');
  ok = ok && (await raw('L4')) === '' && (await text('L4')) === '';
  await page.keyboard.press('Control+y');
  check('A23 Ctrl+C/Ctrl+V 참조 이동·되돌리기', ok, await raw('L4'));
  await click('L4');
  await shot('04-paste.png');

  // A25 의존 관계 강조 (선택)
  await click('B9');
  const precOk = (await cls('B3')).includes('prec') && (await cls('B8')).includes('prec');
  const depOk = (await cls('B11')).includes('dep') && (await cls('C3')).includes('dep');
  await click('B5'); await type('60000'); await page.keyboard.press('Enter');
  const flashOk = (await cls('B9')).includes('flash') && (await cls('B12')).includes('flash');
  const st = await page.textContent('#status');
  const nRe = (st.match(/재계산 (\d+)개/) || [])[1];
  check('A25 참조(prec)/의존(dep) 강조·재계산 깜빡임·상태줄 개수', precOk && depOk && flashOk && Number(nRe) > 0, st);
  await click('B9');
  await shot('05-highlight.png');

  // A24 저장: 새로고침 복원, JSON 저장/열기, CSV, 예제
  const before = await page.evaluate(() => JSON.stringify(window.__minisheet.sheet.toJSON()));
  await page.reload();
  const restored = await page.evaluate(() => JSON.stringify(window.__minisheet.sheet.toJSON()));
  ok = before === restored && (await text('L4')) === '220';
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#save-json')]);
  const jsonPath = await dl.path();
  const jsonText = fs.readFileSync(jsonPath, 'utf8');
  ok = ok && JSON.stringify(JSON.parse(jsonText)) === before && dl.suggestedFilename() === 'minisheet.json';
  await page.click('#clear');
  ok = ok && (await text('A1')) === '' && (await page.evaluate(() => window.__minisheet.sheet.keys().length)) === 0;
  await page.setInputFiles('#file', { name: 'minisheet.json', mimeType: 'application/json', buffer: Buffer.from(jsonText) });
  await page.waitForFunction(() => window.__minisheet.sheet.keys().length > 0);
  ok = ok && (await page.evaluate(() => JSON.stringify(window.__minisheet.sheet.toJSON()))) === before;
  // 잘못된 파일은 거부, 기존 유지
  await page.setInputFiles('#file', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"x"}') });
  await page.waitForFunction(() => document.getElementById('msg').textContent.includes('불러오기 실패'));
  ok = ok && (await page.evaluate(() => JSON.stringify(window.__minisheet.sheet.toJSON()))) === before;
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#save-csv')]);
  const csv = fs.readFileSync(await dl2.path(), 'utf8').replace(/^﻿/, '');
  const engineCsv = M.Sheet.fromJSON(before).toCSV();
  ok = ok && csv === engineCsv;
  await page.click('#example');
  ok = ok && (await text('B9')) === '1,050,000' && (await raw('B3')) === '320000';
  check('A24 새로고침 복원·JSON 저장/열기·잘못된 파일 거부·CSV==엔진·예제', ok, `CSV ${csv.length}자`);

  check('콘솔 오류 없음', errors.length === 0, errors.join(' | '));

  // 스토리보드 화면
  const sp = await context.newPage();
  const sErr = [];
  sp.on('pageerror', (e) => sErr.push(e.message));
  await sp.goto(storyUrl);
  const scenes = await sp.$$eval('section.scene', (s) => s.length);
  check('A26 storyboard 장면 7개·오류 없음', scenes === 7 && sErr.length === 0, `장면 ${scenes}`);
  if (shotDir) await sp.screenshot({ path: path.join(shotDir, '06-storyboard.png'), fullPage: true });

  await browser.close();
  const fail = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - fail}/${results.length} 통과`);
  process.exit(fail ? 1 : 0);
})();
