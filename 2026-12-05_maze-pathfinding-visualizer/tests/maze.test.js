// 엔진 테스트 — 실행: node --test tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../maze.js");

// ---- 테스트용 독립 도우미 ----
function openCells(g) {
  const out = [];
  for (let i = 0; i < g.cells.length; i++) if (g.cells[i] === 0) out.push(i);
  return out;
}
function nbrs(g, i) {
  const x = i % g.w, y = Math.floor(i / g.w), out = [];
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < g.w && ny < g.h && g.cells[ny * g.w + nx] === 0) out.push(ny * g.w + nx);
  }
  return out;
}
function edgeCount(g) {
  let e = 0;
  for (const i of openCells(g)) e += nbrs(g, i).length;
  return e / 2;
}
function distances(g, from) {
  const d = new Map([[from, 0]]), q = [from];
  for (let h = 0; h < q.length; h++) for (const n of nbrs(g, q[h])) if (!d.has(n)) { d.set(n, d.get(q[h]) + 1); q.push(n); }
  return d;
}
function borderAllWalls(g) {
  for (let x = 0; x < g.w; x++) if (!g.cells[x] || !g.cells[(g.h - 1) * g.w + x]) return false;
  for (let y = 0; y < g.h; y++) if (!g.cells[y * g.w] || !g.cells[y * g.w + g.w - 1]) return false;
  return true;
}
function assertPerfect(g, msg) {
  const open = openCells(g);
  assert.ok(borderAllWalls(g), `${msg}: 가장자리 벽`);
  assert.equal(distances(g, open[0]).size, open.length, `${msg}: 연결`);
  assert.equal(edgeCount(g), open.length - 1, `${msg}: 트리(루프 없음)`);
}
const sIdx = (g) => g.start[1] * g.w + g.start[0];
const gIdx = (g) => g.goal[1] * g.w + g.goal[0];
function assertValidPath(g, r, msg) {
  const p = r.path;
  assert.equal(p[0], sIdx(g), `${msg}: 출발로 시작`);
  assert.equal(p[p.length - 1], gIdx(g), `${msg}: 도착으로 끝`);
  assert.equal(new Set(p).size, p.length, `${msg}: 경로 중복 없음`);
  for (let k = 1; k < p.length; k++) assert.ok(nbrs(g, p[k - 1]).includes(p[k]), `${msg}: 인접 (${k})`);
  assert.equal(new Set(r.visited).size, r.visited.length, `${msg}: 방문 중복 없음`);
  assert.equal(r.visited[0], sIdx(g), `${msg}: 방문은 출발부터`);
  assert.ok(r.visited.includes(gIdx(g)), `${msg}: 도착 방문`);
}

// ---- F1 ----
test("시드 난수 재현성", () => {
  const a = M.rng(42), b = M.rng(42), c = M.rng(43);
  const xs = Array.from({ length: 1000 }, () => a());
  const ys = Array.from({ length: 1000 }, () => b());
  const zs = Array.from({ length: 1000 }, () => c());
  assert.deepEqual(xs, ys);
  assert.notDeepEqual(xs, zs);
  assert.ok(xs.every((v) => v >= 0 && v < 1));
});

test("크기 검증", () => {
  assert.throws(() => M.generate({ w: 30, h: 21 }), /가로 크기는 5~101 사이의 홀수/);
  assert.throws(() => M.generate({ w: 31, h: 3 }), /세로 크기는 5~101 사이의 홀수/);
  assert.throws(() => M.generate({ w: 103, h: 21 }), /가로 크기/);
  assert.throws(() => M.generate({ w: 31, h: 21, algorithm: "kruskal" }), /알 수 없는 생성 알고리즘/);
  assert.doesNotThrow(() => M.generate({ w: 5, h: 5 }));
  assert.doesNotThrow(() => M.generate({ w: 101, h: 101 }));
});

// ---- F2 ----
test("완전 미로 성질", () => {
  for (const algorithm of M.GENERATORS) {
    const g = M.generate({ w: 31, h: 21, seed: 42, algorithm });
    assertPerfect(g, algorithm);
    // 모든 방(홀수 좌표)이 열려 있어야 함
    for (let y = 1; y < g.h; y += 2) for (let x = 1; x < g.w; x += 2) assert.equal(g.cells[y * g.w + x], 0);
  }
});

test("생성 재현성", () => {
  for (const algorithm of M.GENERATORS) {
    const a = M.generate({ w: 31, h: 21, seed: 42, algorithm });
    const b = M.generate({ w: 31, h: 21, seed: 42, algorithm });
    const c = M.generate({ w: 31, h: 21, seed: 7, algorithm });
    assert.deepEqual(a.cells, b.cells);
    assert.notDeepEqual(a.cells, c.cells);
  }
  // 두 알고리즘은 같은 시드라도 다른 미로
  assert.notDeepEqual(M.generate({ seed: 42 }).cells, M.generate({ seed: 42, algorithm: "prim" }).cells);
});

