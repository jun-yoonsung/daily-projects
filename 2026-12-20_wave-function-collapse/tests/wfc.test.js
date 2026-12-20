'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../wfc.js');
const S = require('../tilesets.js');

const isWFCError = (re) => (e) => e.name === 'WFCError' && re.test(e.message);

// 무작위 작은 타일셋 생성기 (테스트용)
function randomTileset(seed) {
  const rnd = W.mulberry32(seed);
  if (rnd() < 0.5) {
    const T = 2 + Math.floor(rnd() * 3);
    const tiles = [], neighbors = {};
    for (let i = 0; i < T; i++) { tiles.push({ id: 't' + i, weight: 0.5 + rnd() * 3 }); neighbors['t' + i] = []; }
    for (let i = 0; i < T; i++) for (let j = i; j < T; j++) if (rnd() < 0.5) neighbors['t' + i].push('t' + j);
    return { mode: 'neighbors', tiles, neighbors };
  }
  const T = 2 + Math.floor(rnd() * 3);
  const tiles = [];
  for (let i = 0; i < T; i++) {
    tiles.push({ id: 't' + i, weight: 0.5 + rnd() * 3, edges: [0, 1, 2, 3].map(() => 'ab'[Math.floor(rnd() * 2)]), rotations: [1, 2, 4][Math.floor(rnd() * 3)] });
  }
  return { mode: 'edges', tiles };
}

// 소켓 3종(a/b/c) 무작위 타일셋 — 국소 선택이 막다른 길로 이어지는 경우가 많아 되돌리기 관찰용
function hardTileset(seed) {
  const rnd = W.mulberry32(seed);
  const T = 4 + Math.floor(rnd() * 3);
  const tiles = [];
  for (let i = 0; i < T; i++) tiles.push({ id: 't' + i, weight: 0.5 + rnd() * 3, edges: [0, 1, 2, 3].map(() => 'abc'[Math.floor(rnd() * 3)]), rotations: [1, 2, 4][Math.floor(rnd() * 3)] });
  return { mode: 'edges', tiles };
}

// 짝수 패리티 타일셋: 네 소켓(0/1) 중 '1' 의 개수가 짝수인 타일 8종
function parityTileset() {
  const tiles = [];
  for (let b = 0; b < 16; b++) {
    const e = [0, 1, 2, 3].map((i) => String((b >> i) & 1));
    if (e.filter((x) => x === '1').length % 2 === 0) tiles.push({ id: 'p' + e.join(''), edges: e });
  }
  return { mode: 'edges', tiles };
}

// 전수 조사: 가능한 모든 배치(규칙·핀 만족)를 센다. 해 목록을 문자열 집합으로 반환
function bruteForce(rules, Wd, Hd, pins) {
  const T = rules.T, N = Wd * Hd, grid = new Array(N).fill(-1), sols = new Set();
  const pinAt = new Map((pins || []).map((p) => [p.y * Wd + p.x, rules.index[p.key]]));
  (function rec(c) {
    if (c === N) { sols.add(grid.join(',')); return; }
    const x = c % Wd, y = (c / Wd) | 0;
    for (let t = 0; t < T; t++) {
      if (pinAt.has(c) && pinAt.get(c) !== t) continue;
      if (x > 0 && !rules.allowMask[1][grid[c - 1] * T + t]) continue; // 왼쪽 칸의 오른쪽 이웃
      if (y > 0 && !rules.allowMask[2][grid[c - Wd] * T + t]) continue; // 위 칸의 아래 이웃
      grid[c] = t; rec(c + 1); grid[c] = -1;
    }
  })(0);
  return sols;
}

