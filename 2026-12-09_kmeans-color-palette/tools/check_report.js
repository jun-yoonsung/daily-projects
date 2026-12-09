// 헤드리스 Chromium 으로 리포트를 열어 콘솔 오류·이미지 로딩·픽셀 일치를 확인한다.
// 사용: node tools/check_report.js out/report.html out/probe.json [스크린샷.png]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const [html, probe, shot] = process.argv.slice(2);
  const expected = JSON.parse(fs.readFileSync(probe, 'utf8'));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('request', r => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) errors.push('외부 요청: ' + r.url()); });
  await page.goto('file://' + path.resolve(html));
  const info = await page.evaluate(() => {
    const imgs = [...document.querySelectorAll('figure img')];
    const c = document.createElement('canvas');
    const im = imgs[0];
    c.width = im.naturalWidth; c.height = im.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(im, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const px = [];
    for (let i = 0; i < c.width * c.height; i += 397) px.push([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]);
    return { sizes: imgs.map(i => [i.naturalWidth, i.naturalHeight]), px,
             swatches: document.querySelectorAll('.sw').length,
             circles: document.querySelectorAll('svg.elbow circle').length };
  });
  const mismatch = info.px.filter((p, i) => p.join() !== expected[i].join()).length;
  if (shot) await page.screenshot({ path: shot, fullPage: true });
  await browser.close();
  console.log(JSON.stringify({ errors, sizes: info.sizes, swatches: info.swatches, elbowPoints: info.circles,
                               probed: info.px.length, mismatch }));
  const ok = errors.length === 0 && info.sizes.every(s => s[0] > 0) && mismatch === 0;
  console.log(ok ? 'OK' : 'FAIL');
  process.exit(ok ? 0 : 1);
})();
