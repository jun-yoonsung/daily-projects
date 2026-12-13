'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { M, ev, code } = require('./helpers');

test('우선순위 (A2)', () => {
  assert.equal(ev('=1+2*3^2'), 19);
  assert.equal(ev('=-2^2'), 4);
  assert.equal(ev('=(1+2)*3'), 9);
  assert.equal(ev('=2^3^2'), 64);
  assert.equal(ev('=50%'), 0.5);
  assert.equal(ev('=1+2&"x"'), '3x');
  assert.equal(ev('=1<2=TRUE'), true);
  assert.equal(ev('=10-4-3'), 3);
  assert.equal(ev('=12/3/2'), 2);
  assert.equal(ev('=2*-3'), -6);
  assert.equal(ev('= 1 + 2 '), 3);
  assert.equal(ev('=1.5e2+.5'), 150.5);
});

test('리터럴 (A3)', () => {
  assert.equal(ev('="say ""hi"""'), 'say "hi"');
  assert.equal(ev('=TRUE'), true);
  assert.equal(ev('=false'), false);
  assert.equal(ev('=sum(1,2)'), 3);
  assert.equal(ev('=""'), '');
});

test('문법 오류는 #ERROR! + 한국어 메시지·위치 (A4)', () => {
  const cases = { '=1+': 4, '=(1': 4, '=SUM(1,': 8, '=1 2': 4, '="abc': 2, '=A1:': 5, '=1+*2': 4, '=SUM(1 2)': 8, '=1?': 3 };
  for (const [f, pos] of Object.entries(cases)) {
    const v = ev(f);
    assert.equal(code(v), '#ERROR!', f);
    assert.match(v.message, /^수식 오류: \d+번째 글자 근처 — /, f);
    assert.match(v.message, new RegExp(`${pos}번째`), `${f}: ${v.message}`);
    assert.match(v.message, /[가-힣]/);
  }
  assert.throws(() => M.parseFormula('1+'), M.FormulaSyntaxError);
  // '=' 하나만 있으면 문자열
  assert.equal(ev('='), '=');
});
