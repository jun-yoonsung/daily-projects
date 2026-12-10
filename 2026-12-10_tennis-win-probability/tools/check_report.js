// 리포트 화면 확인: 콘솔 오류·외부 요청 없이 SVG 가 렌더링되는지 검사 + 스크린샷
// 실행: node tools/check_report.js out/report.html [out/report.png]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const file = path.resolve(process.argv[2] || 'out/report.html');
  const shot = process.argv[3] || 'out/report.png';
  const browser = await chromium.launch();
  const errors = [], external = [];
  for (const scheme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 980, height: 900 }, colorScheme: scheme });
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (!r.url().startsWith('file:')) external.push(r.url()); });
    await page.goto('file://' + file);
    const info = await page.evaluate(() => {
      const svg = document.querySelector('#chart');
      const line = document.querySelector('#line');
      const box = svg.getBoundingClientRect();
      return {
        svgW: Math.round(box.width), svgH: Math.round(box.height),
        lineLen: Math.round(line.getTotalLength()), pts: line.points.numberOfItems,
        keys: document.querySelectorAll('circle.key').length,
        rows: document.querySelectorAll('#top tbody tr').length,
        stroke: getComputedStyle(line).stroke, bg: getComputedStyle(document.body).backgroundColor,
        score: document.querySelector('#scoreline').textContent,
      };
    });
    console.log(scheme, JSON.stringify(info));
    if (!(info.svgW > 300 && info.lineLen > 100 && info.keys === 5 && info.rows === 5)) errors.push('렌더링 값 이상: ' + JSON.stringify(info));
    await page.screenshot({ path: shot.replace('.png', `-${scheme}.png`), fullPage: true });
    await page.close();
  }
  await browser.close();
  if (errors.length || external.length) { console.log('실패', errors, external); process.exit(1); }
  console.log('OK: 콘솔 오류 0, 외부 요청 0');
})();
