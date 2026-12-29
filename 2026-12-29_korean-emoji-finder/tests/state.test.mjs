import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHash, toHash, pushRecent, toggleIn, DEFAULT_STATE } from '../src/state.js';

const opts = { groupIds: [0, 1, 3, 4], versions: [1, 5, 11, 13], hexSet: new Set(['1F408']) };

test('공유 주소 왕복', () => {
  const s = { q: '고양이', g: 3, v: 11, tone: 3, e: '1F408' };
  assert.deepEqual(parseHash(toHash(s), opts), s);
  assert.equal(toHash(DEFAULT_STATE), '');
});

test('잘못된 값은 기본값', () => {
  const s = parseHash('#g=99&v=7&tone=9&e=ZZZ&q=', opts);
  assert.deepEqual(s, DEFAULT_STATE);
  assert.deepEqual(parseHash('', opts), DEFAULT_STATE);
  assert.deepEqual(parseHash('#%E0%A4%A', opts).q, '');
});

test('최근 목록과 즐겨찾기 토글', () => {
  assert.deepEqual(pushRecent(['a', 'b', 'c'], 'b'), ['b', 'a', 'c']);
  assert.equal(pushRecent(Array.from({ length: 30 }, (_, i) => String(i)), 'x').length, 24);
  assert.deepEqual(toggleIn(['a'], 'b'), ['a', 'b']);
  assert.deepEqual(toggleIn(['a', 'b'], 'a'), ['b']);
});
