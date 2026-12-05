/*
 * maze.js — 미로 생성 · 경로 탐색 엔진 (DOM 의존성 없음, 브라우저/Node 공용 UMD)
 *
 * 격자: { w, h, cells: Uint8Array(w*h) (0=길, 1=벽), start:[x,y], goal:[x,y] }
 * 인덱스 = y*w + x. 생성 알고리즘은 홀수 좌표를 "방"으로 보고 사이 벽을 허문다.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Maze = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const WALL = 1, OPEN = 0;
  // 이웃 순서: 상 · 우 · 하 · 좌 (DFS/Greedy 결과를 결정적으로 만들기 위해 고정)
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const ALGORITHMS = ["bfs", "dfs", "greedy", "astar"];
  const ALG_LABEL = { bfs: "BFS", dfs: "DFS", greedy: "Greedy", astar: "A*" };
  const GENERATORS = ["backtracker", "prim"];
  const MIN = 5, MAX = 101;

  // ---------- 난수 ----------
  /** mulberry32: 32비트 시드 → [0,1) 난수 함수 */
  function rng(seed) {
    let a = (Number(seed) >>> 0) || 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rand) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  // ---------- 격자 ----------
  function validateSize(w, h) {
    const ok = (n) => Number.isInteger(n) && n >= MIN && n <= MAX && n % 2 === 1;
    if (!ok(w)) throw new Error(`가로 크기는 ${MIN}~${MAX} 사이의 홀수여야 합니다 (입력: ${w})`);
    if (!ok(h)) throw new Error(`세로 크기는 ${MIN}~${MAX} 사이의 홀수여야 합니다 (입력: ${h})`);
  }
  function createGrid(w, h, fill = WALL) {
    const cells = new Uint8Array(w * h);
    cells.fill(fill);
    return { w, h, cells, start: [1, 1], goal: [w - 2, h - 2] };
  }
  function cloneGrid(g) {
    return { w: g.w, h: g.h, cells: new Uint8Array(g.cells), start: g.start.slice(), goal: g.goal.slice() };
  }
  const idx = (g, x, y) => y * g.w + x;
  const inBounds = (g, x, y) => x >= 0 && y >= 0 && x < g.w && y < g.h;
  const isBorder = (g, x, y) => x === 0 || y === 0 || x === g.w - 1 || y === g.h - 1;
  function isOpen(g, x, y) { return inBounds(g, x, y) && g.cells[idx(g, x, y)] === OPEN; }
  function xy(g, i) { return [i % g.w, Math.floor(i / g.w)]; }

  // ---------- 생성 ----------
  function roomNeighbors(g, x, y) {
    const out = [];
    for (const [dx, dy] of DIRS) {
      const nx = x + dx * 2, ny = y + dy * 2;
      if (nx > 0 && ny > 0 && nx < g.w - 1 && ny < g.h - 1) out.push([nx, ny, x + dx, y + dy]);
    }
    return out;
  }

  /** 재귀 백트래킹(반복 구현): 긴 복도형 미로 */
  function genBacktracker(g, rand) {
    const [sx, sy] = [1, 1];
    g.cells[idx(g, sx, sy)] = OPEN;
    const stack = [[sx, sy]];
    while (stack.length) {
      const [x, y] = stack[stack.length - 1];
      const cand = roomNeighbors(g, x, y).filter(([nx, ny]) => g.cells[idx(g, nx, ny)] === WALL);
      if (!cand.length) { stack.pop(); continue; }
      const [nx, ny, wx, wy] = cand[Math.floor(rand() * cand.length)];
      g.cells[idx(g, wx, wy)] = OPEN;
      g.cells[idx(g, nx, ny)] = OPEN;
      stack.push([nx, ny]);
    }
  }

  /** 무작위 Prim(프런티어 방 방식): 짧은 가지가 많은 미로 */
  function genPrim(g, rand) {
    const inFrontier = new Uint8Array(g.w * g.h);
    const frontier = [];
    const addFrontier = (x, y) => {
      for (const [nx, ny] of roomNeighbors(g, x, y)) {
        const i = idx(g, nx, ny);
        if (g.cells[i] === WALL && !inFrontier[i]) { inFrontier[i] = 1; frontier.push([nx, ny]); }
      }
    };
    g.cells[idx(g, 1, 1)] = OPEN;
    addFrontier(1, 1);
    while (frontier.length) {
      const k = Math.floor(rand() * frontier.length);
      const [x, y] = frontier[k];
      frontier[k] = frontier[frontier.length - 1];
      frontier.pop();
      const links = roomNeighbors(g, x, y).filter(([nx, ny]) => g.cells[idx(g, nx, ny)] === OPEN);
      const [, , wx, wy] = links[Math.floor(rand() * links.length)];
      g.cells[idx(g, wx, wy)] = OPEN;
      g.cells[idx(g, x, y)] = OPEN;
      addFrontier(x, y);
    }
  }

  /**
   * 미로 생성. opts = { w, h, algorithm: "backtracker"|"prim", seed, loops: 0~1 }
   * 결과는 가장자리가 벽인 완전 미로(loops>0 이면 루프 추가).
   */
  function generate(opts = {}) {
    const w = opts.w ?? 31, h = opts.h ?? 21;
    const algorithm = opts.algorithm || "backtracker";
    const seed = opts.seed ?? 42;
    validateSize(w, h);
    if (!GENERATORS.includes(algorithm)) throw new Error(`알 수 없는 생성 알고리즘입니다: ${algorithm}`);
    const g = createGrid(w, h, WALL);
    const rand = rng(seed);
    if (algorithm === "backtracker") genBacktracker(g, rand); else genPrim(g, rand);
    const loops = opts.loops ?? 0;
    return loops > 0 ? addLoops(g, loops, (Number(seed) ^ 0x9e3779b9) >>> 0) : g;
  }

  function openNeighborCount(g, x, y) {
    let n = 0;
    for (const [dx, dy] of DIRS) if (isOpen(g, x + dx, y + dy)) n++;
    return n;
  }
  function isEndpoint(g, x, y) {
    return (x === g.start[0] && y === g.start[1]) || (x === g.goal[0] && y === g.goal[1]);
  }
  /** 막다른 길(길 칸 중 열린 이웃이 1개, 출발·도착 제외) 목록 */
  function deadEnds(g) {
    const out = [];
    for (let y = 1; y < g.h - 1; y++)
      for (let x = 1; x < g.w - 1; x++)
        if (isOpen(g, x, y) && !isEndpoint(g, x, y) && openNeighborCount(g, x, y) === 1) out.push([x, y]);
    return out;
  }

  /**
   * 막다른 길 비율 p(0~1)만큼 벽을 허물어 루프를 만든다. 새 격자를 반환(원본 불변).
   * p=1 이면 막다른 길이 모두 사라진다.
   */
  function addLoops(grid, p, seed = 1) {
    if (!(p >= 0 && p <= 1)) throw new Error(`루프 비율은 0~1 사이여야 합니다 (입력: ${p})`);
    const g = cloneGrid(grid);
    if (p === 0) return g;
    const rand = rng(seed);
    const ends = shuffle(deadEnds(g), rand);
    const take = Math.round(ends.length * p);
    for (let k = 0; k < take; k++) {
      const [x, y] = ends[k];
      if (openNeighborCount(g, x, y) !== 1) continue; // 앞선 허물기로 이미 해소됨
      // 벽 너머가 길인 방향(허물면 다른 길과 이어지는 벽)
      const cand = [];
      for (const [dx, dy] of DIRS) {
        const wx = x + dx, wy = y + dy, nx = x + 2 * dx, ny = y + 2 * dy;
        if (!isBorder(g, wx, wy) && inBounds(g, nx, ny) && !isOpen(g, wx, wy) && isOpen(g, nx, ny)) cand.push([wx, wy]);
      }
      if (!cand.length) continue;
      const [wx, wy] = cand[Math.floor(rand() * cand.length)];
      g.cells[idx(g, wx, wy)] = OPEN;
    }
    return g;
  }

  // ---------- 탐색 ----------
  /** 이진 최소 힙. key 는 [k1, k2, ...] 배열, 사전식 비교 */
  class MinHeap {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    static less(x, y) {
      for (let i = 0; i < x.key.length; i++) if (x.key[i] !== y.key[i]) return x.key[i] < y.key[i];
      return false;
    }
    push(item) {
      const a = this.a; a.push(item);
      let i = a.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (!MinHeap.less(a[i], a[p])) break;
        [a[i], a[p]] = [a[p], a[i]]; i = p;
      }
    }
    pop() {
      const a = this.a, top = a[0], last = a.pop();
      if (a.length) {
        a[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          if (l < a.length && MinHeap.less(a[l], a[m])) m = l;
          if (r < a.length && MinHeap.less(a[r], a[m])) m = r;
          if (m === i) break;
          [a[i], a[m]] = [a[m], a[i]]; i = m;
        }
      }
      return top;
    }
  }

  function neighbors(g, i) {
    const x = i % g.w, y = (i - x) / g.w, out = [];
    for (const [dx, dy] of DIRS) if (isOpen(g, x + dx, y + dy)) out.push(i + dy * g.w + dx);
    return out;
  }
  function buildPath(parent, s, t) {
    const path = [t];
    let c = t;
    while (c !== s) { c = parent.get(c); path.push(c); }
    return path.reverse();
  }

  /**
   * 경로 탐색. alg ∈ bfs|dfs|greedy|astar.
   * 반환 { algorithm, visited: 확장 순서(중복 없음), path: 출발~도착 인덱스 | null, found }
   */
  function solve(grid, alg) {
    if (!ALGORITHMS.includes(alg)) throw new Error(`알 수 없는 탐색 알고리즘입니다: ${alg}`);
    const g = grid;
    const s = idx(g, g.start[0], g.start[1]), t = idx(g, g.goal[0], g.goal[1]);
    if (g.cells[s] !== OPEN) throw new Error("출발 칸이 벽입니다");
    if (g.cells[t] !== OPEN) throw new Error("도착 칸이 벽입니다");
    const [gx, gy] = g.goal;
    const hfn = (i) => { const x = i % g.w, y = (i - x) / g.w; return Math.abs(x - gx) + Math.abs(y - gy); };
    const visited = [], parent = new Map();
    let found = false;

    if (alg === "bfs") {
      const seen = new Uint8Array(g.w * g.h);
      const q = [s]; seen[s] = 1;
      for (let head = 0; head < q.length; head++) {
        const c = q[head];
        visited.push(c);
        if (c === t) { found = true; break; }
        for (const n of neighbors(g, c)) if (!seen[n]) { seen[n] = 1; parent.set(n, c); q.push(n); }
      }
    } else if (alg === "dfs") {
      const done = new Uint8Array(g.w * g.h);
      const stack = [[s, -1]];
      while (stack.length) {
        const [c, p] = stack.pop();
        if (done[c]) continue;
        done[c] = 1;
        if (p >= 0) parent.set(c, p);
        visited.push(c);
        if (c === t) { found = true; break; }
        const ns = neighbors(g, c);
        for (let k = ns.length - 1; k >= 0; k--) if (!done[ns[k]]) stack.push([ns[k], c]); // 상이 먼저 꺼내지도록 역순
      }
    } else {
      const astar = alg === "astar";
      const closed = new Uint8Array(g.w * g.h);
      const gs = new Map([[s, 0]]);
      const heap = new MinHeap();
      let seq = 0;
      const h0 = hfn(s);
      heap.push({ key: astar ? [h0, h0, seq++] : [h0, seq++], node: s, from: -1, g: 0 });
      while (heap.size) {
        const it = heap.pop();
        const c = it.node;
        if (closed[c]) continue;
        if (astar && it.g !== gs.get(c)) continue; // 낡은 항목
        closed[c] = 1;
        if (it.from >= 0) parent.set(c, it.from);
        visited.push(c);
        if (c === t) { found = true; break; }
        for (const n of neighbors(g, c)) {
          if (closed[n]) continue;
          const ng = it.g + 1, hn = hfn(n);
          if (astar) {
            if (gs.has(n) && gs.get(n) <= ng) continue;
            gs.set(n, ng);
            heap.push({ key: [ng + hn, hn, seq++], node: n, from: c, g: ng });
          } else {
            heap.push({ key: [hn, seq++], node: n, from: c, g: ng });
          }
        }
      }
    }
    return { algorithm: alg, visited, path: found ? buildPath(parent, s, t) : null, found };
  }

  /** 4종 탐색 비교. shortest = 경로 길이가 BFS(최단)와 같은지 */
  function compareAll(grid) {
    const results = ALGORITHMS.map((a) => solve(grid, a));
    const best = results[0].found ? results[0].path.length - 1 : null;
    return results.map((r) => ({
      algorithm: r.algorithm,
      label: ALG_LABEL[r.algorithm],
      visited: r.visited.length,
      length: r.found ? r.path.length - 1 : null,
      shortest: r.found ? r.path.length - 1 === best : null,
    }));
  }

  // ---------- 편집 ----------
  /** 칸 값을 바꾼다. 가장자리·출발·도착은 바꿀 수 없음. 바뀌었으면 true */
  function setCell(g, x, y, v) {
    if (!inBounds(g, x, y) || isBorder(g, x, y) || isEndpoint(g, x, y)) return false;
    const i = idx(g, x, y);
    if (g.cells[i] === v) return false;
    g.cells[i] = v;
    return true;
  }
  function toggleWall(g, x, y) {
    if (!inBounds(g, x, y)) return false;
    return setCell(g, x, y, g.cells[idx(g, x, y)] === WALL ? OPEN : WALL);
  }
  /** which = "start"|"goal". 가장자리 아닌 길 칸이고 다른 끝점과 겹치지 않을 때만 이동 */
  function moveEndpoint(g, which, x, y) {
    if (which !== "start" && which !== "goal") throw new Error(`알 수 없는 끝점입니다: ${which}`);
    const other = which === "start" ? g.goal : g.start;
    if (!isOpen(g, x, y) || isBorder(g, x, y) || (other[0] === x && other[1] === y)) return false;
    g[which] = [x, y];
    return true;
  }

  // ---------- 텍스트 ----------
  function toText(g) {
    const lines = [];
    for (let y = 0; y < g.h; y++) {
      let s = "";
      for (let x = 0; x < g.w; x++) {
        if (x === g.start[0] && y === g.start[1]) s += "S";
        else if (x === g.goal[0] && y === g.goal[1]) s += "G";
        else s += g.cells[idx(g, x, y)] === WALL ? "#" : ".";
      }
      lines.push(s);
    }
    return lines.join("\n");
  }
  function fromText(text) {
    const lines = String(text).replace(/\r/g, "").split("\n").map((l) => l.trimEnd()).filter((l) => l.length);
    if (!lines.length) throw new Error("미로 텍스트가 비어 있습니다");
    const h = lines.length, w = lines[0].length;
    if (w < 3 || h < 3) throw new Error("미로는 최소 3×3 이어야 합니다");
    if (w > MAX || h > MAX) throw new Error(`미로는 최대 ${MAX}×${MAX} 입니다`);
    const g = createGrid(w, h, WALL);
    let start = null, goal = null;
    for (let y = 0; y < h; y++) {
      if (lines[y].length !== w) throw new Error(`${y + 1}번째 줄 길이(${lines[y].length})가 첫 줄(${w})과 다릅니다`);
      for (let x = 0; x < w; x++) {
        const ch = lines[y][x];
        if (ch === "#") continue;
        if (ch !== "." && ch !== "S" && ch !== "G") throw new Error(`${y + 1}번째 줄 ${x + 1}번째 문자 '${ch}' 는 허용되지 않습니다 (# . S G 만 사용)`);
        if (isBorder(g, x, y)) throw new Error(`가장자리(${y + 1}번째 줄 ${x + 1}번째)는 벽(#)이어야 합니다`);
        g.cells[idx(g, x, y)] = OPEN;
        if (ch === "S") { if (start) throw new Error("출발(S)이 두 개 이상입니다"); start = [x, y]; }
        if (ch === "G") { if (goal) throw new Error("도착(G)이 두 개 이상입니다"); goal = [x, y]; }
      }
    }
    if (!start) throw new Error("출발(S)이 없습니다");
    if (!goal) throw new Error("도착(G)이 없습니다");
    g.start = start; g.goal = goal;
    return g;
  }

  return {
    WALL, OPEN, DIRS, ALGORITHMS, ALG_LABEL, GENERATORS, MIN, MAX,
    rng, validateSize, createGrid, cloneGrid, idx, xy, isOpen, isBorder,
    generate, addLoops, deadEnds, solve, compareAll, setCell, toggleWall, moveEndpoint,
    toText, fromText, MinHeap,
  };
});