test('규칙 컴파일·대칭 (A1)', () => {
  for (const ts of S.list) {
    const r = W.compile(ts);
    const expected = ts.tiles.reduce((s, t) => s + (t.rotations || 1), 0);
    assert.equal(r.T, expected, ts.id + ' 변형 수');
    for (let d = 0; d < 4; d++) {
      for (let a = 0; a < r.T; a++) for (let b = 0; b < r.T; b++) {
        assert.equal(r.allowMask[d][a * r.T + b], r.allowMask[(d + 2) % 4][b * r.T + a], `${ts.id} d=${d} ${a}-${b}`);
      }
      // allow 목록 = mask 와 일치
      for (let a = 0; a < r.T; a++) assert.deepEqual(r.allow[d][a], [...Array(r.T).keys()].filter((b) => r.allowMask[d][a * r.T + b]));
    }
  }
  // 회전: 모퉁이(N,E) 를 90° 돌리면 (E,S)
  const r = W.compile(S.byId.pipes);
  assert.deepEqual(r.tiles[r.index['corner@90']].edges, ['0', '1', '1', '0']);
  assert.deepEqual(W.rotateEdges(['a', 'b', 'c', 'd'], 1), ['d', 'a', 'b', 'c']);
  // 지형: 산은 숲·산 옆에만
  const t = W.compile(S.byId.terrain);
  assert.deepEqual(t.allow[1][t.index.mountain].map((i) => t.tiles[i].key).sort(), ['forest', 'mountain']);
});

test('잘못된 타일셋 오류 (A2)', () => {
  assert.throws(() => W.compile({ mode: 'edges', tiles: [] }), isWFCError(/하나도 없습니다/));
  assert.throws(() => W.compile({ mode: 'edges', tiles: [{ id: 'a', edges: ['0', '0', '0', '0'] }, { id: 'a', edges: ['0', '0', '0', '0'] }] }), isWFCError(/중복/));
  assert.throws(() => W.compile({ mode: 'edges', tiles: [{ id: 'a', edges: ['0', '0', '0'] }] }), isWFCError(/소켓 4개/));
  assert.throws(() => W.compile({ mode: 'edges', tiles: [{ id: 'a', weight: 0, edges: ['0', '0', '0', '0'] }] }), isWFCError(/가중치/));
  assert.throws(() => W.compile({ mode: 'edges', tiles: [{ id: 'a', weight: -1, edges: ['0', '0', '0', '0'] }] }), isWFCError(/가중치/));
  assert.throws(() => W.compile({ mode: 'edges', tiles: [{ id: 'a', rotations: 3, edges: ['0', '0', '0', '0'] }] }), isWFCError(/rotations/));
  assert.throws(() => W.compile({ mode: 'neighbors', tiles: [{ id: 'a' }], neighbors: { a: ['zz'] } }), isWFCError(/없는 타일 id/));
  assert.throws(() => W.compile({ mode: 'neighbors', tiles: [{ id: 'a' }], neighbors: { b: ['a'] } }), isWFCError(/없는 타일 id/));
  assert.throws(() => W.compile({ mode: 'hex', tiles: [{ id: 'a' }] }), isWFCError(/mode/));
  assert.throws(() => W.createModel(W.compile(S.byId.terrain), { width: 0, height: 3 }), isWFCError(/격자 크기/));
});

test('시드 결정성 (A3)', () => {
  for (const ts of S.list) {
    const r = W.compile(ts);
    const run = (seed) => { const m = W.createModel(r, { width: 12, height: 10, seed }); m.run(); return { g: m.getGrid().join(','), s: JSON.stringify(m.stats) }; };
    assert.deepEqual(run(42), run(42), ts.id);
    assert.deepEqual(run('봄바람'), run('봄바람'), ts.id + ' 문자열 시드');
    const distinct = new Set([...Array(10).keys()].map((s) => run(s + 100).g));
    assert.ok(distinct.size >= 2, ts.id + ' 서로 다른 결과 ' + distinct.size);
  }
  assert.equal(W.normalizeSeed('2026'), 2026);
  assert.equal(W.normalizeSeed('abc'), W.normalizeSeed('abc'));
});

