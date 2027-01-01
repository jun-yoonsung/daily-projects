// 느린 회선(Chrome DevTools "Fast 3G" 흉내: 지연 562.5ms, 내려받기 약 180KB/s) 첫 화면 시간 측정.
// 실행: node tests/gzip_server.mjs 8792 &  →  node tests/slow_network.mjs http://localhost:8792/ [횟수]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.argv[2] || 'http://localhost:8790/';
const RUNS = Number(process.argv[3] || 3);
const browser = await chromium.launch();
const times = [];
for (let i = 0; i < RUNS; i++) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 562.5, downloadThroughput: (1474 * 1024) / 8, uploadThroughput: (675 * 1024) / 8,
  });
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: 'commit' });
  await page.waitForSelector('#empty:not([hidden]), #list-area:not([hidden])', { timeout: 30000 });
  times.push(Date.now() - t0);
  await ctx.close();
}
await browser.close();
times.sort((a, b) => a - b);
console.log(`Fast 3G 첫 화면(기념일 화면 표시)까지: ${times.join(', ')}ms · 중앙값 ${times[Math.floor(times.length / 2)]}ms`);