test("무작위 미로 속성 검사", () => {
  const sizes = [[5, 5], [7, 11], [31, 21], [41, 41], [101, 15]];
  let n = 0;
  for (let s = 0; s < 50; s++) for (const algorithm of M.GENERATORS) {
    const [w, h] = sizes[s % sizes.length];
    const seed = (s * 2654435761) >>> 0;
    const g = M.generate({ w, h, seed, algorithm });
    assertPerfect(g, `${algorithm} ${w}x${h} seed=${seed}`);
    assert.deepEqual(g.start, [1, 1]);
    assert.deepEqual(g.goal, [w - 2, h - 2]);
    assert.equal(g.cells[sIdx(g)], 0);
    assert.equal(g.cells[gIdx(g)], 0);
    n++;
  }
  assert.equal(n, 100);
});

test("루프 추가", () => {
  for (const algorithm of M.GENERATORS) for (let seed = 1; seed <= 10; seed++) {
    const g = M.generate({ w: 31, h: 21, seed, algorithm });
    const before = Uint8Array.from(g.cells);
    const same = M.addLoops(g, 0, 5);
    assert.deepEqual(same.cells, g.cells);
    const full = M.addLoops(g, 1, seed);
    assert.deepEqual(g.cells, before, "원본 불변");
    assert.equal(M.deadEnds(full).length, 0, "막다른 길 0");
    assert.ok(edgeCount(full) > openCells(full).length - 1, "루프 존재");
    assert.ok(borderAllWalls(full));
    const part = M.addLoops(g, 0.3, seed);
    assert.ok(M.deadEnds(part).length < M.deadEnds(g).length);
    assert.ok(M.deadEnds(part).length > 0);
  }
  // generate 의 loops 옵션
  const looped = M.generate({ seed: 3, loops: 1 });
  assert.equal(M.deadEnds(looped).length, 0);
  assert.throws(() => M.addLoops(M.generate({}), 1.5), /루프 비율/);
});

// ---- F3 ----
test("경로 유효성", () => {
  for (const algorithm of M.GENERATORS) for (const loops of [0, 0.5]) {
    const g = M.generate({ w: 41, h: 31, seed: 11, algorithm, loops });
    for (const alg of M.ALGORITHMS) {
      const r = M.solve(g, alg);
      assert.equal(r.found, true);
      assert.equal(r.algorithm, alg);
      assertValidPath(g, r, `${algorithm}/${loops}/${alg}`);
    }
  }
  assert.throws(() => M.solve(M.generate({}), "ida"), /알 수 없는 탐색 알고리즘/);
});

test("최단성과 방문 수", () => {
  let dfsLonger = 0, astarFewer = 0;
  for (let s = 0; s < 100; s++) {
    const g = M.generate({ w: 31, h: 21, seed: 1000 + s, algorithm: s % 2 ? "prim" : "backtracker", loops: 0.4 });
    const best = distances(g, sIdx(g)).get(gIdx(g));
    const bfs = M.solve(g, "bfs"), astar = M.solve(g, "astar"), dfs = M.solve(g, "dfs"), gr = M.solve(g, "greedy");
    assert.equal(bfs.path.length - 1, best);
    assert.equal(astar.path.length - 1, best);
    assert.ok(astar.visited.length <= bfs.visited.length);
    assert.ok(dfs.path.length - 1 >= best);
    assert.ok(gr.path.length - 1 >= best);
    for (const r of [bfs, astar, dfs, gr]) assertValidPath(g, r, `seed ${s} ${r.algorithm}`);
    if (dfs.path.length - 1 > best) dfsLonger++;
    if (astar.visited.length < bfs.visited.length) astarFewer++;
  }
  // 루프가 있으면 DFS 가 최단이 아닌 경우, A* 가 덜 방문하는 경우가 실제로 생겨야 함
  assert.ok(dfsLonger > 0);
  assert.ok(astarFewer > 0);
});

test("경로 없음", () => {
  const g = M.generate({ w: 21, h: 15, seed: 5, loops: 0.3 });
  // 도착 주변을 벽으로 감싼다
  const [gx, gy] = g.goal;
  for (const [dx, dy] of M.DIRS) M.setCell(g, gx + dx, gy + dy, 1);
  const reach = distances(g, sIdx(g));
  for (const alg of M.ALGORITHMS) {
    const r = M.solve(g, alg);
    assert.equal(r.found, false);
    assert.equal(r.path, null);
    assert.equal(r.visited.length, reach.size, alg);
    assert.equal(new Set(r.visited).size, r.visited.length);
  }
  const rows = M.compareAll(g);
  assert.ok(rows.every((x) => x.length === null && x.shortest === null));
});

