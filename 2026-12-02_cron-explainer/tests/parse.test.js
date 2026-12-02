import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, CronError } from '../src/parse.js';

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

function throwsCron(expr, check) {
  assert.throws(() => parse(expr), (err) => {
    assert.ok(err instanceof CronError, `CronError 여야 함: ${err}`);
    check(err);
    return true;
  });
}

test('parse: 단계와 범위', () => {
  const p = parse('*/15 9-18 * * 1-5');
  assert.deepEqual(p.fields.minute.values, [0, 15, 30, 45]);
  assert.deepEqual(p.fields.hour.values, range(9, 18));
  assert.deepEqual(p.fields.dow.values, range(1, 5));
  assert.equal(p.fields.dom.star, true);
  assert.equal(p.fields.month.star, true);
  assert.equal(p.fields.dow.star, false);
});

test('parse: 목록과 범위 혼합', () => {
  const p = parse('0,30 8,12-14 * * *');
  assert.deepEqual(p.fields.minute.values, [0, 30]);
  assert.deepEqual(p.fields.hour.values, [8, 12, 13, 14]);
});

test('parse: 영문 이름', () => {
  const p = parse('0 0 * jan,Mar MON-fri');
  assert.deepEqual(p.fields.month.values, [1, 3]);
  assert.deepEqual(p.fields.dow.values, range(1, 5));
});

test('parse: 요일 7은 일요일', () => {
  assert.deepEqual(parse('0 0 * * 7').fields.dow.values, [0]);
  assert.deepEqual(parse('0 0 * * 5-7').fields.dow.values, [0, 5, 6]);
  assert.deepEqual(parse('0 0 * * *').fields.dow.values, range(0, 6));
});

test('parse: 시작값/단계', () => {
  assert.deepEqual(parse('5/20 * * * *').fields.minute.values, [5, 25, 45]);
  assert.deepEqual(parse('10-40/10 * * * *').fields.minute.values, [10, 20, 30, 40]);
});

test('parse: 공백 여러 개와 앞뒤 공백 허용', () => {
  assert.equal(parse('  0   9 * *  1 ').normalized, '0 9 * * 1');
});

test('validate: 필드 개수', () => {
  throwsCron('* * * *', (e) => assert.match(e.message, /필드는 5개여야 합니다\(현재 4개\)/));
  throwsCron('* * * * * *', (e) => assert.match(e.message, /현재 6개/));
  throwsCron('   ', (e) => assert.match(e.message, /비어 있습니다/));
});

test('validate: 범위 초과', () => {
  throwsCron('60 * * * *', (e) => {
    assert.equal(e.field, 'minute');
    assert.equal(e.token, '60');
    assert.match(e.message, /분/);
    assert.match(e.message, /0–59/);
  });
});

test('validate: 필드별 경계', () => {
  throwsCron('* * 0 * *', (e) => { assert.equal(e.field, 'dom'); assert.match(e.message, /1–31/); });
  throwsCron('* 24 * * *', (e) => { assert.equal(e.field, 'hour'); assert.match(e.message, /0–23/); });
  throwsCron('* * * 13 *', (e) => { assert.equal(e.field, 'month'); assert.match(e.message, /1–12/); });
  throwsCron('* * * * 8', (e) => { assert.equal(e.field, 'dow'); assert.match(e.message, /0–7/); });
});

test('validate: 역순 범위', () => {
  throwsCron('30-10 * * * *', (e) => {
    assert.equal(e.field, 'minute');
    assert.match(e.message, /시작값이 끝값보다 큽니다/);
  });
});

test('validate: 단계·이름·빈 항목', () => {
  throwsCron('*/0 * * * *', (e) => assert.match(e.message, /단계.*1 이상의 정수/));
  throwsCron('*/x * * * *', (e) => assert.match(e.message, /단계/));
  throwsCron('0 0 * FOO *', (e) => { assert.equal(e.field, 'month'); assert.match(e.message, /알 수 없는 값/); });
  throwsCron('1,,2 * * * *', (e) => assert.match(e.message, /빈 항목/));
  throwsCron('a * * * *', (e) => assert.match(e.message, /숫자가 아닙니다/));
  throwsCron('1-2-3 * * * *', (e) => assert.match(e.message, /범위/));
});

test('macro: 7종', () => {
  const expect = {
    '@yearly': '0 0 1 1 *',
    '@annually': '0 0 1 1 *',
    '@monthly': '0 0 1 * *',
    '@weekly': '0 0 * * 0',
    '@daily': '0 0 * * *',
    '@midnight': '0 0 * * *',
    '@hourly': '0 * * * *',
  };
  for (const [m, e] of Object.entries(expect)) {
    const a = parse(m);
    const b = parse(e);
    assert.equal(a.normalized, e, m);
    assert.deepEqual(a.fields, b.fields, m);
  }
  assert.equal(parse('@DAILY').normalized, '0 0 * * *');
});

test('macro: 미지원', () => {
  throwsCron('@reboot', (e) => assert.match(e.message, /지원하지 않는 매크로/));
  throwsCron('@foo', (e) => assert.match(e.message, /지원하지 않는 매크로/));
});
