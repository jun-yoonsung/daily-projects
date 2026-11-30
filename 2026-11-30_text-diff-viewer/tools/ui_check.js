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

  // ---- 선택 기능 F10~F12 ----
  const fs = require('node:fs');
  const os = require('node:os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diffui-'));
  const base = Array.from({ length: 200 }, (_, i) => `line ${i + 1}: 설정 값 ${i * 7}`);
  const mod = base.slice(); mod[4] = 'line 5: 바뀐 값 999'; mod[189] = 'line 190: 바뀐 값 777';
  const fA = path.join(tmp, 'config_v1.txt'), fB = path.join(tmp, 'config_v2.txt');
  fs.writeFileSync(fA, base.join('\n') + '\n'); fs.writeFileSync(fB, mod.join('\n') + '\n');

  // ACO-1a 파일 열기
  await page.setInputFiles('#fileA', fA);
  await page.setInputFiles('#fileB', fB);
  await page.waitForFunction(() => document.getElementById('nameB').textContent.includes('config_v2.txt'));
  const okA = (await page.inputValue('#inA')) === fs.readFileSync(fA, 'utf8');
  const okB = (await page.inputValue('#inB')) === fs.readFileSync(fB, 'utf8');
  const nameA = await page.textContent('#nameA');
  check('file open', okA && okB && nameA.includes('config_v1.txt') && (await page.getAttribute('#stats', 'data-added')) === '2', nameA);

  // ACO-2d 접기/펼치기 (나란히)
  const folds = await page.$$eval('#sideTable tr.fold', (t) => t.map((x) => x.textContent.trim()));
  const trBefore = await page.$$eval('#sideTable tr', (t) => t.length);
  if (shotDir) await page.screenshot({ path: path.join(shotDir, 'fold.png'), fullPage: true });
  const hiddenFirst = parseInt(folds[0].replace(/\D+/, ''), 10);
  await page.click('#sideTable tr.fold button');
  const trAfter = await page.$$eval('#sideTable tr', (t) => t.length);
  // 통합 보기에서도 접힘 행 존재 + 펼치기
  await page.click('#tabUnified');
  const uFolds = await page.$$('#unifiedTable tr.fold');
  const uBefore = await page.$$eval('#unifiedTable tr', (t) => t.length);
  await page.click('#unifiedTable tr.fold >> nth=-1');
  const uAfter = await page.$$eval('#unifiedTable tr', (t) => t.length);
  await page.click('#tabSide');
  check('fold expand', folds.length === 2 && folds.every((f) => f.includes('줄 숨김')) && trAfter === trBefore - 1 + hiddenFirst && uFolds.length >= 1 && uAfter > uBefore,
    `${folds.join(' / ')} · side ${trBefore}→${trAfter} · unified ${uBefore}→${uAfter}`);

  // ACO-2e 접기 끄기
  await page.uncheck('#optFold');
  const noFold = (await page.$$('#sideTable tr.fold')).length === 0 && (await page.$$eval('#sideTable tr', (t) => t.length)) === 200;
  check('fold toggle', noFold);

  // ACO-3b 다음/이전 이동 (접기 끈 200줄 상태 → 스크롤이 실제로 필요)
  const navText = () => page.textContent('#navPos');
  const pos0 = await navText();
  const visibleCurrent = () => page.evaluate(() => {
    const v = document.getElementById('view'), cur = v.querySelector('tr.current');
    if (!cur) return null;
    const vr = v.getBoundingClientRect(), r = cur.getBoundingClientRect();
    return { i: Number(cur.dataset.i), inside: r.top >= vr.top && r.bottom <= vr.bottom };
  });
  await page.click('#btnNext'); const p1 = await navText(); const c1 = await visibleCurrent();
  await page.click('#btnNext'); const p2 = await navText(); const c2 = await visibleCurrent();
  if (shotDir) await page.screenshot({ path: path.join(shotDir, 'nav.png') });
  await page.click('#btnNext'); const p3 = await navText();
  await page.click('#btnPrev'); const p4 = await navText();
  check('nav', pos0 === '변경 2곳' && p1 === '변경 1/2' && p2 === '변경 2/2' && p3 === '변경 1/2' && p4 === '변경 2/2' &&
    c1 && c1.i === 4 && c1.inside && c2 && c2.i === 189 && c2.inside, [pos0, p1, p2, p3, p4, JSON.stringify(c1), JSON.stringify(c2)].join(' '));
  await page.check('#optFold');

  // ACO-1b 5MB 초과 파일
  const beforeA = await page.inputValue('#inA');
  await page.setInputFiles('#fileA', { name: 'huge.txt', mimeType: 'text/plain', buffer: Buffer.alloc(5 * 1024 * 1024 + 1, 97) });
  await page.waitForTimeout(200);
  check('file too large', (await page.inputValue('#inA')) === beforeA && (await page.textContent('#warn')).includes('5MB'), await page.textContent('#warn'));

  // ACO-3c 차이 없음 → 이동 버튼 비활성
  await page.fill('#inA', 'same\n'); await page.fill('#inB', 'same\n');
  await page.click('#btnCompare');
  check('nav disabled', (await page.isDisabled('#btnPrev')) && (await page.isDisabled('#btnNext')));
  fs.rmSync(tmp, { recursive: true, force: true });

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