test('최소 엔트로피 관찰 (A4)', () => {
  for (const ts of S.list) {
    const r = W.compile(ts);
    const m = W.createModel(r, { width: 10, height: 10, seed: 7 });
    for (let k = 0; k < 40 && m.status === 'running'; k++) {
      // 단계 전 엔트로피 최소값 계산
      let best = Infinity;
      const before = [];
      for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) {
        const h = m.count(x, y) > 1 ? m.entropyAt(x, y) : Infinity;
        before.push(h);
        if (h < best) best = h;
      }
      const c0 = m.collapsedCount();
      m.step();
      if (m.lastEvent === 'collapse' || m.lastEvent === 'done') {
        assert.ok(Math.abs(before[m.lastCell] - best) < 1e-9, `${ts.id} 단계 ${k}: 선택 칸 엔트로피 ${before[m.lastCell]} ≠ 최소 ${best}`);
        assert.ok(m.collapsedCount() >= c0 + 1);
      }
    }
  }
});

test('가중치 비례 선택 (A5)', () => {
  const r = W.compile({ mode: 'neighbors', tiles: [{ id: 'a', weight: 3 }, { id: 'b', weight: 1 }], neighbors: { a: ['a', 'b'], b: ['b'] } });
  let a = 0;
  const n = 4000;
  for (let s = 0; s < n; s++) { const m = W.createModel(r, { width: 1, height: 1, seed: s }); m.run(); if (m.getGrid()[0] === r.index.a) a++; }
  const p = a / n;
  assert.ok(Math.abs(p - 0.75) <= 0.03, '비율 ' + p);
});

test('전파 후 아크 일관성 (A6)', () => {
  for (const ts of S.list.concat([randomTileset(5), randomTileset(11)])) {
    const r = W.compile(ts);
    const Wd = 9, Hd = 7;
    let m;
    try { m = W.createModel(r, { width: Wd, height: Hd, seed: 3 }); } catch (e) { continue; }
    for (let k = 0; k < 15 && m.status === 'running'; k++) {
      m.step();
      for (let y = 0; y < Hd; y++) for (let x = 0; x < Wd; x++) {
        for (const a of m.candidates(x, y)) {
          for (let d = 0; d < 4; d++) {
            const nx = x + W.DX[d], ny = y + W.DY[d];
            if (nx < 0 || ny < 0 || nx >= Wd || ny >= Hd) continue;
            const ok = m.candidates(nx, ny).some((b) => r.allowMask[d][a * r.T + b]);
            assert.ok(ok, `${ts.name || 'rand'} (${x},${y}) 후보 ${a} 가 방향 ${d} 지지 없음`);
          }
        }
      }
    }
  }
});

test('무작위 완성 검증 (A7)', () => {
  const rnd = W.mulberry32(2026);
  for (const ts of S.list) {
    const r = W.compile(ts);
    for (let s = 0; s < 60; s++) {
      const Wd = 4 + Math.floor(rnd() * 13), Hd = 4 + Math.floor(rnd() * 13);
      const m = W.createModel(r, { width: Wd, height: Hd, seed: s });
      assert.equal(m.run(), 'done', `${ts.id} seed ${s} ${Wd}×${Hd}: ${m.failReason}`);
      const v = W.verify(r, m.getGrid(), Wd, Hd);
      assert.ok(v.ok, JSON.stringify(v.violations.slice(0, 3)));
    }
  }
  // verify 자체가 위반을 잡는지(변이 시험)
  const r = W.compile(S.byId.terrain);
  const g = new Array(4).fill(r.index.deep);
  g[1] = r.index.mountain;
  const v = W.verify(r, g, 2, 2);
  assert.equal(v.ok, false);
  assert.equal(v.violations.length, 2);
  assert.equal(W.verify(r, [0, -1, 0, 0], 2, 2).ok, false);
});

