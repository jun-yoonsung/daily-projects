'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../fourier.js');

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

test('재표본화 균일 간격 (A1)', () => {
  const sq = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  const out = F.resample(sq, 8);
  assert.equal(out.length, 8);
  for (let i = 0; i < 8; i++) assert.ok(Math.abs(dist(out[i], out[(i + 1) % 8]) - 50) < 1e-9, `구간 ${i}`);
  // 곡선 위 임의 다각형에서도 호 길이 간격이 일정
  const tri = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 0, y: 40 }]; // 둘레 120
  const t = F.resample(tri, 12);
  assert.deepEqual(t[0], { x: 0, y: 0 });
  assert.ok(Math.abs(t[3].x - 30) < 1e-9 && Math.abs(t[3].y) < 1e-9); // s=30 은 꼭짓점
});

test('재표본화 예외 (A2)', () => {
  const dup = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 0 }];
  const out = F.resample(dup, 6);
  assert.equal(out.length, 6);
  assert.ok(out.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
  for (const bad of [[], [{ x: 1, y: 1 }], [{ x: 2, y: 2 }, { x: 2, y: 2 }, { x: 2, y: 2 }]]) {
    assert.throws(() => F.resample(bad, 8), e => e.name === 'FourierError' && /점이 2개 이상/.test(e.message));
  }
  assert.throws(() => F.resample([{ x: 0, y: 0 }, { x: NaN, y: 1 }], 8), /좌표가 올바르지/);
  assert.throws(() => F.resample([{ x: 0, y: 0 }, { x: 1, y: 1 }], 1), /표본 수/);
});

test('원 한 개 (A3)', () => {
  const N = 64, r = 7, cx = 3, cy = -2;
  const ccw = [], cw = [];
  for (let n = 0; n < N; n++) {
    const a = (2 * Math.PI * n) / N;
    ccw.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    cw.push({ x: cx + r * Math.cos(a), y: cy - r * Math.sin(a) });
  }
  for (const [pts, kWant] of [[ccw, 1], [cw, -1]]) {
    const c = F.dft(pts);
    for (const co of c) {
      if (co.k === 0) { assert.ok(Math.abs(co.re - cx) < 1e-9 && Math.abs(co.im - cy) < 1e-9); }
      else if (co.k === kWant) assert.ok(Math.abs(co.amp - r) < 1e-9);
      else assert.ok(co.amp < 1e-9, `k=${co.k} amp=${co.amp}`);
    }
  }
});

test('왕복: 전 성분 역변환 = 원래 표본, k 범위 (A4)', () => {
  const rand = rng(42);
  for (const N of [50, 33]) {
    const pts = Array.from({ length: N }, () => ({ x: rand() * 200 - 100, y: rand() * 200 - 100 }));
    const c = F.dft(pts);
    assert.equal(c.length, N);
    assert.equal(c[0].k, -Math.floor(N / 2));
    assert.equal(c[N - 1].k, Math.ceil(N / 2) - 1);
    for (let n = 0; n < N; n++) {
      let x = 0, y = 0;
      for (const co of c) {
        const a = (2 * Math.PI * co.k * n) / N;
        x += co.re * Math.cos(a) - co.im * Math.sin(a);
        y += co.re * Math.sin(a) + co.im * Math.cos(a);
      }
      assert.ok(Math.hypot(x - pts[n].x, y - pts[n].y) < 1e-9, `N=${N} n=${n}`);
    }
    // analyze 경로(재표본화 n=N 이후)에서도 전 성분 복원 = 표본
    const an = F.analyze(pts, 40);
    const rec = F.reconstruct(an, an.maxK);
    for (let i = 0; i < 40; i++) assert.ok(dist(rec[i], an.samples[i]) < 1e-9);
  }
});

