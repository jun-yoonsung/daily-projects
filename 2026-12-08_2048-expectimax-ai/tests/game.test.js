'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../game2048.js');

const B = (rows) => rows.flat();

// 테스트용 단순 난수 (엔진 난수와 독립)
function lcg(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
function randomBoard(r) {
  return Array.from({ length: 16 }, () => (r() < 0.35 ? 0 : 2 ** (1 + Math.floor(r() * 6))));
}

test('slideRow 규칙', () => {
  const cases = [
    [[2, 2, 2, 2], [4, 4, 0, 0], 8],
    [[2, 2, 4, 4], [4, 8, 0, 0], 12],
    [[4, 0, 4, 4], [8, 4, 0, 0], 8],
    [[2, 0, 0, 2], [4, 0, 0, 0], 4],
    [[8, 4, 2, 2], [8, 4, 4, 0], 4],
    [[2, 4, 8, 16], [2, 4, 8, 16], 0],
    [[0, 0, 0, 0], [0, 0, 0, 0], 0],
    [[4, 4, 8, 0], [8, 8, 0, 0], 8], // 합쳐진 8 은 기존 8 과 다시 합쳐지지 않음
  ];
  for (const [inp, out, gained] of cases) {
    const r = G.slideRow(inp);
    assert.deepEqual(r.row, out, JSON.stringify(inp));
    assert.equal(r.gained, gained, JSON.stringify(inp));
  }
});

test('4방향 이동', () => {
  const board = B([
    [2, 2, 0, 4],
    [0, 4, 4, 4],
    [2, 0, 2, 0],
    [0, 0, 0, 2],
  ]);
  const orig = board.slice();
  const left = G.move(board, 'left');
  assert.deepEqual(left.board, B([[4, 4, 0, 0], [8, 4, 0, 0], [4, 0, 0, 0], [2, 0, 0, 0]]));
  assert.equal(left.gained, 4 + 8 + 4);
  assert.equal(left.moved, true);
  const right = G.move(board, 'right');
  assert.deepEqual(right.board, B([[0, 0, 4, 4], [0, 0, 4, 8], [0, 0, 0, 4], [0, 0, 0, 2]]));
  assert.equal(right.gained, 16);
  const up = G.move(board, 'up');
  assert.deepEqual(up.board, B([[4, 2, 4, 8], [0, 4, 2, 2], [0, 0, 0, 0], [0, 0, 0, 0]]));
  assert.equal(up.gained, 4 + 8);
  const down = G.move(board, 'down');
  assert.deepEqual(down.board, B([[0, 0, 0, 0], [0, 0, 0, 0], [0, 2, 4, 8], [4, 4, 2, 2]]));
  assert.equal(down.gained, 12);
  assert.deepEqual(board, orig, '원본 보드는 바뀌지 않아야 함');

  const stuckLeft = B([[2, 4, 0, 0], [8, 0, 0, 0], [0, 0, 0, 0], [16, 2, 0, 0]]);
  const r = G.move(stuckLeft, 'left');
  assert.equal(r.moved, false);
  assert.equal(r.gained, 0);
  assert.deepEqual(r.board, stuckLeft);
});

test('대칭 속성 검사', () => {
  const rnd = lcg(7);
  const rot = (b) => { const o = new Array(16); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + (3 - r)] = b[r * 4 + c]; return o; }; // 시계 방향 90°
  const rotN = (b, n) => { for (let i = 0; i < n; i++) b = rot(b); return b; };
  const sum = (b) => b.reduce((a, x) => a + x, 0);
  // dir 이동 = (회전해 dir 을 left 로 만든 뒤 left) 후 되돌리기
  const turns = { left: 0, down: 1, right: 2, up: 3 }; // 시계 회전 n 번 후 left 로 밀면 원래의 dir 이동
  for (let i = 0; i < 300; i++) {
    const b = randomBoard(rnd);
    for (const dir of G.DIRS) {
      const n = turns[dir];
      const viaLeft = G.move(rotN(b, n), 'left');
      const expected = rotN(viaLeft.board, (4 - n) % 4);
      const got = G.move(b, dir);
      assert.deepEqual(got.board, expected, `board ${i} dir ${dir}`);
      assert.equal(got.gained, viaLeft.gained);
      assert.equal(sum(got.board), sum(b), '타일 합 보존');
    }
  }
});