test("결정적 방문 순서", () => {
  const g = M.fromText(["#####", "#S..#", "#...#", "#..G#", "#####"].join("\n"));
  const bfs = M.solve(g, "bfs");
  assert.deepEqual(bfs.visited, [6, 7, 11, 8, 12, 16, 13, 17, 18]);
  assert.equal(bfs.path.length - 1, 4);
  const dfs = M.solve(g, "dfs");
  assert.deepEqual(dfs.visited, [6, 7, 8, 13, 18]);
  assert.deepEqual(dfs.path, [6, 7, 8, 13, 18]);
  // 일자 복도: 모든 알고리즘이 같은 결과
  const line = M.fromText(["#######", "#S...G#", "#######"].join("\n"));
  for (const alg of M.ALGORITHMS) assert.deepEqual(M.solve(line, alg).visited, [8, 9, 10, 11, 12]);
  // 같은 입력이면 항상 같은 결과
  const m = M.generate({ seed: 9, loops: 0.5 });
  for (const alg of M.ALGORITHMS) assert.deepEqual(M.solve(m, alg), M.solve(m, alg));
});

// ---- F5 ----
test("compareAll", () => {
  const g = M.generate({ w: 31, h: 21, seed: 42, loops: 0.3 });
  const rows = M.compareAll(g);
  assert.deepEqual(rows.map((r) => r.label), ["BFS", "DFS", "Greedy", "A*"]);
  for (const r of rows) {
    const s = M.solve(g, r.algorithm);
    assert.equal(r.visited, s.visited.length);
    assert.equal(r.length, s.path.length - 1);
  }
  assert.equal(rows[0].shortest, true);
  assert.equal(rows[3].shortest, true);
  assert.equal(rows[3].length, rows[0].length);
});

// ---- F6 ----
test("toggleWall", () => {
  const g = M.generate({ seed: 42 });
  // 길 칸 하나 찾기(끝점 제외)
  const i = openCells(g).find((k) => k !== sIdx(g) && k !== gIdx(g));
  const [x, y] = M.xy(g, i);
  assert.equal(M.toggleWall(g, x, y), true);
  assert.equal(g.cells[i], 1);
  assert.equal(M.toggleWall(g, x, y), true);
  assert.equal(g.cells[i], 0);
  assert.equal(M.toggleWall(g, 0, 5), false, "가장자리");
  assert.equal(M.toggleWall(g, 1, 1), false, "출발");
  assert.equal(M.toggleWall(g, g.goal[0], g.goal[1]), false, "도착");
  assert.equal(M.toggleWall(g, -1, 3), false, "범위 밖");
  assert.equal(M.setCell(g, x, y, 0), false, "같은 값");
});

test("moveEndpoint", () => {
  const g = M.generate({ seed: 42 });
  assert.equal(M.moveEndpoint(g, "start", 3, 1), true);
  assert.deepEqual(g.start, [3, 1]);
  assert.equal(M.solve(g, "bfs").visited[0], 1 * g.w + 3);
  assert.equal(M.moveEndpoint(g, "start", 0, 0), false, "가장자리");
  assert.equal(M.moveEndpoint(g, "start", g.goal[0], g.goal[1]), false, "도착과 겹침");
  const wall = M.xy(g, g.cells.findIndex((v, k) => v === 1 && !M.isBorder(g, ...M.xy(g, k))));
  assert.equal(M.moveEndpoint(g, "goal", wall[0], wall[1]), false, "벽");
  assert.deepEqual(g.start, [3, 1]);
  assert.throws(() => M.moveEndpoint(g, "mid", 1, 1), /알 수 없는 끝점/);
});

// ---- F7 ----
test("텍스트 왕복과 검증", () => {
  const g = M.generate({ w: 21, h: 11, seed: 8, algorithm: "prim", loops: 0.2 });
  M.moveEndpoint(g, "goal", 1, 9);
  const t = M.toText(g);
  const back = M.fromText(t);
  assert.deepEqual(back.cells, g.cells);
  assert.deepEqual(back.start, g.start);
  assert.deepEqual(back.goal, g.goal);
  assert.equal(M.toText(back), t);
  assert.ok(M.fromText(t.replace(/\n/g, "\r\n") + "\n\n"));
  assert.throws(() => M.fromText(""), /비어 있습니다/);
  assert.throws(() => M.fromText("#####\n#S.x#\n#..G#\n#####"), /'x' 는 허용되지 않습니다/);
  assert.throws(() => M.fromText("#####\n#S..#\n#.G#\n#####"), /3번째 줄 길이/);
  assert.throws(() => M.fromText("#####\n#...#\n#..G#\n#####"), /출발\(S\)이 없습니다/);
  assert.throws(() => M.fromText("#####\n#S..#\n#...#\n#####"), /도착\(G\)이 없습니다/);
  assert.throws(() => M.fromText("#####\n#SS.#\n#..G#\n#####"), /출발\(S\)이 두 개/);
  assert.throws(() => M.fromText("#####\n#S...\n#..G#\n#####"), /가장자리/);
});

test("MinHeap 정렬", () => {
  const h = new M.MinHeap(), r = M.rng(1), xs = [];
  for (let i = 0; i < 500; i++) { const v = Math.floor(r() * 50); xs.push([v, i]); h.push({ key: [v, i] }); }
  const out = [];
  while (h.size) out.push(h.pop().key);
  xs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  assert.deepEqual(out, xs);
});
