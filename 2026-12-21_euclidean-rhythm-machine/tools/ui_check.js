/* 화면 확인 (개발용, Playwright 필요). 실행: node tools/ui_check.js [스크린샷 폴더] */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), SHOTS = process.argv[2];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

(async () => {
  const server = http.createServer((q, s) => {
    const f = path.join(ROOT, q.url.split(/[?#]/)[0].replace(/\/$/, '/index.html'));
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); s.end(); return; }
    s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'text/plain' }); s.end(fs.readFileSync(f));
  }).listen(0);
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const errors = [], external = [];
  const watch = p => {
    p.on('console', m => m.type() === 'error' && errors.push(m.text())); p.on('pageerror', e => errors.push(String(e)));
    p.on('request', r => { if (!/^(http:\/\/localhost|data:|blob:)/.test(r.url())) external.push(r.url()); });
  };
  const page = await ctx.newPage(); watch(page);
  await page.goto(base);
  const song = () => page.evaluate(() => RhythmApp.song()), text = t => t.pattern.map(v => v ? 'x' : '-').join('');
  const row = i => page.locator('#tracks li').nth(i), shot = (p, n) => SHOTS ? p.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: true }) : null;
  let pass = 0, total = 0;
  const check = async (id, fn) => { total++; try { await fn(); pass++; console.log('통과', id); } catch (e) { console.log('실패', id, e.message); } };
  await shot(page, 'desktop');

  await check('A18 헤더', async () => {
    assert.equal(await page.textContent('h1'), '유클리드 리듬 머신');
    assert.equal(await page.locator('header p').count(), 1);
    assert.equal(await page.locator('nav a[href="https://github.com/jun-yoonsung/daily-projects/tree/main/' + path.basename(ROOT) + '"]').count(), 1);
    assert.equal(await page.locator('nav a[href="storyboard.html"]').count(), 1);
  });
  await check('A11 재생·정지', async () => {
    await page.click('#play');
    let peak = 0; const steps = new Set();
    for (let i = 0; i < 25; i++) { await page.waitForTimeout(40); peak = Math.max(peak, await page.evaluate(() => RhythmApp.level())); steps.add(await page.evaluate(() => RhythmApp.step())); }
    assert.ok(peak > 0.01, 'peak ' + peak); assert.ok(steps.size >= 4); assert.ok(await page.locator('.cells .now').count() > 0);
    await page.click('#play'); await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => RhythmApp.step()), -1); assert.equal(await page.locator('.cells .now').count(), 0);
    assert.ok(await page.evaluate(() => RhythmApp.level()) < 0.001);
  });
  await check('A12 재생 중 편집 / A22 이름', async () => {
    await page.click('#play'); await page.waitForTimeout(300);
    assert.match(await row(0).locator('.note').textContent(), /트레시요/);
    await row(0).getByLabel('타격 늘리기').click(); await row(0).getByLabel('타격 늘리기').click();
    const s0 = await page.evaluate(() => RhythmApp.step()); await page.waitForTimeout(500);
    assert.ok(await page.evaluate(() => RhythmApp.step()) > s0);
    assert.equal(text((await song()).tracks[0]), 'x-xx-xx-'); assert.match(await row(0).locator('.note').textContent(), /싱키요/);
    assert.equal(await row(0).locator('.cells [aria-pressed=true]').count(), 5);
    await row(0).getByLabel('회전 늘리기').click();
    assert.equal(text((await song()).tracks[0]), '-x-xx-xx'); assert.match(await row(0).locator('.note').textContent(), /싱키요/);
    await shot(page, 'playing'); await page.click('#play');
  });
  await check('A13 직접 고치기', async () => {
    await row(0).locator('.cells button').first().click();
    assert.match(await row(0).locator('.note').textContent(), /직접 고침.*고른 정도 9\d(\.\d)?%/);
    await page.locator('.hit[data-track="0"][data-step="0"]').click();
    assert.doesNotMatch(await row(0).locator('.note').textContent(), /직접 고침/);
    await page.locator('.hit[data-track="0"][data-step="1"]').click();
    assert.equal(text((await song()).tracks[0]), '---xx-xx');
    await row(0).getByText('고르게 되돌리기').click();
    assert.equal((await song()).tracks[0].custom, false); assert.equal((await song()).tracks[0].hits, 4);
  });
  await check('A14 트랙 관리', async () => {
    for (let i = 0; i < 3; i++) await page.click('#add');
    assert.equal(await page.locator('#tracks li').count(), 6); assert.ok(await page.locator('#add').isDisabled());
    assert.equal(await page.locator('#rings polygon').count(), 6);
    await row(5).locator('select').selectOption('shaker'); await row(5).getByText('음소거').click();
    await row(5).locator('input[type=range]').fill('33');
    const t = (await song()).tracks[5]; assert.deepEqual([t.voice, t.mute, t.vol], ['shaker', true, 33]);
    await shot(page, 'six');
    for (let i = 0; i < 5; i++) await row(0).getByText('삭제').click();
    assert.equal((await song()).tracks[0].voice, 'shaker'); assert.ok(await row(0).getByText('삭제').isHidden());
  });
  await check('A15 프리셋', async () => {
    const seen = new Set(), n = await page.locator('#presets button').count(); assert.equal(n, 6);
    for (let i = 0; i < n; i++) {
      const b = page.locator('#presets button').nth(i); await b.click(); seen.add(JSON.stringify(await song()));
      assert.equal(await b.getAttribute('aria-pressed'), 'true'); assert.equal(+await page.inputValue('#bpm'), (await song()).bpm);
    }
    assert.equal(seen.size, 6);
  });
  await check('A16 WAV 저장', async () => {
    const save = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('#wav')]); return { n: d.suggestedFilename(), b: fs.readFileSync(await d.path()) }; };
    const long = await save(); assert.match(await page.textContent('#msg'), /앞부분/); assert.ok(long.b.length <= 44 + 60 * 88200);
    await page.click('#presets button >> nth=0'); const { n, b } = await save();
    assert.match(n, /\.wav$/); assert.equal(b.toString('latin1', 0, 4), 'RIFF'); assert.equal(b.readUInt32LE(40), b.length - 44);
    assert.ok(Math.abs((b.length - 44) / 88200 - 60 / 104 * 4) < 0.001); assert.match(await page.textContent('#msg'), /끊기지/);
  });
  await check('A17 공유 주소', async () => {
    await row(1).locator('.cells button').nth(1).click(); await page.locator('#swing').fill('60');
    await page.click('#share'); await page.waitForFunction(() => /복사했습니다/.test(document.getElementById('msg').textContent));
    const url = await page.evaluate(() => navigator.clipboard.readText()), p2 = await ctx.newPage(); watch(p2);
    await p2.goto(url); assert.deepEqual(await p2.evaluate(() => RhythmApp.song()), await song());
    await p2.goto('about:blank'); await p2.goto(base + '#b=1&s=2&t=kick');
    assert.match(await p2.textContent('#msg'), /읽지 못해/); assert.equal(await p2.locator('#tracks li').count(), 3); await p2.close();
  });
  await check('A23 스페이스바', async () => {
    await page.evaluate(() => document.activeElement.blur()); await page.keyboard.press('Space');
    assert.equal(await page.textContent('#play'), '정지'); await page.keyboard.press('Space'); assert.equal(await page.textContent('#play'), '재생');
    await page.focus('#bpm'); await page.keyboard.press('Space'); assert.equal(await page.textContent('#play'), '재생');
  });
  await check('A19 모바일 375px', async () => {
    const m = await browser.newContext({ viewport: { width: 375, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), p = await m.newPage(); watch(p);
    await p.goto(base + '#b=100&s=55&t=clave~5~8~0~80~0!kick~13~32~0~80~0!conga~3~7~0~80~0');
    await p.waitForTimeout(200);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 375, 'scrollWidth');
    for (const s of ['.disc', '#play', '#wav', '#tracks']) { const b = await p.locator(s).boundingBox(); assert.ok(b.x >= 0 && b.x + b.width <= 375, s); }
    await p.locator('.cells button').nth(1).tap(); assert.ok(await p.evaluate(() => RhythmApp.song().tracks[0].custom));
    await shot(p, 'mobile');
    await p.goto(base + 'storyboard.html'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 375, 'storyboard'); await shot(p, 'story-m'); await m.close();
  });
  await check('A20 외부 요청 없음', async () => assert.deepEqual(external, []));
  await check('A21 콘솔 오류 없음', async () => assert.deepEqual(errors, []));
  console.log(`${pass}/${total} 통과`);
  await browser.close(); server.close(); process.exit(pass === total ? 0 : 1);
})();
