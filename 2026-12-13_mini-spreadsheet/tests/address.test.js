'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { M } = require('./helpers');

test('A1 주소 파싱과 범위 정규화', () => {
  assert.deepEqual(M.parseAddr('A1'), { col: 0, row: 0, absCol: false, absRow: false });
  assert.deepEqual(M.parseAddr('z50'), { col: 25, row: 49, absCol: false, absRow: false });
  assert.deepEqual(M.parseAddr('$B$3'), { col: 1, row: 2, absCol: true, absRow: true });
  assert.deepEqual(M.parseAddr('C$4'), { col: 2, row: 3, absCol: false, absRow: true });
  for (const bad of ['AA1', 'A0', 'A51', 'A', '1', 'A01', '', 'A1B']) assert.equal(M.parseAddr(bad), null, bad);
  assert.deepEqual(M.expandRange('B3:A1'), ['A1', 'B1', 'A2', 'B2', 'A3', 'B3']);
  assert.deepEqual(M.expandRange('A1:B3'), M.expandRange('B3:A1'));
  assert.equal(M.expandRange('A1:A51'), null);
});
