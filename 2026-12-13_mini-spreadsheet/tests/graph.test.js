'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { M } = require('./helpers');

test('증분 재계산은 의존 셀만 위상 순서로 (A9)', () => {
  const s = new M.Sheet();
  s.setCell('A1', '1');
  s.setCell('B1', '=A1*2');
  s.setCell('C1', '=B1+1');
  s.setCell('D1', '=5');
  s.setCell('E1', '=SUM(A1:A3)');
  const r = s.setCell('A1', '10');
  assert.deepEqual(new Set(r.recalculated), new Set(['B1', 'C1', 'E1']));
  assert.equal(r.recalculated.length, 3);
  assert.ok(r.recalculated.indexOf('B1') < r.recalculated.indexOf('C1'));
  assert.equal(s.getValue('C1'), 21);
  assert.equal(s.getValue('E1'), 10);
  // 빈 셀이던 A2 를 채우면 범위로 참조하는 E1 만
  assert.deepEqual(s.setCell('A2', '5').recalculated, ['E1']);
  assert.equal(s.getValue('E1'), 15);
  // 셀 지우기도 의존 셀 재계산
  assert.deepEqual(s.setCell('A2', '').recalculated, ['E1']);
  assert.equal(s.getValue('E1'), 10);
  assert.deepEqual(s.precedentsOf('E1').sort(), ['A1', 'A2', 'A3']);
  assert.deepEqual(s.dependentsOf('A1').sort(), ['B1', 'E1']);
});

test('수식 변경 시 낡은 간선 제거 (A10)', () => {
  const s = new M.Sheet();
  s.setCell('A1', '1'); s.setCell('B1', '2');
  s.setCell('C1', '=A1');
  s.setCell('C1', '=B1');
  assert.deepEqual(s.setCell('A1', '100').recalculated, []);
  assert.equal(s.getValue('C1'), 2);
  assert.deepEqual(s.setCell('B1', '7').recalculated, ['C1']);
  assert.equal(s.getValue('C1'), 7);
  s.setCell('C1', '42'); // 수식 → 값
  assert.deepEqual(s.setCell('B1', '8').recalculated, []);
});

test('1,000단 체인 (A11)', () => {
  const s = new M.Sheet();
  const keys = [];
  for (let i = 0; i < 1000; i++) keys.push(M.keyOf(i % 26, Math.floor(i / 26)));
  // 역순으로 넣어 삽입 순서와 계산 순서가 다르게
  for (let i = 999; i >= 1; i--) s.setCell(keys[i], `=${keys[i - 1]}+1`);
  s.setCell(keys[0], '1');
  assert.equal(s.getValue(keys[999]), 1000);
  const r = s.setCell(keys[0], '1001');
  assert.equal(r.recalculated.length, 999);
  assert.equal(s.getValue(keys[999]), 2000);
});

function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

test('무작위 시트 200개: 증분 재계산 == 전체 재계산 (A12)', () => {
  const R = rng(20261213);
  const pick = (a) => a[Math.floor(R() * a.length)];
  for (let t = 0; t < 200; t++) {
    const n = 5 + Math.floor(R() * 30);
    const keys = [];
    for (let i = 0; i < n; i++) keys.push(M.keyOf(Math.floor(R() * 6), Math.floor(R() * 8)));
    const uniq = [...new Set(keys)];
    const s = new M.Sheet();
    const raws = {};
    const gen = (i) => {
      if (i === 0 || R() < 0.35) return String(Math.floor(R() * 20) - 5);
      const prev = uniq.slice(0, i);
      const a = pick(prev), b = pick(prev);
      const ops = [`=${a}+${b}`, `=${a}*2-${b}`, `=SUM(${a},${b},1)`, `=IF(${a}>${b},${a},${b}/2)`, `=MAX(${a},${b})&""`, `=ROUND(${a}/3,1)`, `=IFERROR(${a}/${b},0)`];
      return pick(ops);
    };
    uniq.forEach((k, i) => { raws[k] = gen(i); s.setCell(k, raws[k]); });
    for (let step = 0; step < 5; step++) {
      const i = Math.floor(R() * uniq.length);
      raws[uniq[i]] = R() < 0.5 ? String(Math.floor(R() * 50)) : gen(i);
      s.setCell(uniq[i], raws[uniq[i]]);
    }
    const fresh = M.Sheet.fromJSON({ format: 'minisheet', version: 1, cells: raws });
    for (const k of uniq) assert.equal(M.displayText(s.getValue(k)), M.displayText(fresh.getValue(k)), `시트 ${t} 셀 ${k}`);
  }
});
