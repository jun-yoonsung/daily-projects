// 화면 인수 기준 확인 스크립트 (개발 확인용, Playwright 필요: 배포물의 의존성 아님)
// 실행: node tools/ui_check.js [스크린샷 저장 폴더]
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const F = require('../fourier.js');

const url = 'file://' + path.join(__dirname, '..', 'index.html');
const storyUrl = 'file://' + path.join(__dirname, '..', 'storyboard.html');
const shotDir = process.argv[2] || null;
const results = [];
const check = (name, ok, extra) => { results.push({ name, ok: !!ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  const st = (expr) => page.evaluate(expr);

  // A11 첫 화면
  const t0 = await st(() => window.__app.t);
  await sleep(600);
  const t1 = await st(() => window.__app.t);
  const first = await st(() => ({ src: window.__app.source, mode: window.__app.mode, playing: window.__app.playing, maxK: window.__app.analysis.maxK }));
  check('A11 첫 화면 하트 재생', first.src.includes('하트') && first.playing && t1 > t0 && first.maxK === 255, `t ${t0.toFixed(3)}→${t1.toFixed(3)}`);
  if (shotDir) await page.screenshot({ path: path.join(shotDir, 'desktop.png') });

  // A17 헤더
  const hdr = await st(() => ({
    h1: document.querySelector('header h1').textContent,
    lead: document.querySelector('header .lead').textContent.length,
    gh: document.getElementById('link-github').href,
    sb: document.getElementById('link-storyboard').getAttribute('href')
  }));
  check('A17 헤더', hdr.h1.includes('푸리에') && hdr.lead > 10 && hdr.gh.endsWith('/tree/main/2026-12-19_fourier-epicycles') && hdr.sb === 'storyboard.html');

  // A12 재생 제어
  await page.click('#btnPlay');
  const p1 = await st(() => window.__app.t); await sleep(400); const p2 = await st(() => window.__app.t);
  const paused = await st(() => !window.__app.playing);
  await page.click('#btnPlay');
  await page.$eval('#speed', (el) => { el.value = '1'; el.dispatchEvent(new Event('input')); });
  let a = await st(() => window.__app.t); await sleep(500); let b = await st(() => window.__app.t);
  const slow = ((b - a) + 1) % 1;
  await page.$eval('#speed', (el) => { el.value = '3'; el.dispatchEvent(new Event('input')); });
  a = await st(() => window.__app.t); await sleep(500); b = await st(() => window.__app.t);
  const fast = ((b - a) + 1) % 1;
  check('A12 재생 제어', paused && p1 === p2 && fast > slow * 2, `정지 중 t 고정=${p1 === p2}, 1×=${slow.toFixed(4)}, 3×=${fast.toFixed(4)}`);

  // A13 토글
  await page.uncheck('#optCircles'); await page.uncheck('#optOriginal');
  const off = await st(() => [window.__app.showCircles, window.__app.showOriginal]);
  await page.check('#optCircles'); await page.check('#optOriginal');
  const on = await st(() => [window.__app.showCircles, window.__app.showOriginal]);
  check('A13 토글', !off[0] && !off[1] && on[0] && on[1]);

  // A15 원 개수
  const setK = async (k) => page.$eval('#kSlider', (el, v) => { el.value = String(v); el.dispatchEvent(new Event('input')); }, k);
  await setK(5);
  const k5 = await st(() => ({ k: document.getElementById('kVal').textContent, err: window.__app.errorPercent, txt: document.getElementById('errVal').textContent }));
  await setK(50);
  const k50 = await st(() => ({ k: document.getElementById('kVal').textContent, err: window.__app.errorPercent, txt: document.getElementById('errVal').textContent }));
  const heartWorld = F.presetPoints('heart').map((p) => ({ x: 300 + p.x * 240, y: 300 + p.y * 240 }));
  const anH = F.analyze(heartWorld, 256);
  const exp5 = F.errorPercent(anH, 5), exp50 = F.errorPercent(anH, 50);
  check('A15 원 개수', k5.k === '5' && k50.k === '50' && k50.err < k5.err && Math.abs(k5.err - exp5) < 1e-9 && Math.abs(k50.err - exp50) < 1e-9 && k5.txt === exp5.toFixed(2) + '%',
    `K=5 ${k5.txt}, K=50 ${k50.txt}`);

  // A16 스펙트럼
  await setK(12);
  const sp = await st(() => ({ used: document.getElementById('spectrum').dataset.used, bars: document.getElementById('spectrum').dataset.bars }));
  check('A16 스펙트럼', sp.used === '12' && sp.bars === '64', JSON.stringify(sp));

  // A20 오차 목표
  await page.click('#btnTarget');
  const tgt = await st(() => window.__app.K);
  check('A20 오차 1% 맞추기', tgt === F.minKForError(anH, 1) && F.errorPercent(anH, tgt) <= 1, `K=${tgt}`);

  // A21 내보내기
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnExport')]);
  const dlPath = await dl.path();
  const json = JSON.parse(fs.readFileSync(dlPath, 'utf8'));
  check('A21 계수 JSON', dl.suggestedFilename() === 'fourier-epicycles.json' && json.format === 'fourier-epicycles' && json.coefficients.length === 256);

  // A14 프리셋 변경
  const errBefore = await st(() => window.__app.errorPercent);
  await page.selectOption('#preset', 'star');
  const star = await st(() => ({ src: window.__app.source, err: window.__app.errorPercent, info: document.getElementById('specInfo').textContent }));
  check('A14 프리셋 변경', star.src.includes('별') && star.err !== errBefore && star.info.length > 0, star.src);

  // A9 직접 그리기
  await page.click('#btnDraw');
  const box = await page.$eval('#canvas', (c) => { const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; });
  const cx = box.x + box.w / 2, cy = box.y + box.w / 2, R = box.w * 0.3;
  await page.mouse.move(cx + R, cy);
  await page.mouse.down();
  for (let i = 1; i <= 80; i++) { const ang = (2 * Math.PI * i) / 80; await page.mouse.move(cx + R * Math.cos(ang), cy + R * Math.sin(ang)); }
  if (shotDir) await page.screenshot({ path: path.join(shotDir, 'drawing.png') });
  await page.mouse.up();
  const drawn = await st(() => ({ src: window.__app.source, mode: window.__app.mode, maxK: window.__app.analysis.maxK, playing: window.__app.playing, slider: document.getElementById('kSlider').max, c1: window.__app.analysis.comps[0] }));
  check('A9 직접 그리기', drawn.src.startsWith('직접 그림') && drawn.mode === 'play' && drawn.playing && drawn.maxK === 255 && drawn.slider === '255' && Math.abs(drawn.c1.k) === 1, `${drawn.src}, 첫 성분 k=${drawn.c1.k}`);

  // A10 짧은 그림
  await page.click('#btnDraw');
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 3, cy + 2); await page.mouse.up();
  const shortRes = await st(() => ({ src: window.__app.source, msg: document.getElementById('msg').textContent, mode: window.__app.mode }));
  check('A10 짧은 그림 안내', shortRes.src === drawn.src && shortRes.msg.includes('조금 더 길게') && shortRes.mode === 'play', shortRes.msg);

  check('콘솔 오류 없음 (데스크톱)', errors.length === 0, errors.join(' | '));

  // A18 모바일
  const mctx = await browser.newContext({ viewport: { width: 375, height: 760 }, deviceScaleFactor: 2, hasTouch: true });
  const mp = await mctx.newPage();
  const merr = [];
  mp.on('pageerror', (e) => merr.push(e.message));
  mp.on('console', (m) => { if (m.type() === 'error') merr.push(m.text()); });
  await mp.goto(url);
  await sleep(400);
  const lay = await mp.evaluate(() => {
    const c = document.getElementById('canvas').getBoundingClientRect();
    return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, left: c.left, right: c.right };
  });
  if (shotDir) await mp.screenshot({ path: path.join(shotDir, 'mobile.png'), fullPage: true });
  check('A18 모바일 375px', lay.sw <= lay.cw && lay.left >= 0 && lay.right <= 375 && merr.length === 0, JSON.stringify(lay));

  // 스토리보드 열림
  const sp2 = await context.newPage();
  const serr = [];
  sp2.on('pageerror', (e) => serr.push(e.message));
  await sp2.goto(storyUrl);
  const scenes = await sp2.$$eval('.scene', (s) => s.length);
  check('storyboard 장면 6개·오류 없음', scenes === 6 && serr.length === 0, `장면 ${scenes}`);

  await browser.close();
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n화면 확인 ${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
