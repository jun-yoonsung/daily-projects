// 화면 인수 기준 확인 스크립트 (개발 확인용, Playwright 필요: 저장소 의존성 아님)
// 실행: node tools/ui_check.js [스크린샷 저장 폴더]
'use strict';
const path = require('node:path');
const { chromium } = require('playwright');

const url = 'file://' + path.join(__dirname, '..', 'index.html');
const shotDir = process.argv[2] || null;
const results = [];
const check = (name, ok, extra) => { results.push({ name, ok: !!ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);

  // 첫 화면
  check('initial empty state', await page.isVisible('text=두 입력창에 텍스트를 넣으면'));

  // AC9-1 예제
  await page.click('#btnExample');
  const rows = await page.$$eval('#sideTable tr', (t) => t.length);
  check('example', rows > 0 && (await page.inputValue('#inA')).length > 0 && (await page.inputValue('#inB')).length > 0, rows + ' rows');
  const addedBefore = Number(await page.getAttribute('#stats', 'data-added'));
  const removedBefore = Number(await page.getAttribute('#stats', 'data-removed'));

  // AC3-3 나란히 보기 색/줄 번호
  const sideInfo = await page.evaluate(() => {
    const del = document.querySelector('#sideTable td.del');
    const ins = document.querySelector('#sideTable td.ins');
    const nums = [...document.querySelectorAll('#sideTable td.n')].map((t) => t.textContent).filter(Boolean);
    const rgb = (el) => getComputedStyle(el).backgroundColor.match(/\d+/g).map(Number);
    return { del: del && rgb(del), ins: ins && rgb(ins), nums: nums.length };
  });
  const reddish = sideInfo.del && sideInfo.del[0] > sideInfo.del[1];
  const greenish = sideInfo.ins && sideInfo.ins[1] > sideInfo.ins[0];
  check('side-by-side colors & line numbers', reddish && greenish && sideInfo.nums > 0, JSON.stringify(sideInfo));
  if (shotDir) await page.screenshot({ path: path.join(shotDir, 'side.png'), fullPage: true });

  // AC5-2 단어 하이라이트
  const marks = await page.$$eval('#sideTable tr[data-kind="change"] mark', (m) => m.map((x) => x.className + ':' + x.textContent));
  check('word marks', marks.includes('del:29') && marks.includes('ins:30'), marks.slice(0, 6).join(' | '));

  // AC4-1 통합 보기
  await page.click('#tabUnified');
  const uni = await page.$$eval('#unifiedTable tr', (trs) => trs.map((tr) => [...tr.children].map((td) => td.textContent)));
  const signs = new Set(uni.map((r) => r[2].trim()));
  const hasBothNums = uni.some((r) => r[0] && r[1]);
  check('unified view', signs.has('-') && signs.has('+') && signs.has('') && hasBothNums, uni.length + ' rows');
  if (shotDir) await page.screenshot({ path: path.join(shotDir, 'unified.png'), fullPage: true });
  await page.click('#tabSide');

  // AC6-3 옵션 토글 즉시 갱신 (예제 8번째 줄은 들여쓰기만 다름)
  const simOff = await page.textContent('#simValue');
  await page.check('#optWs');
  const simOn = await page.textContent('#simValue');
  check('options', simOff !== simOn && parseInt(simOn) > parseInt(simOff), simOff + ' → ' + simOn);
  await page.uncheck('#optWs');

  // AC8-4 패치 복사 (file:// 에서 클립보드 권한이 없으면 텍스트 영역 표시)
  await page.click('#btnPatch');
  await page.waitForTimeout(200);
  const patch = await page.inputValue('#patchText');
  const boxVisible = await page.isVisible('#patchBox');
  check('patch', boxVisible && patch.startsWith('--- 원본\n+++ 수정본\n@@ '), patch.split('\n')[2]);

  // AC9-2 좌우 바꾸기
  await page.click('#btnSwap');
  const addedAfter = Number(await page.getAttribute('#stats', 'data-added'));
  const removedAfter = Number(await page.getAttribute('#stats', 'data-removed'));
  check('swap', addedAfter === removedBefore && removedAfter === addedBefore, `+${addedBefore}/-${removedBefore} → +${addedAfter}/-${removedAfter}`);

  // AC9-3 지우기
  await page.click('#btnClear');
  check('clear', (await page.inputValue('#inA')) === '' && (await page.inputValue('#inB')) === '' && (await page.isVisible('text=두 입력창에 텍스트를 넣으면')));

  // AC2-1 자동 비교 (버튼 없이 입력만)
  await page.fill('#inA', 'hello\nworld\n');
  await page.fill('#inB', 'hello\nthere\n');
  await page.waitForTimeout(500);
  check('auto compare', (await page.$$('#sideTable tr[data-kind="change"]')).length === 1);

  // AC2-2 비교 버튼
  await page.evaluate(() => { document.getElementById('inA').value = 'a\n'; document.getElementById('inB').value = 'b\nc\n'; });
  await page.click('#btnCompare');
  check('compare button', (await page.getAttribute('#stats', 'data-added')) === '2');

  // 모바일 폭에서 가로 스크롤 없음
  await page.setViewportSize({ width: 375, height: 800 });
  await page.click('#btnExample');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('mobile no horizontal page scroll', overflow <= 0, 'overflow ' + overflow + 'px');
  if (shotDir) await page.screenshot({ path: path.join(shotDir, 'mobile.png'), fullPage: true });

  check('no page errors', errors.length === 0, errors.join('; '));
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
