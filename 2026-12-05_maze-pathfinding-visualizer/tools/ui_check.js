// 화면 인수 기준 확인 스크립트 (개발 확인용, Playwright 필요: 저장소 의존성 아님)
// 실행: node tools/ui_check.js [스크린샷 저장 폴더]
'use strict';
const path = require('node:path');
const { chromium } = require('playwright');
const Maze = require('../maze.js');

const url = 'file://' + path.join(__dirname, '..', 'index.html');
const shotDir = process.argv[2] || null;
const results = [];
const check = (name, ok, extra) => { results.push({ name, ok: !!ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);

  const stats = () => page.textContent('#stats');
  const visitedCount = async () => Number(await page.textContent('#visitedCount').catch(() => 'NaN'));
  const setSpeed = (v) => page.$eval('#speed', (el, v) => { el.value = v; el.dispatchEvent(new Event('input')); }, v);
  const gridText = () => page.evaluate(() => Maze.toText(app.state.grid));
  // 칸 (x,y) 중앙의 화면 좌표
  const cellPos = async (x, y) => page.evaluate(([x, y]) => {
    const c = document.getElementById('board').getBoundingClientRect(), g = app.state.grid;
    return { x: c.left + (x + 0.5) * c.width / g.w, y: c.top + (y + 0.5) * c.height / g.h };
  }, [x, y]);
  const nonBlank = () => page.evaluate(() => {
    const c = document.getElementById('board'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const colors = new Set();
    for (let i = 0; i < d.length; i += 4 * 97) colors.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]);
    return colors.size;
  });

  // A4-1 첫 화면
  const expected = Maze.toText(Maze.generate({ w: 31, h: 21, seed: 42, algorithm: 'backtracker' }));
  const first = await gridText();
  const canvasSize = await page.$eval('#board', (c) => [c.width, c.height]);
  check('initial render', first === expected && (await nonBlank()) >= 3 && /31×21 미로/.test(await stats()) && canvasSize[0] > 300 && errors.length === 0,
    `canvas ${canvasSize.join('x')}, colors ${await nonBlank()}, errors ${errors.length}`);
  if (shotDir) await page.screenshot({ path: path.join(shotDir, '1-initial.png') });

  // A4-2 애니메이션 실행 (보통)
  await setSpeed(3);
  await page.click('#btnRun');
  await sleep(150);
  const c1 = await visitedCount();
  await sleep(250);
  const c2 = await visitedCount();
  const runLabel = await page.textContent('#btnRun');
  await page.waitForFunction(() => /경로/.test(document.getElementById('stats').textContent), null, { timeout: 15000 });
  const eng = Maze.solve(Maze.generate({ seed: 42 }), 'bfs');
  const done = await stats();
  check('animate run', c1 > 0 && c2 > c1 && runLabel === '일시정지' && done.includes(`방문 ${eng.visited.length}`) && done.includes(`경로 ${eng.path.length - 1}`) && done.includes('최단 ✓'),
    `${c1} → ${c2}, "${done}"`);
  if (shotDir) await page.screenshot({ path: path.join(shotDir, '2-bfs-done.png') });

  // A4-3 일시정지 / 재개 (느림)
  await setSpeed(2);
  await page.selectOption('#alg', 'dfs');
  await page.click('#btnRun');
  await sleep(200);
  await page.click('#btnRun'); // 일시정지
  const p1 = await visitedCount();
  const pausedLabel = await page.textContent('#btnRun');
  await sleep(400);
  const p2 = await visitedCount();
  await setSpeed(4);
  await page.click('#btnRun'); // 재개
  await sleep(200);
  const p3 = await visitedCount();
  await page.waitForFunction(() => /경로/.test(document.getElementById('stats').textContent), null, { timeout: 15000 });
  check('pause resume', p1 > 0 && p1 === p2 && pausedLabel === '재개' && p3 > p2 && (await page.textContent('#btnRun')) === '탐색 실행', `${p1} = ${p2} → ${p3}`);

  // A4-4 즉시
  await setSpeed(5);
  await page.selectOption('#alg', 'astar');
  await page.click('#btnRun');
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const ea = Maze.solve(Maze.generate({ seed: 42 }), 'astar');
  const inst = await stats();
  check('instant run', inst.includes(`A* · 방문 ${ea.visited.length}`) && inst.includes(`경로 ${ea.path.length - 1}`), inst);

  // A5-1 모두 비교 (루프 30%)
  await page.$eval('#loops', (el) => { el.value = 30; el.dispatchEvent(new Event('input')); });
  await page.click('#btnNew');
  await page.click('#btnCompare');
  const rows = await page.$$eval('#compareBody tr', (trs) => trs.map((tr) => [...tr.children].map((td) => td.textContent)));
  const ref = Maze.compareAll(Maze.generate({ seed: 42, loops: 0.3 }));
  const refRows = ref.map((r) => [r.label, String(r.visited), String(r.length), r.shortest ? '✓' : '✗']);
  check('compare table', JSON.stringify(rows) === JSON.stringify(refRows) && (await page.textContent('#loopsVal')) === '30%', JSON.stringify(rows));
  if (shotDir) await page.screenshot({ path: path.join(shotDir, '3-compare.png') });

  // A6-1 / A6-3 벽 편집 + 결과 지우기
  await page.selectOption('#alg', 'bfs');
  await page.click('#btnRun'); // 즉시 모드
  await sleep(50);
  const hadResult = await page.evaluate(() => !!app.state.result);
  const target = await page.evaluate(() => {
    const g = app.state.grid;
    for (let y = 1; y < g.h - 1; y++) for (let x = 1; x < g.w - 1; x++) {
      if (g.cells[y * g.w + x] === 0 && !(x === g.start[0] && y === g.start[1]) && !(x === g.goal[0] && y === g.goal[1])) return [x, y];
    }
  });
  let pos = await cellPos(...target);
  await page.mouse.click(pos.x, pos.y);
  const afterWall = await page.evaluate(([x, y]) => app.state.grid.cells[y * app.state.grid.w + x], target);
  const clearedByEdit = await page.evaluate(() => app.state.result === null);
  await page.mouse.click(pos.x, pos.y);
  const afterOpen = await page.evaluate(([x, y]) => app.state.grid.cells[y * app.state.grid.w + x], target);
  pos = await cellPos(0, 3);
  await page.mouse.click(pos.x, pos.y);
  const borderSame = await page.evaluate(() => app.state.grid.cells[3 * app.state.grid.w] === 1);
  // 결과 지우기 버튼
  await page.click('#btnRun');
  await sleep(50);
  await page.click('#btnClear');
  const clearedByBtn = await page.evaluate(() => app.state.result === null) && /미로/.test(await stats());
  check('edit walls', hadResult && afterWall === 1 && clearedByEdit && afterOpen === 0 && borderSame && clearedByBtn,
    `wall ${afterWall}, open ${afterOpen}, border ${borderSame}, cleared ${clearedByEdit}/${clearedByBtn}`);

  // A6-2 출발 드래그
  await page.$eval('#loops', (el) => { el.value = 0; el.dispatchEvent(new Event('input')); });
  await page.click('#btnNew');
  const g0 = Maze.generate({ seed: 42 });
  const right = g0.cells[1 * g0.w + 2] === 0 ? [3, 1] : [1, 3];
  const sPos = await cellPos(1, 1), dPos = await cellPos(...right);
  await page.mouse.move(sPos.x, sPos.y);
  await page.mouse.down();
  await page.mouse.move((sPos.x + dPos.x) / 2, (sPos.y + dPos.y) / 2, { steps: 3 });
  await page.mouse.move(dPos.x, dPos.y, { steps: 3 });
  await page.mouse.up();
  const newStart = await page.evaluate(() => app.state.grid.start);
  // 벽 칸으로 드래그 시도 → 이동 안 됨
  const wallCands = Maze.DIRS.map(([dx, dy]) => [right[0] + dx, right[1] + dy]).filter(([x, y]) => g0.cells[y * g0.w + x] === 1);
  const wallCell = wallCands.find(([x, y]) => !Maze.isBorder(g0, x, y)) || wallCands[0];
  const isWall = g0.cells[wallCell[1] * g0.w + wallCell[0]] === 1;
  const a = await cellPos(...right), b = await cellPos(...wallCell);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 3 }); await page.mouse.up();
  const stillStart = await page.evaluate(() => app.state.grid.start);
  await page.click('#btnRun');
  await sleep(50);
  const firstVisited = await page.evaluate(() => app.state.result.visited[0]);
  check('drag start', JSON.stringify(newStart) === JSON.stringify(right) && (isWall && JSON.stringify(stillStart) === JSON.stringify(right)) &&
    firstVisited === right[1] * g0.w + right[0] && /경로 \d+/.test(await stats()), `start ${JSON.stringify(newStart)}, wall-try ${JSON.stringify(stillStart)} (wall=${isWall})`);

  // A5-2 경로 없음
  await page.click('#btnNew');
  await page.evaluate(() => {
    const g = app.state.grid, [gx, gy] = g.goal;
    for (const [dx, dy] of Maze.DIRS) Maze.setCell(g, gx + dx, gy + dy, 1);
  });
  await page.click('#btnRun');
  await sleep(50);
  const np = await stats();
  await page.click('#btnCompare');
  const npRows = await page.$$eval('#compareBody tr td:nth-child(3)', (tds) => tds.map((t) => t.textContent));
  check('no path', /경로 없음/.test(np) && npRows.every((t) => t === '경로 없음'), np);
  if (shotDir) await page.screenshot({ path: path.join(shotDir, '4-no-path.png') });

  // A7-2 텍스트 내보내기/불러오기
  await page.fill('#seed', '777');
  await page.selectOption('#gen', 'prim');
  await page.click('#btnNew');
  await page.click('#btnExport');
  const exported = await page.inputValue('#text');
  await page.fill('#seed', '1');
  await page.click('#btnNew');
  const changed = (await gridText()) !== exported;
  await page.click('#btnImport');
  const restored = (await gridText()) === exported;
  const okMsg = await page.textContent('#msg');
  await page.fill('#text', '#####\n#S.x#\n#..G#\n#####');
  await page.click('#btnImport');
  const errMsg = await page.textContent('#msg');
  check('text io', exported === Maze.toText(Maze.generate({ seed: 777, algorithm: 'prim' })) && changed && restored && /불러왔습니다/.test(okMsg) && /허용되지 않습니다/.test(errMsg) && (await gridText()) === exported,
    `${okMsg} / ${errMsg}`);

  // A1-2 화면 크기 오류
  await page.fill('#w', '30');
  await page.click('#btnNew');
  const sizeErr = await page.textContent('#msg');
  await page.fill('#w', '31');

  // A8-1 단축키
  await page.fill('#seed', '5');
  await page.selectOption('#gen', 'backtracker');
  await page.click('h1');
  await page.keyboard.press('n');
  const nOk = (await gridText()) === Maze.toText(Maze.generate({ seed: 5 }));
  await page.keyboard.press('Space');
  await sleep(50);
  const spaceOk = await page.evaluate(() => !!app.state.result);
  await page.keyboard.press('c');
  const cOk = await page.evaluate(() => app.state.result === null);
  await page.focus('#seed');
  await page.keyboard.press('n'); // 입력 칸 포커스 → 무시
  const ignored = (await gridText()) === Maze.toText(Maze.generate({ seed: 5 }));
  check('shortcuts', nOk && spaceOk && cOk && ignored, `N ${nOk}, Space ${spaceOk}, C ${cOk}, ignore ${ignored}`);

  check('size error message', /가로 크기는 5~101 사이의 홀수/.test(sizeErr), sizeErr);

  // 큰 미로 성능(참고)
  await page.fill('#w', '101'); await page.fill('#h', '101');
  const t0 = Date.now();
  await page.click('#btnNew');
  await page.click('#btnCompare');
  console.log(`INFO 101×101 생성+비교 ${Date.now() - t0}ms`);
  if (shotDir) await page.screenshot({ path: path.join(shotDir, '5-large.png') });

  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
