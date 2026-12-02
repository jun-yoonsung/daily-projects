import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/parse.js';
import { describe as ko, explainFields } from '../src/describe.js';

const d = (expr) => ko(parse(expr));

test('describe: 매분 (A4-1)', () => {
  assert.equal(d('* * * * *'), '매분');
});

test('describe: 평일 범위 단계 (A4-2)', () => {
  assert.match(d('*/15 9-18 * * 1-5'), /평일\(월~금\) 9시부터 18시까지 15분마다/);
});

test('describe: 오전/오후 시각 (A4-3)', () => {
  assert.equal(d('0 9 * * *'), '매일 오전 9시 00분');
  assert.equal(d('30 14 * * *'), '매일 오후 2시 30분');
  assert.equal(d('0 12 * * *'), '매일 정오(12시 00분)');
});

test('describe: 매월 1일 자정과 주말 (A4-4)', () => {
  assert.match(d('0 0 1 * *'), /매월 1일 자정\(0시 00분\)/);
  assert.match(d('0 0 * * 0,6'), /주말\(토·일\)/);
  assert.match(d('0 0 * * 6,7'), /주말\(토·일\)/);
});

test('describe: 일·요일 OR (A4-5)', () => {
  assert.match(d('0 9 1 * 1'), /매월 1일 또는 월요일/);
});

test('describe: 월 목록 (A4-6)', () => {
  assert.match(d('0 0 1 1,7 *'), /1월, 7월/);
});

test('describe: 기타 패턴', () => {
  assert.equal(d('*/15 * * * *'), '15분마다');
  assert.equal(d('0 * * * *'), '매시 0분');
  assert.equal(d('0 3 * * SUN'), '매주 일요일 오전 3시 00분');
  assert.equal(d('@daily'), '매일 자정(0시 00분)');
  assert.equal(d('0 */2 * * *'), '매일 0시부터 2시간마다 0분');
  assert.match(d('0 9 * * 1,3,5'), /월·수·금요일/);
  assert.match(d('0 9 * 3-5 *'), /3월~5월/);
});

test('describe: 필드별 해석 표', () => {
  const rows = explainFields(parse('*/15 9-18 * * 1-5'));
  assert.deepEqual(rows.map((r) => r.meaning), ['0분, 15분, 30분, 45분', '9시~18시', '매일', '매월', '월~금']);
  assert.deepEqual(rows.map((r) => r.raw), ['*/15', '9-18', '*', '*', '1-5']);
});
