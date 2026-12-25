import test from 'node:test';
import assert from 'node:assert/strict';
import { yearStep } from '../src/charts.js';

test('yearStep: 좁은 화면일수록 눈금 간격이 넓어지고 눈금 사이 46px 이상', () => {
  for (const [span, w] of [[60, 702], [60, 262], [150, 262], [154, 702], [5, 262], [0.5, 300]]) {
    const s = yearStep(span, w);
    assert.ok(span <= 0 || (s / span) * w >= 46 || s === 100, `${span}년 ${w}px → ${s}`);
  }
  assert.ok(yearStep(60, 262) > yearStep(60, 702));
  assert.equal(yearStep(60, 702), 5);
  assert.equal(yearStep(60, 262), 20);
});
