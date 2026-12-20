// 화면 인수 기준 확인 스크립트 (개발 확인용, Playwright 필요: 배포물의 의존성 아님)
// 실행: node tools/ui_check.js [스크린샷 저장 폴더]
//  - 프로젝트 폴더를 내장 정적 서버(http)로 띄워 확인한다.
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const { chromium } = require('playwright');
const WFC = require('../wfc.js');
const SETS = require('../tilesets.js');

const ROOT = path.join(__dirname, '..');
const shotDir = process.argv[2] || null;
const results = [];
const check = (name, ok, extra) => { results.push({ name, ok: !!ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css' };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
      if (!p.startsWith(ROOT) || !fs.existsSync(p)) { res.writeHead(404); res.end('404'); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
      fs.createReadStream(p).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

(async () => {
  const srv = await serve();
  const base = 'http://127.0.0.1:' + srv.address().port + '/';
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1200, height: 950 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [], external = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) external.push(r.url()); });
  await page.goto(base + 'index.html');
  const st = (fn, arg) => page.evaluate(fn, arg);
  const info = () => st(() => ({ c: window.__app.model.collapsedCount(), status: window.__app.model.status, playing: window.__app.playing, N: window.__app.width * window.__app.height }));

  // A11 첫 화면: 지형 24×24 애니메이션 → 완성
  const i0 = await info();
  await sleep(150);
  const i1 = await info();
  const first = await st(() => ({ ts: window.__app.tilesetId, w: window.__app.width, h: window.__app.height }));
  let fin = null;
  for (let k = 0; k < 100; k++) { fin = await info(); if (fin.status !== 'running') break; await sleep(100); }
  const verifyText = await page.textContent('#verify');
  check('A11 첫 화면 자동 생성·완성', first.ts === 'terrain' && first.w === 24 && first.h === 24 && i0.playing && i1.c >= i0.c && fin.status === 'done' && fin.c === 576 && verifyText.includes('위반 0') && (await page.textContent('#progress')) === '576 / 576',
    `처음 ${i0.c}→${i1.c}, 끝 ${fin.c} ${fin.status}, 검증 "${verifyText}"`);
  if (shotDir) await page.screenshot({ path: path.join(shotDir, 'desktop-done.png') });

  // A17 헤더
  const hdr = await st(() => ({
    h1: document.querySelector('header h1').textContent,
    lead: document.querySelector('header .lead').textContent.length,
    gh: document.getElementById('link-github').href,
    sb: document.getElementById('link-storyboard').getAttribute('href')
  }));
  check('A17 헤더', hdr.h1.includes('파동 함수 붕괴') && hdr.lead > 20 && hdr.gh.endsWith('/tree/main/2026-12-20_wave-function-collapse') && hdr.sb === 'storyboard.html');

  // A12 실행 제어
  await page.click('#btnReset');
  const r0 = await info();
  await page.click('#btnStep');
  const r1 = await info();
  await page.click('#btnPlay'); // 실행
  await sleep(120);
  await page.click('#btnPlay'); // 일시정지
  const p1 = await info(); await sleep(300); const p2 = await info();
  await page.click('#btnFinish');
  const f1 = await info();
  await page.click('#btnReset');
  const r2 = await info();
  check('A12 실행 제어', r0.c === 0 && !r0.playing && r1.c >= 1 && p1.c === p2.c && !p2.playing && f1.status === 'done' && f1.c === f1.N && r2.c === 0,
    `초기화 ${r0.c}, 한 단계 ${r1.c}, 정지 ${p1.c}=${p2.c}, 즉시 완성 ${f1.status}, 재초기화 ${r2.c}`);

  // A15 시각화: 엔트로피 농도 + 통계
  await page.click('#btnStep'); await page.click('#btnStep'); await page.click('#btnStep');
  const vis = await st(() => {
    const a = window.__app, m = a.model, cv = document.getElementById('canvas'), g = cv.getContext('2d');
    const dpr = window.devicePixelRatio || 1, s = a.cellSize;
    const counts = Array.from(m.counts());
    const shades = {};
    for (let c = 0; c < counts.length; c++) {
      if (counts[c] <= 1 || shades[counts[c]] != null) continue;
      const x = c % a.width, y = (c / a.width) | 0;
      const px = g.getImageData(Math.floor((x * s + 2) * dpr), Math.floor((y * s + 2) * dpr), 1, 1).data;
      shades[counts[c]] = px[0];
    }
    return { shades, steps: document.getElementById('stSteps').textContent, status: document.getElementById('status').textContent };
  });
  const keys = Object.keys(vis.shades).map(Number).sort((a, b) => a - b);
  const monotone = keys.length >= 2 && keys.every((k, i) => i === 0 || vis.shades[k] < vis.shades[keys[i - 1]]);
  check('A15 엔트로피 농도·통계', monotone && vis.steps === '3' && vis.status === '일시정지', `후보 수→밝기 ${JSON.stringify(vis.shades)}, 단계 ${vis.steps}, 상태 ${vis.status}`);
  if (shotDir) await page.screenshot({ path: path.join(shotDir, 'desktop-steps.png') });

  // A22 칸 정보 (호버)
  const box = await page.locator('#canvas').boundingBox();
  const cell = await st(() => { const a = window.__app; const cs = a.model.counts(); for (let c = 0; c < cs.length; c++) if (cs[c] > 1) return { x: c % a.width, y: (c / a.width) | 0, n: cs[c], s: a.cellSize }; return null; });
  await page.mouse.move(box.x + cell.x * cell.s + cell.s / 2, box.y + cell.y * cell.s + cell.s / 2);
  const ci = await page.textContent('#cellInfo');
  check('A22 칸 정보', ci.includes(`(${cell.x},${cell.y})`) && ci.includes(`후보 ${cell.n}개`), ci);

  // A16 고정 UI: 산을 가운데 칸에, 불가능한 핀은 거부
  await page.click('#btnReset');
  await page.click('#palette button[data-key="mountain"]');
  const cx = 12, cy = 12;
  await page.mouse.click(box.x + cx * cell.s + cell.s / 2, box.y + cy * cell.s + cell.s / 2);
  const pinState = await st(() => ({ pins: window.__app.pins.slice(), cand: window.__app.model.candidates(12, 11).length, msg: document.getElementById('msg').textContent }));
  await page.click('#palette button[data-key="deep"]');
  await page.mouse.click(box.x + 13 * cell.s + cell.s / 2, box.y + 12 * cell.s + cell.s / 2);
  const rej = await st(() => ({ pins: window.__app.pins.length, msg: document.getElementById('msg').textContent, cls: document.getElementById('msg').className }));
  await page.click('#palette button[data-key="deep"]'); // 고정 모드 끄기
  await page.click('#btnFinish');
  const pinDone = await st(() => { const a = window.__app; const g = a.model.getGrid(); return { status: a.model.status, t: a.rules.tiles[g[12 * a.width + 12]].key }; });
  check('A16 고정 UI', pinState.pins.length === 1 && pinState.cand === 2 && rej.pins === 1 && rej.cls === 'err' && /고정할 수 없습니다/.test(rej.msg) && pinDone.status === 'done' && pinDone.t === 'mountain',
    `핀 ${pinState.pins.length}, 옆칸 후보 ${pinState.cand}, 거부 "${rej.msg}", 결과 ${pinDone.t}`);
  if (shotDir) await page.screenshot({ path: path.join(shotDir, 'desktop-pin.png') });

  // A23 저장
  const [dl1] = await Promise.all([page.waitForEvent('download'), page.click('#btnPng')]);
  const pngPath = await dl1.path();
  const pngOk = fs.readFileSync(pngPath).subarray(1, 4).toString() === 'PNG';
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#btnJson')]);
  const json = JSON.parse(fs.readFileSync(await dl2.path(), 'utf8'));
  check('A23 PNG·JSON 저장', pngOk && dl1.suggestedFilename().endsWith('.png') && json.width === 24 && json.grid.length === 24 && json.grid.every((r) => r.length === 24 && r.every(Boolean)) && json.grid[12][12] === 'mountain',
    `${dl1.suggestedFilename()}, ${dl2.suggestedFilename()}`);
  await page.click('#btnClearPins');

  // A13 설정: 타일셋·크기 변경, 범위 보정
  const tsResults = [];
  for (const id of ['pipes', 'roads']) {
    await page.selectOption('#tileset', id);
    const a = await st(() => ({ id: window.__app.tilesetId, c: window.__app.model.collapsedCount(), T: window.__app.rules.T, pal: document.querySelectorAll('#palette button[data-key]').length - 1 }));
    await page.click('#btnFinish');
    const v = await st(() => { const a = window.__app; return { s: a.model.status, ok: WFC.verify(a.rules, a.model.getGrid(), a.width, a.height).ok }; });
    tsResults.push(a.id === id && a.T === WFC.compile(SETS.byId[id]).T && a.pal === a.T && v.s === 'done' && v.ok);
    if (shotDir) await page.screenshot({ path: path.join(shotDir, 'desktop-' + id + '.png') });
  }
  await page.fill('#w', '3'); await page.press('#w', 'Enter'); await page.locator('#w').blur();
  await page.fill('#h', '49'); await page.press('#h', 'Enter'); await page.locator('#h').blur();
  await sleep(200);
  const sz = await st(() => ({ w: window.__app.width, h: window.__app.height, wv: document.getElementById('w').value, hv: document.getElementById('h').value, N: window.__app.model.width * window.__app.model.height, cw: document.getElementById('canvas').getBoundingClientRect().width }));
  check('A13 설정 변경', tsResults.every(Boolean) && sz.w === 4 && sz.h === 48 && sz.wv === '4' && sz.hv === '48' && sz.N === 192, `타일셋 ${tsResults}, 크기 ${sz.w}×${sz.h}`);

  // A14 시드
  await page.selectOption('#tileset', 'terrain');
  await page.fill('#w', '16'); await page.locator('#w').blur();
  await page.fill('#h', '12'); await page.locator('#h').blur();
  await page.fill('#seed', '봄바람'); await page.locator('#seed').blur();
  await page.click('#btnFinish');
  const g1 = await st(() => JSON.stringify(window.__app.model.toJSON().grid));
  await page.click('#btnReset'); await page.click('#btnFinish');
  const g2 = await st(() => JSON.stringify(window.__app.model.toJSON().grid));
  const s0 = await page.inputValue('#seed');
  await page.click('#btnDice'); await page.click('#btnFinish');
  const s1 = await page.inputValue('#seed');
  const g3 = await st(() => JSON.stringify(window.__app.model.toJSON().grid));
  // 엔진 단독 실행 결과와도 같아야 한다
  const engine = WFC.createModel(WFC.compile(SETS.byId.terrain), { width: 16, height: 12, seed: '봄바람' }); engine.run();
  check('A14 시드 재현', g1 === g2 && g1 === JSON.stringify(engine.toJSON().grid) && s1 !== s0 && g3 !== g1, `시드 ${s0}→${s1}`);

  // A20 콘솔 오류 (데스크톱)
  const errDesktop = errors.length;

  // A18 모바일 375px
  const mob = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const mp = await mob.newPage();
  mp.on('pageerror', (e) => errors.push(e.message));
  mp.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await mp.goto(base + 'index.html');
  await sleep(1500);
  const m = await mp.evaluate(() => {
    const cv = document.getElementById('canvas').getBoundingClientRect();
    const vis = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.width > 0 && r.right <= window.innerWidth + 1; };
    return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, cl: cv.left, cr: cv.right, btns: ['btnPlay', 'btnStep', 'btnFinish', 'btnReset', 'tileset', 'seed'].every(vis) };
  });
  // 탭으로 핀 꽂기 (터치)
  await mp.click('#palette button[data-key="grass"]');
  const mbox = await mp.locator('#canvas').boundingBox();
  await mp.tap('#canvas', { position: { x: mbox.width / 2, y: mbox.height / 2 } });
  const mpins = await mp.evaluate(() => window.__app.pins.length);
  if (shotDir) await mp.screenshot({ path: path.join(shotDir, 'mobile.png'), fullPage: true });
  check('A18 모바일 375px', m.sw <= m.iw && m.cl >= 0 && m.cr <= m.iw && m.btns && mpins === 1, JSON.stringify(m) + ` 탭 핀 ${mpins}`);

  // A19 외부 요청 없음
  check('A19 외부 요청 없음', external.length === 0, external.join(', '));
  // A20 콘솔 오류 없음
  check('A20 콘솔 오류 없음', errors.length === 0, `데스크톱 ${errDesktop}, 전체 ${errors.length} ${errors.slice(0, 3).join(' | ')}`);

  // 스토리보드도 오류 없이 열리는지
  const sp = await context.newPage();
  const sbErr = [];
  sp.on('pageerror', (e) => sbErr.push(e.message));
  await sp.goto(base + 'storyboard.html');
  const scenes = await sp.evaluate(() => document.querySelectorAll('.scene').length);
  check('스토리보드 열림', scenes === 6 && sbErr.length === 0, `장면 ${scenes}`);

  await browser.close();
  srv.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 통과`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