test('시드 재현성', () => {
  const seq = ['left', 'up', 'right', 'down'];
  const a0 = G.newGame(42), b0 = G.newGame(42);
  assert.equal(a0.board.filter((x) => x).length, 2, '새 게임 타일 2개');
  assert.deepEqual(a0.board, b0.board);
  let a = a0, b = b0;
  for (let i = 0; i < 20; i++) {
    const dir = seq[i % 4];
    a = G.step(a, dir).state; b = G.step(b, dir).state;
    assert.deepEqual(a.board, b.board);
    assert.equal(a.score, b.score);
  }
  let differ = 0;
  for (let s = 0; s < 20; s++) if (JSON.stringify(G.newGame(s).board) !== JSON.stringify(G.newGame(s + 1000).board)) differ++;
  assert.ok(differ >= 15, `다른 시드는 대부분 달라야 함 (${differ}/20)`);
});

test('타일 생성 분포', () => {
  const st = { board: new Array(16).fill(0), rng: 12345 };
  let fours = 0;
  const N = 10000;
  for (let i = 0; i < N; i++) {
    st.board = new Array(16).fill(0);
    st.board[5] = 8; st.board[10] = 16; // 칸 일부를 채워 둠
    const r = G.spawn(st);
    assert.ok(r.pos !== 5 && r.pos !== 10, '빈 칸에만 생성');
    if (r.value === 4) fours++; else assert.equal(r.value, 2);
  }
  const ratio = fours / N;
  assert.ok(ratio >= 0.08 && ratio <= 0.12, `4 비율 ${ratio}`);
  const full = { board: new Array(16).fill(2), rng: 1 };
  assert.equal(G.spawn(full), null);
});

test('게임 오버·승리 판정', () => {
  const dead = B([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]]);
  assert.equal(G.canMove(dead), false);
  assert.deepEqual(G.validMoves(dead), []);
  const mergeable = B([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 4]]);
  assert.equal(G.canMove(mergeable), true);
  const vertical = B([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [2, 8, 16, 32]]);
  assert.equal(G.canMove(vertical), true);
  assert.equal(G.deserialize({ board: dead, score: 100, seed: 1 }).over, true);

  const nearWin = G.deserialize({ board: B([[1024, 1024, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), score: 0, seed: 3 });
  assert.equal(nearWin.won, false);
  const r = G.step(nearWin, 'left');
  assert.equal(r.state.won, true);
  assert.equal(r.state.score, 2048);
  assert.equal(r.state.over, false);
});

test('직렬화', () => {
  let st = G.newGame(99);
  for (const d of ['left', 'up', 'left', 'down', 'right']) st = G.step(st, d).state;
  const copy = G.deserialize(G.serialize(st));
  let a = st, b = copy;
  const seq = ['up', 'left', 'down', 'right', 'up', 'up', 'left', 'down', 'right', 'left'];
  for (const d of seq) { a = G.step(a, d).state; b = G.step(b, d).state; }
  assert.deepEqual(b.board, a.board);
  assert.equal(b.score, a.score);
  assert.equal(b.rng, a.rng);
  assert.throws(() => G.deserialize({ board: [1, 2, 3] }), /16칸/);
  assert.throws(() => G.deserialize({ board: new Array(15).fill(0).concat([3]) }), /거듭제곱/);
});

test('무효 이동은 상태를 바꾸지 않음', () => {
  const st = G.deserialize({ board: B([[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), score: 0, seed: 5 });
  const r = G.step(st, 'left');
  assert.equal(r.moved, false);
  assert.deepEqual(r.state.board, st.board);
  assert.equal(r.state.rng, st.rng, '무효 이동은 난수도 소비하지 않음');
  assert.equal(r.state.moves, 0);
});