test('전수 조사 대조 (A8)', () => {
  let solved = 0, failed = 0, rejected = 0;
  for (let s = 0; s < 400; s++) {
    const ts = randomTileset(s);
    const r = W.compile(ts);
    const rnd = W.mulberry32(s * 7 + 1);
    const Wd = 2 + Math.floor(rnd() * 2), Hd = 2 + Math.floor(rnd() * 2);
    const pins = [];
    const np = Math.floor(rnd() * 3);
    for (let i = 0; i < np; i++) pins.push({ x: Math.floor(rnd() * Wd), y: Math.floor(rnd() * Hd), key: r.tiles[Math.floor(rnd() * r.T)].key });
    // 같은 칸에 다른 핀이 겹치면 마지막 것만 남기지 않고 그대로 둔다(겹치면 해 0 이어야 함)
    const sols = bruteForce(r, Wd, Hd, pins);
    const samePinConflict = pins.some((p, i) => pins.some((q, j) => j !== i && p.x === q.x && p.y === q.y && p.key !== q.key));
    const expectNone = sols.size === 0 || samePinConflict;
    let m;
    try { m = W.createModel(r, { width: Wd, height: Hd, seed: s, pins }); } catch (e) {
      assert.equal(e.name, 'WFCError');
      assert.ok(expectNone, `seed ${s}: 해가 ${sols.size}개 있는데 거부됨: ${e.message}`);
      rejected++;
      continue;
    }
    const st = m.run();
    if (expectNone) {
      assert.equal(st, 'failed', `seed ${s}: 해가 없는데 ${st}`);
      assert.match(m.failReason, /가능한 배치가 없습니다/);
      failed++;
    } else {
      assert.equal(st, 'done', `seed ${s}: 해가 ${sols.size}개인데 ${st} ${m.failReason}`);
      assert.ok(sols.has(m.getGrid().join(',')), `seed ${s}: 엔진 결과가 해 집합에 없음`);
      for (const p of pins) assert.equal(m.getGrid()[p.y * Wd + p.x], r.index[p.key]);
      solved++;
    }
  }
  assert.ok(solved > 50 && rejected > 5, `solved=${solved} rejected=${rejected} failed=${failed}`);

  // 전파(아크 일관성)만으로는 못 찾는 "해 없음": 4×4 패리티 타일셋, 테두리 12칸 고정, 가운데 2×2 가 빈 칸.
  // 가운데 영역 경계 소켓의 '1' 합이 홀수이면 해가 없다(각 타일이 짝수이므로). 엔진은 완전 탐색 후 failed 를 보고해야 한다.
  const r = W.compile(parityTileset());
  const border = [];
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (x === 0 || y === 0 || x === 3 || y === 3) border.push({ x, y, key: 'p0000' });
  const odd = border.map((p) => (p.x === 0 && p.y === 1 ? { x: 0, y: 1, key: 'p0101' } : p)); // 오른쪽(E)·왼쪽(W)=1 → 가운데로 1 하나
  const even = odd.map((p) => (p.x === 0 && p.y === 2 ? { x: 0, y: 2, key: 'p0101' } : p)); // 1 두 개 → 해 있음
  assert.equal(bruteForce(r, 4, 4, odd).size, 0);
  const mOdd = W.createModel(r, { width: 4, height: 4, seed: 1, pins: odd }); // 고정 자체는 거부되지 않는다
  assert.ok(mOdd.candidates(1, 1).length > 1, '전파만으로는 모순이 드러나지 않음');
  assert.equal(mOdd.run(), 'failed');
  assert.match(mOdd.failReason, /가능한 배치가 없습니다/);
  assert.ok(mOdd.stats.backtracks > 0);
  const evenSols = bruteForce(r, 4, 4, even);
  assert.ok(evenSols.size > 0);
  for (let s = 0; s < 10; s++) {
    const m = W.createModel(r, { width: 4, height: 4, seed: s, pins: even });
    assert.equal(m.run(), 'done');
    assert.ok(evenSols.has(m.getGrid().join(',')));
  }
});

