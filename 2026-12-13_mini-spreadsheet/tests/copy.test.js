'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { M, code } = require('./helpers');

test('상대/절대 참조 이동 (A15)', () => {
  // B5 → C7 : dCol=+1, dRow=+2
  assert.equal(M.shiftFormula('=B2*$E$1+C$1+$D3+SUM(A1:B2)', 1, 2), '=C4*$E$1+D$1+$D5+SUM(B3:C4)');
  assert.equal(M.shiftFormula('=CONCAT("A1",A1)', 1, 1), '=CONCAT("A1",B2)');
  assert.equal(M.shiftFormula('=sum(a1:a2)', 0, 1), '=sum(A2:A3)');
  assert.equal(M.shiftFormula('123', 5, 5), '123');
  assert.equal(M.shiftFormula('텍스트 A1', 5, 5), '텍스트 A1');
  assert.equal(M.shiftFormula('=B2*$E$1', 0, 1), '=B3*$E$1');
});

test('시트 밖으로 밀리면 #REF! (A16)', () => {
  const shifted = M.shiftFormula('=A1', -1, -1);
  assert.equal(shifted, '=#REF!');
  const s = new M.Sheet();
  s.setCell('A1', shifted);
  assert.equal(code(s.getValue('A1')), '#REF!');
  assert.equal(M.shiftFormula('=SUM(A1:B2)+1', 0, -1), '=SUM(#REF!:B1)+1');
  s.setCell('A2', '=SUM(#REF!:B1)+1');
  assert.equal(code(s.getValue('A2')), '#REF!');
  assert.equal(M.shiftFormula('=Z50', 1, 0), '=#REF!');
  assert.equal(M.shiftFormula('=$A$1', -5, -5), '=$A$1');
});