test('정렬 (A5)', () => {
  const coeffs = [
    { k: 3, amp: 1 }, { k: -1, amp: 5 }, { k: 2, amp: 1 }, { k: -2, amp: 1 }, { k: 1, amp: 5 }, { k: 4, amp: 0.5 }
  ];
  const s = F.sortByAmplitude(coeffs).map(c => c.k);
  assert.deepEqual(s, [1, -1, 2, -2, 3, 4]);
  // 원본은 바뀌지 않음
  assert.equal(coeffs[0].k, 3);
  // 실제 분석 결과도 진폭 내림차순
  const an = F.analyze(F.presetPoints('star'), 128);
  for (let i = 1; i < an.comps.length; i++) assert.ok(an.comps[i - 1].amp >= an.comps[i].amp - 1e-12);
  assert.ok(an.comps.every(c => c.k !== 0));
  assert.equal(an.maxK, 127);
});

test('오차 단조·파스발 (A6)', () => {
  const an = F.analyze(F.presetPoints('heart'), 256);
  let prev = Infinity;
  for (let K = 1; K <= an.maxK; K++) {
    const e = F.errorPercent(an, K);
    assert.ok(e <= prev + 1e-12, `K=${K}`);
    prev = e;
  }
  assert.ok(F.errorPercent(an, an.maxK) < 1e-9);
  // 파스발: 직접 복원해서 잰 RMS 오차 = sqrt(제외 성분 진폭² 합)
  for (const K of [1, 3, 10, 40, 120]) {
    const rec = F.reconstruct(an, K);
    let s = 0;
    for (let i = 0; i < an.n; i++) s += dist(rec[i], an.samples[i]) ** 2;
    const direct = Math.sqrt(s / an.n);
    assert.ok(Math.abs(direct - F.rmsError(an, K)) < 1e-6, `K=${K} direct=${direct} parseval=${F.rmsError(an, K)}`);
  }
  // K 가 범위를 넘으면 잘라 쓴다
  assert.equal(F.errorPercent(an, 10000), F.errorPercent(an, an.maxK));
  assert.equal(F.errorPercent(an, -3), 100);
});

test('에피사이클 연결 (A7)', () => {
  const an = F.analyze(F.presetPoints('fish'), 200);
  for (const [K, t] of [[1, 0], [7, 0.13], [60, 0.77], [199, 0.5]]) {
    const { circles, end } = F.epicycles(an, K, t);
    assert.equal(circles.length, K);
    assert.ok(Math.abs(circles[0].cx - an.c0.x) < 1e-12 && Math.abs(circles[0].cy - an.c0.y) < 1e-12);
    for (let i = 1; i < K; i++) {
      assert.ok(Math.abs(circles[i].cx - circles[i - 1].ex) < 1e-12 && Math.abs(circles[i].cy - circles[i - 1].ey) < 1e-12);
    }
    for (const c of circles) assert.ok(Math.abs(Math.hypot(c.ex - c.cx, c.ey - c.cy) - c.r) < 1e-9);
    const p = F.reconstructPoint(an, K, t);
    assert.ok(dist(p, end) < 1e-9);
  }
});

test('프리셋 (A8)', () => {
  assert.ok(F.PRESETS.length >= 5);
  const ids = new Set();
  for (const p of F.PRESETS) {
    assert.ok(!ids.has(p.id)); ids.add(p.id);
    assert.ok(typeof p.name === 'string' && p.name.length > 0);
    const pts = F.presetPoints(p.id);
    const r = F.resample(pts, 256);
    assert.equal(r.length, 256, p.id);
    assert.ok(r.every(q => Number.isFinite(q.x) && Number.isFinite(q.y) && Math.abs(q.x) <= 1.2 && Math.abs(q.y) <= 1.2), p.id);
    if (p.id !== 'star' && p.id !== 'square') assert.ok(pts.length >= 20, p.id);
  }
  assert.throws(() => F.presetPoints('nope'), /알 수 없는 프리셋/);
});

test('최소 K 와 JSON (A20·A21 모듈 부분)', () => {
  const an = F.analyze(F.presetPoints('heart'), 256);
  const K = F.minKForError(an, 1);
  assert.ok(F.errorPercent(an, K) <= 1);
  assert.ok(K === 0 || F.errorPercent(an, K - 1) > 1);
  const j = F.toJSON(an);
  assert.equal(j.format, 'fourier-epicycles');
  assert.equal(j.n, 256);
  assert.equal(j.coefficients.length, 256);
  assert.equal(j.coefficients[0].k, 0);
  assert.deepEqual(new Set(j.coefficients.map(c => c.k)).size, 256);
});