test('백트래킹 복구 (A9)', () => {
  let withBacktrack = 0;
  for (let s = 0; s < 300; s++) {
    const r = W.compile(hardTileset(5000 + s));
    let m;
    try { m = W.createModel(r, { width: 8, height: 8, seed: s }); } catch (e) { continue; }
    const st = m.run();
    if (m.stats.backtracks > 0) {
      withBacktrack++;
      if (st === 'done') assert.ok(W.verify(r, m.getGrid(), 8, 8).ok);
    }
    if (st === 'done') assert.ok(W.verify(r, m.getGrid(), 8, 8).ok);
  }
  assert.ok(withBacktrack >= 20, '되돌리기 발생 ' + withBacktrack);
  // 스냅숏 한도를 아주 작게 해도(잘린 스택 → 재시작) 완성 결과는 규칙을 지킨다
  let restarts = 0, done = 0;
  for (let s = 0; s < 300; s++) {
    const r = W.compile(hardTileset(5000 + s));
    let m;
    try { m = W.createModel(r, { width: 8, height: 8, seed: s, maxSnapshots: 1, maxAttempts: 50 }); } catch (e) { continue; }
    if (m.run() === 'done') { done++; assert.ok(W.verify(r, m.getGrid(), 8, 8).ok); }
    restarts += m.stats.restarts;
  }
  assert.ok(done > 50 && restarts > 0, `done=${done} restarts=${restarts}`);
});

test('타일 고정 (A10)', () => {
  const r = W.compile(S.byId.terrain);
  const pins = [{ x: 5, y: 5, key: 'mountain' }, { x: 0, y: 0, key: 'deep' }, { x: 11, y: 0, key: 'sand' }];
  for (let s = 0; s < 20; s++) {
    const m = W.createModel(r, { width: 12, height: 12, seed: s, pins });
    assert.equal(m.run(), 'done');
    const g = m.getGrid();
    for (const p of pins) assert.equal(r.tiles[g[p.y * 12 + p.x]].key, p.key);
    assert.ok(W.verify(r, g, 12, 12).ok);
    assert.ok(m.isPinned(5, 5) && !m.isPinned(1, 1));
  }
  // 산 바로 옆 칸은 숲 또는 산
  const m0 = W.createModel(r, { width: 5, height: 5, seed: 1, pins: [{ x: 2, y: 2, key: 'mountain' }] });
  assert.deepEqual(m0.candidates(2, 1).map((t) => r.tiles[t].key).sort(), ['forest', 'mountain']);
  assert.equal(m0.collapsedCount(), 1);
  // 불가능한 핀은 거부
  assert.throws(() => W.createModel(r, { width: 5, height: 5, seed: 1, pins: [{ x: 0, y: 0, key: 'deep' }, { x: 1, y: 0, key: 'mountain' }] }), isWFCError(/고정할 수 없습니다/));
  assert.throws(() => W.createModel(r, { width: 5, height: 5, seed: 1, pins: [{ x: 0, y: 0, key: 'deep' }, { x: 2, y: 0, key: 'grass' }] }), isWFCError(/고정할 수 없습니다/)); // 사이 칸이 바다·모래 둘 다 될 수 없음
  assert.throws(() => W.createModel(r, { width: 5, height: 5, pins: [{ x: 9, y: 0, key: 'deep' }] }), isWFCError(/격자 밖/));
  assert.throws(() => W.createModel(r, { width: 5, height: 5, pins: [{ x: 0, y: 0, key: 'lava' }] }), isWFCError(/알 수 없는 타일/));
  // JSON 내보내기
  const j = m0.toJSON();
  assert.equal(j.grid.length, 5); assert.equal(j.grid[0].length, 5); assert.equal(j.grid[2][2], 'mountain');
});
