'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../game2048.js');

const B = (rows) => rows.flat();

test('rank 표 이동이 엔진 이동과 같음', () => {
  let s = 11;
  const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 500; i++) {
    const b = Array.from({ length: 16 }, () => (r() < 0.3 ? 0 : 2 ** (1 + Math.floor(r() * 10))));
    for (const d of G.DIRS) {
      const eng = G.move(b, d);
      const rk = G.moveRanks(G.toRanks(b), d);
      if (!eng.moved) assert.equal(rk, null);
      else assert.deepEqual(G.fromRanks(rk), eng.board);
    }
  }
});

test('가능한 방향만 선택', () => {
  // 왼쪽으로만 움직일 수 있는 보드(첫 열이 비어 있고 합칠 쌍 없음): 오른쪽·위·아래로는 변화 없음
  const onlyLeft = B([
    [0, 2, 4, 8],
    [0, 4, 8, 16],
    [0, 8, 16, 32],
    [0, 16, 32, 64],
  ]);
  assert.deepEqual(G.validMoves(onlyLeft), ['left']);
  const r = G.bestMove(onlyLeft, { depth: 2 });
  assert.equal(r.dir, 'left');
  assert.equal(r.scores.up, null);
  assert.equal(r.scores.right, null);
  assert.equal(r.scores.down, null);
  assert.ok(r.scores.left > 0);

  const dead = B([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]]);
  const d = G.bestMove(dead, { depth: 2 });
  assert.equal(d.dir, null);
  assert.deepEqual(d.scores, { up: null, right: null, down: null, left: null });
});

test('우연 노드 기대값', () => {
  const boards = [
    B([[0, 2, 4, 8], [2, 4, 8, 16], [4, 8, 16, 32], [8, 16, 32, 64]]),
    B([[2, 2, 4, 8], [16, 32, 64, 128], [2, 4, 8, 16], [32, 64, 0, 4]]),
    B([[4, 4, 8, 16], [2, 8, 2, 8], [4, 2, 4, 2], [8, 0, 8, 0]]),
  ];
  for (const b of boards) {
    const r = G.bestMove(b, { depth: 1 });
    for (const dir of G.DIRS) {
      const m = G.move(b, dir);
      if (!m.moved) { assert.equal(r.scores[dir], null); continue; }
      // 직접 계산: 빈 칸 각각에 2(0.9)/4(0.1)를 놓은 보드의 평가값 기대값
      const empty = G.emptyCells(m.board);
      let total = 0;
      for (const i of empty) {
        const b2 = m.board.slice(); b2[i] = 2;
        const b4 = m.board.slice(); b4[i] = 4;
        total += 0.9 * G.evaluate(b2) + 0.1 * G.evaluate(b4);
      }
      const expected = total / empty.length;
      assert.ok(Math.abs(r.scores[dir] - expected) < 1e-9, `${dir}: ${r.scores[dir]} vs ${expected}`);
    }
  }
});

test('결정성·속도', () => {
  const st = G.newGame(42);
  const a = G.bestMove(st.board, { depth: 2 });
  const b = G.bestMove(st.board, { depth: 2 });
  assert.equal(a.dir, b.dir);
  assert.deepEqual(a.scores, b.scores);
  assert.equal(a.nodes, b.nodes);
  const t0 = Date.now();
  G.bestMove(st.board, { depth: 2 });
  const ms = Date.now() - t0;
  assert.ok(ms < 200, `깊이 2 시작 보드 ${ms}ms`);
  // 깊이가 깊을수록 노드 수 증가
  const n1 = G.bestMove(st.board, { depth: 1 }).nodes;
  const n3 = G.bestMove(st.board, { depth: 3 }).nodes;
  assert.ok(n1 < a.nodes && a.nodes < n3, `${n1} < ${a.nodes} < ${n3}`);
});

test('무작위 대비 우위', () => {
  const ai = [], rnd = [];
  for (let seed = 1; seed <= 5; seed++) {
    ai.push(G.playOut(seed, 'ai', { depth: 2 }));
    rnd.push(G.playOut(seed, 'random'));
  }
  const avg = (xs) => xs.reduce((s, x) => s + x.score, 0) / xs.length;
  const aiAvg = avg(ai), rndAvg = avg(rnd);
  console.log(`# AI 평균 ${aiAvg.toFixed(0)} / 무작위 평균 ${rndAvg.toFixed(0)} / AI 최대 타일 ${ai.map((x) => x.maxTile).join(',')}`);
  assert.ok(aiAvg >= 5 * rndAvg, `AI ${aiAvg} vs 무작위 ${rndAvg}`);
  for (const g of ai) assert.ok(g.maxTile >= 512, `seed ${g.seed} 최대 타일 ${g.maxTile}`);
});
