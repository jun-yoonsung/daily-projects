// 화면 인수 기준 확인 스크립트 (개발 확인용, Playwright 필요: 저장소 의존성 아님)
// 실행: node tools/ui_check.js [스크린샷 저장 폴더]
'use strict';
const path = require('node:path');
const { chromium } = require('playwright');
const G = require('../game2048.js');

const url = 'file://' + path.join(__dirname, '..', 'index.html');
const shotDir = process.argv[2] || null;
const results = [];
const check = (name, ok, extra) => { results.push({ name, ok: !!ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const B = (rows) => rows.flat();

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 600, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);

  // 화면에 그려진 보드(셀 텍스트)
  const shownBoard = () => page.$$eval('.cell', (cs) => cs.map((c) => Number(c.textContent) || 0));
  const scoreText = () => page.textContent('#score');
  const shot = async (name) => { if (shotDir) await page.screenshot({ path: path.join(shotDir, name), fullPage: true }); };

  // A4-1 첫 화면
  const cells = await page.$$eval('.cell', (cs) => cs.length);
  const b0 = await shownBoard();
  check('initial render', cells === 16 && b0.filter((x) => x).length === 2 && JSON.stringify(b0) === JSON.stringify(G.newGame(42).board) &&
    (await scoreText()) === '0' && errors.length === 0, `cells ${cells}, tiles ${b0.filter((x) => x).length}, errors ${errors.length}`);
  await shot('1-initial.png');

  // A4-2 키보드 이동 (→, a) — 엔진으로 같은 이동을 계산해 비교
  let eng = G.newGame(42);
  await page.keyboard.press('ArrowRight');
  eng = G.step(eng, 'right').state;
  const afterRight = await shownBoard();
  await page.keyboard.press('a');
  eng = G.step(eng, 'left').state;
  const afterA = await shownBoard();
  // 무효 이동: 현재 상태에서 바뀌지 않는 방향이 있으면 눌러 보기
  const invalid = G.DIRS.find((d) => !G.move(eng.board, d).moved);
  let invalidOk = true;
  if (invalid) {
    const key = { up: 'ArrowUp', right: 'ArrowRight', down: 'ArrowDown', left: 'ArrowLeft' }[invalid];
    await page.keyboard.press(key);
    invalidOk = JSON.stringify(await shownBoard()) === JSON.stringify(eng.board);
  }
  const sc = Number((await scoreText()).replace(/,/g, ''));
  check('keyboard moves', JSON.stringify(afterRight) === JSON.stringify(G.step(G.newGame(42), 'right').state.board) &&
    JSON.stringify(afterA) === JSON.stringify(eng.board) && sc === eng.score && invalidOk,
    `score ${sc} = ${eng.score}, invalid dir ${invalid || '없음'}`);

  // A4-3 스와이프 (왼쪽 80px) — 오른쪽으로 민 뒤 왼쪽 스와이프
  await page.evaluate(() => app.newGame(7));
  await page.keyboard.press('ArrowRight');
  let e7 = G.step(G.newGame(7), 'right').state;
  const box = await page.$eval('#board', (b) => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(box.x + 40, box.y);
  await page.mouse.down();
  await page.mouse.move(box.x - 40, box.y, { steps: 5 });
  await page.mouse.up();
  const leftMove = G.step(e7, 'left');
  e7 = leftMove.state;
  check('swipe', leftMove.moved && JSON.stringify(await shownBoard()) === JSON.stringify(e7.board), `moved ${leftMove.moved}`);

  // A4-4 되돌리기 3번
  await page.evaluate(() => app.newGame(11));
  const start11 = await shownBoard();
  const seq = ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'];
  let pressed = 0, firstAfter = null;
  for (const k of seq) {
    const before = JSON.stringify(await shownBoard());
    await page.keyboard.press(k);
    if (JSON.stringify(await shownBoard()) !== before) { pressed++; if (pressed === 1) firstAfter = { key: k, board: await shownBoard() }; }
    if (pressed === 3) break;
  }
  for (let i = 0; i < 3; i++) await page.click('#btnUndo');
  const undone = await shownBoard();
  const undoScore = await scoreText();
  await page.keyboard.press(firstAfter.key);
  const replay = await shownBoard();
  check('undo', pressed === 3 && JSON.stringify(undone) === JSON.stringify(start11) && undoScore === '0' && JSON.stringify(replay) === JSON.stringify(firstAfter.board),
    `moves ${pressed}, score ${undoScore}`);

  // A5-1 힌트
  await page.evaluate(() => app.newGame(42));
  for (const k of ['ArrowLeft', 'ArrowDown', 'ArrowLeft', 'ArrowDown', 'ArrowRight']) await page.keyboard.press(k);
  const boardNow = await shownBoard();
  await page.click('#btnHint');
  const rec = await page.textContent('#hintRec');
  const expected = G.bestMove(boardNow, { depth: 2 });
  const rows = await page.$$eval('#hint .r', (rs) => rs.map((r) => ({ dir: r.dataset.dir, v: r.querySelector('.v').textContent })));
  const rowsOk = rows.length === 4 && rows.every((r) => (expected.scores[r.dir] === null ? r.v === '불가' : r.v !== '불가'));
  check('hint', rec.includes(G.ARROWS[expected.dir] + ' ' + G.NAMES[expected.dir]) && rowsOk, `"${rec.trim()}", ${rows.map((r) => r.dir + ':' + r.v).join(' ')}`);
  await shot('2-hint.png');

  // 불가 표시 확인: 왼쪽만 가능한 보드에서 힌트
  await page.evaluate((b) => app.load({ board: b, score: 0, seed: 1 }), B([[0, 2, 4, 8], [0, 4, 8, 16], [0, 8, 16, 32], [0, 16, 32, 64]]));
  await page.click('#btnHint');
  const blockedRows = await page.$$eval('#hint .r .v', (vs) => vs.map((v) => v.textContent));
  check('hint blocked dirs', blockedRows.filter((v) => v === '불가').length === 3 && /왼쪽/.test(await page.textContent('#hintRec')), blockedRows.join(' / '));

  // A5-2 AI 자동
  await page.evaluate(() => app.newGame(5));
  await page.selectOption('#speed', '20');
  await page.click('#btnAuto');
  await sleep(1000);
  const label = await page.textContent('#btnAuto');
  const moves1 = await page.evaluate(() => app.state.moves);
  await page.click('#btnAuto');
  const moves2 = await page.evaluate(() => app.state.moves);
  await sleep(400);
  const moves3 = await page.evaluate(() => app.state.moves);
  check('autoplay', label === '정지' && moves1 > 5 && moves3 === moves2 && (await page.textContent('#btnAuto')) === 'AI 자동', `moves ${moves1} → stop ${moves2} → ${moves3}`);
  await shot('3-auto.png');

  // A5-3 오버레이: 게임 오버 / 2048 달성 → 계속하기
  await page.evaluate((b) => app.load({ board: b, score: 1234, seed: 1 }), B([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]]));
  const ovOver = await page.evaluate(() => ({ cls: document.getElementById('overlay').className, title: document.getElementById('ovTitle').textContent, text: document.getElementById('ovText').textContent }));
  await shot('4-gameover.png');
  await page.evaluate((b) => app.load({ board: b, score: 0, seed: 3 }), B([[1024, 1024, 0, 0], [2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]));
  await page.keyboard.press('ArrowLeft');
  const ovWin = await page.evaluate(() => ({ cls: document.getElementById('overlay').className, title: document.getElementById('ovTitle').textContent, cont: getComputedStyle(document.getElementById('btnContinue')).display }));
  await shot('5-win.png');
  const winMoves = await page.evaluate(() => app.state.moves);
  await page.click('#btnContinue');
  const afterCont = await page.evaluate(() => document.getElementById('overlay').className);
  const validNow = G.validMoves(await shownBoard());
  await page.keyboard.press({ up: 'ArrowUp', right: 'ArrowRight', down: 'ArrowDown', left: 'ArrowLeft' }[validNow[0]]);
  const contMoves = await page.evaluate(() => app.state.moves);
  check('overlays', /show/.test(ovOver.cls) && ovOver.title === '게임 오버' && ovOver.text.includes('1,234') &&
    /show/.test(ovWin.cls) && ovWin.title === '2048 달성!' && ovWin.cont !== 'none' && !/show/.test(afterCont) && contMoves === winMoves + 1,
    `${ovOver.title}/${ovOver.text}, ${ovWin.title}, 계속 후 ${winMoves}→${contMoves}`);

  // A7-1 시드 입력 · 최고 점수 유지
  await page.fill('#seed', '123');
  await page.click('#btnNew');
  const s123 = await shownBoard();
  const bestBefore = await page.textContent('#best');
  await page.reload();
  const bestAfter = await page.textContent('#best');
  check('seed and best', JSON.stringify(s123) === JSON.stringify(G.newGame(123).board) && bestBefore === bestAfter && bestAfter !== '0',
    `best ${bestBefore} → ${bestAfter}`);

  // A8-1 깊이 선택
  const nodes = [];
  for (const d of ['1', '2', '3']) {
    await page.selectOption('#depth', d);
    await page.click('#btnHint');
    nodes.push(Number((await page.textContent('#hintNodes')).replace(/,/g, '')));
  }
  check('depth select', nodes[0] < nodes[1] && nodes[1] < nodes[2], nodes.join(' < '));

  // 모바일 폭(375px)에서 가로 스크롤 없음
  await page.setViewportSize({ width: 375, height: 800 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  check('mobile width', !overflow, `scrollWidth ${await page.evaluate(() => document.documentElement.scrollWidth)}`);
  await shot('6-mobile.png');

  check('no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} 통과`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
