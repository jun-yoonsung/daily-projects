'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { M, code } = require('./helpers');

test('순환 감지 (A13)', () => {
  let s = new M.Sheet();
  s.setCell('A1', '=A1');
  assert.equal(code(s.getValue('A1')), '#CYCLE!');

  s = new M.Sheet();
  s.setCell('A1', '=B1'); s.setCell('B1', '=A1');
  assert.equal(code(s.getValue('A1')), '#CYCLE!');
  assert.equal(code(s.getValue('B1')), '#CYCLE!');
  assert.match(s.getValue('A1').message, /순환 참조/);

  s = new M.Sheet();
  s.setCell('A2', '3');
  s.setCell('A1', '=SUM(A1:A3)');
  assert.equal(code(s.getValue('A1')), '#CYCLE!');

  s = new M.Sheet();
  s.setCell('D1', '=C1*10'); // 바깥 의존 셀
  s.setCell('A1', '=B1+1'); s.setCell('B1', '=C1+1'); s.setCell('C1', '=A1+1');
  for (const k of ['A1', 'B1', 'C1', 'D1']) assert.equal(code(s.getValue(k)), '#CYCLE!', k);
  // 무관한 셀 편집은 순환에 영향 없음
  s.setCell('E1', '1');
  assert.equal(code(s.getValue('A1')), '#CYCLE!');
});

test('순환 복구 (A14)', () => {
  const s = new M.Sheet();
  s.setCell('D1', '=C1*10');
  s.setCell('A1', '=B1+1'); s.setCell('B1', '=C1+1'); s.setCell('C1', '=A1+1');
  s.setCell('C1', '5');
  assert.equal(s.getValue('C1'), 5);
  assert.equal(s.getValue('B1'), 6);
  assert.equal(s.getValue('A1'), 7);
  assert.equal(s.getValue('D1'), 50);
  // 전체 재계산과 같음
  const f = M.Sheet.fromJSON(s.toJSON());
  for (const k of ['A1', 'B1', 'C1', 'D1']) assert.equal(f.getValue(k), s.getValue(k));
  // 다시 순환 → 셀 삭제로 복구
  s.setCell('C1', '=A1');
  assert.equal(code(s.getValue('D1')), '#CYCLE!');
  s.setCell('C1', '');
  assert.equal(s.getValue('B1'), 1);
  assert.equal(s.getValue('A1'), 2);
  assert.equal(s.getValue('D1'), 0);
});
