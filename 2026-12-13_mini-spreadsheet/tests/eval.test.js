'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { M, ev, code } = require('./helpers');

test('형 변환 (A5)', () => {
  const setup = { B1: '="5"', C1: 'abc' };
  assert.equal(ev('=A1+1', setup), 1);
  assert.equal(ev('=A1&"x"', setup), 'x');
  assert.equal(ev('=B1*2', setup), 10);
  assert.equal(code(ev('=C1+1', setup)), '#VALUE!');
  assert.equal(ev('=TRUE+1'), 2);
  assert.equal(ev('=1&TRUE'), '1TRUE');
  assert.equal(ev('=A1=0'), true); // 빈 셀은 0 과 같다
  assert.equal(ev('=A1=""'), true);
  assert.equal(ev('="a"="A"'), true); // 문자열 비교는 대소문자 무시
  assert.equal(ev('=1<"a"'), true); // 숫자 < 문자열
  assert.equal(ev('=0.1+0.2=0.3'), false); // 내부 값은 그대로
  assert.equal(M.displayText(ev('=0.1+0.2')), '0.3'); // 표시는 15자리
});

test('오류 전파 (A6)', () => {
  assert.equal(code(ev('=1/0')), '#DIV/0!');
  assert.equal(code(ev('=FOO(1)')), '#NAME?');
  assert.equal(code(ev('=foo')), '#NAME?');
  assert.equal(code(ev('=SQRT(-1)')), '#VALUE!');
  const s = { A1: '=1/0' };
  assert.equal(code(ev('=A1+1', s)), '#DIV/0!');
  assert.equal(code(ev('=SUM(A1,2)', s)), '#DIV/0!');
  assert.equal(code(ev('=SUM(A1:A3)', s)), '#DIV/0!');
  assert.equal(ev('=IFERROR(A1,"대체")', s), '대체');
  assert.equal(ev('=IFERROR(5,1/0)'), 5);
  assert.equal(code(ev('=A1:B2')), '#VALUE!');
  // 왼쪽 피연산자 오류가 먼저
  assert.equal(code(ev('=FOO()+1/0')), '#NAME?');
});

test('집계 함수 (A7)', () => {
  const s = { A1: '10', A2: 'abc', A3: '', A4: 'TRUE', A5: '5', A6: '=1>0' };
  assert.equal(ev('=SUM(A1:A6)', s), 15);
  assert.equal(ev('=AVERAGE(A1:A6)', s), 7.5);
  assert.equal(ev('=MIN(A1:A6)', s), 5);
  assert.equal(ev('=MAX(A1:A6)', s), 10);
  assert.equal(ev('=COUNT(A1:A6)', s), 2);
  assert.equal(ev('=COUNTA(A1:A6)', s), 5);
  assert.equal(ev('=SUM(A1:A6,1,"2",TRUE)', s), 19); // 직접 인자는 변환
  assert.equal(code(ev('=SUM("x")')), '#VALUE!');
  assert.equal(code(ev('=AVERAGE(B1:B3)')), '#DIV/0!');
  assert.equal(ev('=MAX(B1:B3)'), 0);
  assert.equal(ev('=SUM(A2)', s), 0); // 단일 참조도 범위처럼 문자열 무시
  assert.equal(ev('=COUNT(1,"2","x",A1:A6)', s), 4);
  assert.equal(ev('=COUNTA(B1:B9,"")'), 1);
  assert.equal(ev('=SUM(A5:A1)', s), 15); // 뒤집힌 범위
});

test('기타 함수와 인자 개수 (A8)', () => {
  assert.equal(ev('=IF(TRUE,1,1/0)'), 1);
  assert.equal(ev('=IF(0,1/0,2)'), 2);
  assert.equal(ev('=IF(1>2,"a")'), false);
  assert.equal(ev('=AND(TRUE,1,2>1)'), true);
  assert.equal(ev('=OR(FALSE,0)'), false);
  assert.equal(ev('=NOT(0)'), true);
  assert.equal(ev('=ROUND(2.5)'), 3);
  assert.equal(ev('=ROUND(-2.5)'), -3);
  assert.equal(ev('=ROUND(1234.5,-2)'), 1200);
  assert.equal(ev('=ROUND(1.005,2)'), 1.01);
  assert.equal(ev('=ABS(-3)'), 3);
  assert.equal(ev('=POWER(2,10)'), 1024);
  assert.equal(ev('=MOD(-7,2)'), 1);
  assert.equal(ev('=MOD(7,-2)'), -1);
  assert.equal(code(ev('=MOD(1,0)')), '#DIV/0!');
  assert.equal(ev('=CONCAT("a",1,TRUE,A1:A2)', { A1: 'x', A2: '2' }), 'a1TRUEx2');
  assert.equal(ev('=LEN("한글abc")'), 5);
  assert.equal(ev('=UPPER("abc")'), 'ABC');
  assert.equal(ev('=LOWER("ABC")'), 'abc');
  assert.equal(code(ev('=0^-1')), '#DIV/0!');
  for (const f of ['=IF(1)', '=NOT(1,2)', '=ROUND()', '=ABS(1,2)', '=IFERROR(1)', '=SUM()']) {
    const v = ev(f);
    assert.equal(code(v), '#VALUE!', f);
    assert.match(v.message, /인자 개수/);
  }
  assert.equal(Object.keys(M.FUNCS).length, 20);
});
