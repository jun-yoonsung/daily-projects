/*
 * 2048 엔진 + Expectimax AI (DOM 독립, 브라우저·Node 공용 UMD)
 *  - 보드: 길이 16 배열(행 우선), 빈 칸 0, 타일은 실제 값(2, 4, 8, ...)
 *  - 방향: 'up' | 'right' | 'down' | 'left'
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.G2048 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SIZE = 4;
  const DIRS = ['up', 'right', 'down', 'left'];
  const ARROWS = { up: '↑', right: '→', down: '↓', left: '←' };
  const NAMES = { up: '위', right: '오른쪽', down: '아래', left: '왼쪽' };

  // 방향별 "줄" 목록: 각 줄은 이동 방향 쪽 칸부터 나열한 인덱스 4개 → 왼쪽 밀기로 통일
  const LINES = {};
  for (const dir of DIRS) {
    LINES[dir] = [];
    for (let k = 0; k < SIZE; k++) {
      const line = [];
      for (let i = 0; i < SIZE; i++) {
        if (dir === 'left') line.push(k * SIZE + i);
        else if (dir === 'right') line.push(k * SIZE + (SIZE - 1 - i));
        else if (dir === 'up') line.push(i * SIZE + k);
        else line.push((SIZE - 1 - i) * SIZE + k);
      }
      LINES[dir].push(line);
    }
  }

  // ---------- 난수 (mulberry32, 상태는 32비트 정수 하나라 직렬화 가능) ----------
  function rngNext(state) {
    const a = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: a >>> 0 };
  }

  // ---------- 보드 연산 ----------
  /** 한 줄을 왼쪽으로 민다. 합쳐진 타일은 같은 이동에서 다시 합쳐지지 않는다. */
  function slideRow(row) {
    const tiles = row.filter((v) => v !== 0);
    const out = [];
    let gained = 0;
    for (let i = 0; i < tiles.length; i++) {
      if (i + 1 < tiles.length && tiles[i] === tiles[i + 1]) {
        out.push(tiles[i] * 2);
        gained += tiles[i] * 2;
        i++;
      } else out.push(tiles[i]);
    }
    while (out.length < row.length) out.push(0);
    return { row: out, gained };
  }

  /** 보드를 dir 방향으로 이동. 원본은 바꾸지 않는다. */
  function move(board, dir) {
    if (!LINES[dir]) throw new Error('알 수 없는 방향: ' + dir);
    const next = board.slice();
    let gained = 0, moved = false;
    for (const line of LINES[dir]) {
      const r = slideRow(line.map((i) => board[i]));
      gained += r.gained;
      line.forEach((idx, j) => {
        if (next[idx] !== r.row[j]) moved = true;
        next[idx] = r.row[j];
      });
    }
    return { board: next, gained, moved };
  }

  function emptyCells(board) {
    const out = [];
    for (let i = 0; i < board.length; i++) if (board[i] === 0) out.push(i);
    return out;
  }

  function canMove(board) {
    for (let i = 0; i < 16; i++) {
      if (board[i] === 0) return true;
      const c = i % SIZE;
      if (c < SIZE - 1 && board[i] === board[i + 1]) return true;
      if (i + SIZE < 16 && board[i] === board[i + SIZE]) return true;
    }
    return false;
  }

  const maxTile = (board) => Math.max(...board);
  const validMoves = (board) => DIRS.filter((d) => move(board, d).moved);

  // ---------- 게임 상태 ----------
  /** 빈 칸 하나에 90% 2 / 10% 4 를 놓는다. state 를 직접 바꾼다. */
  function spawn(state) {
    const empty = emptyCells(state.board);
    if (!empty.length) return null;
    let r = rngNext(state.rng);
    const pos = empty[Math.floor(r.value * empty.length)];
    r = rngNext(r.state);
    const value = r.value < 0.1 ? 4 : 2;
    state.rng = r.state;
    state.board[pos] = value;
    return { pos, value };
  }

  function refreshFlags(state) {
    if (!state.won && maxTile(state.board) >= 2048) state.won = true;
    state.over = !canMove(state.board);
    return state;
  }

  function newGame(seed) {
    const s = Number.isFinite(Number(seed)) ? (Number(seed) >>> 0) : 0;
    const state = { board: new Array(16).fill(0), score: 0, seed: s, rng: s, over: false, won: false, keepPlaying: false, moves: 0, lastSpawn: null };
    spawn(state);
    state.lastSpawn = spawn(state);
    return refreshFlags(state);
  }

  function cloneState(state) {
    return Object.assign({}, state, { board: state.board.slice(), lastSpawn: state.lastSpawn ? Object.assign({}, state.lastSpawn) : null });
  }

  /** 한 수 진행. 무효 이동이면 { moved:false, state(원래 상태 복사) } */
  function step(state, dir) {
    const r = move(state.board, dir);
    const next = cloneState(state);
    if (!r.moved) return { moved: false, state: next, gained: 0 };
    next.board = r.board;
    next.score += r.gained;
    next.moves += 1;
    next.lastSpawn = spawn(next);
    refreshFlags(next);
    return { moved: true, state: next, gained: r.gained };
  }

  function serialize(state) {
    return JSON.stringify({ v: 1, board: state.board, score: state.score, seed: state.seed, rng: state.rng, won: state.won, keepPlaying: state.keepPlaying, moves: state.moves });
  }

  function deserialize(text) {
    const o = typeof text === 'string' ? JSON.parse(text) : text;
    if (!o || !Array.isArray(o.board) || o.board.length !== 16) throw new Error('보드는 16칸 배열이어야 합니다');
    for (const v of o.board) {
      if (!(v === 0 || (Number.isInteger(v) && v >= 2 && (v & (v - 1)) === 0))) throw new Error('타일 값은 0 또는 2의 거듭제곱이어야 합니다: ' + v);
    }
    const state = { board: o.board.slice(), score: o.score | 0, seed: o.seed >>> 0, rng: (o.rng ?? o.seed) >>> 0, won: !!o.won, keepPlaying: !!o.keepPlaying, moves: o.moves | 0, over: false, lastSpawn: null };
    return refreshFlags(state);
  }

  // ---------- AI: 순위(rank = log2 값) 기반 표 조회 ----------
  // 한 줄(4칸, 각 4비트 rank) → 왼쪽 밀기 결과 / 휴리스틱 값을 65536개 표로 미리 계산
  const ROW_LEFT = new Uint16Array(65536);
  const ROW_HEUR = new Float64Array(65536);
  const W = { lost: 200000, empty: 270, merges: 700, mono: 47, monoPow: 4, sum: 11, sumPow: 3.5 };

  (function buildTables() {
    for (let key = 0; key < 65536; key++) {
      const line = [key & 15, (key >> 4) & 15, (key >> 8) & 15, (key >> 12) & 15];
      // 왼쪽 밀기 (rank 15 는 상한, 더 합치지 않음)
      const tiles = line.filter((x) => x);
      const out = [];
      for (let i = 0; i < tiles.length; i++) {
        if (i + 1 < tiles.length && tiles[i] === tiles[i + 1] && tiles[i] < 15) { out.push(tiles[i] + 1); i++; } else out.push(tiles[i]);
      }
      while (out.length < 4) out.push(0);
      ROW_LEFT[key] = out[0] | (out[1] << 4) | (out[2] << 8) | (out[3] << 12);
      // 휴리스틱: 빈 칸·합칠 수 있는 쌍·단조성·큰 값 벌점
      let sum = 0, empty = 0, merges = 0, prev = 0, counter = 0;
      for (const r of line) {
        sum += Math.pow(r, W.sumPow);
        if (r === 0) { empty++; continue; }
        if (prev === r) counter++;
        else if (counter > 0) { merges += 1 + counter; counter = 0; }
        prev = r;
      }
      if (counter > 0) merges += 1 + counter;
      let monoL = 0, monoR = 0;
      for (let i = 1; i < 4; i++) {
        const a = Math.pow(line[i - 1], W.monoPow), b = Math.pow(line[i], W.monoPow);
        if (line[i - 1] > line[i]) monoL += a - b; else monoR += b - a;
      }
      ROW_HEUR[key] = W.lost + W.empty * empty + W.merges * merges - W.mono * Math.min(monoL, monoR) - W.sum * sum;
    }
  })();

  const rankOf = (v) => (v === 0 ? 0 : Math.min(15, 31 - Math.clz32(v)));
  const toRanks = (board) => Uint8Array.from(board, rankOf);
  const fromRanks = (ranks) => Array.from(ranks, (r) => (r === 0 ? 0 : 2 ** r));

  function lineKey(rk, line) { return rk[line[0]] | (rk[line[1]] << 4) | (rk[line[2]] << 8) | (rk[line[3]] << 12); }

  /** rank 보드 이동(표 조회). 바뀌지 않으면 null */
  function moveRanks(rk, dir) {
    const out = new Uint8Array(rk);
    let moved = false;
    for (const line of LINES[dir]) {
      const k = lineKey(rk, line), m = ROW_LEFT[k];
      if (m !== k) {
        moved = true;
        out[line[0]] = m & 15; out[line[1]] = (m >> 4) & 15; out[line[2]] = (m >> 8) & 15; out[line[3]] = (m >> 12) & 15;
      }
    }
    return moved ? out : null;
  }

  /** 휴리스틱 평가값: 4개 행 + 4개 열의 표 값 합 */
  function evaluateRanks(rk) {
    let s = 0;
    for (const line of LINES.left) s += ROW_HEUR[lineKey(rk, line)];
    for (const line of LINES.up) s += ROW_HEUR[lineKey(rk, line)];
    return s;
  }
  const evaluate = (board) => evaluateRanks(toRanks(board));

  /**
   * Expectimax 최선 수.
   * depth = 내다볼 플레이어 이동 수(1 = 이동 후 무작위 타일 기대 평가값).
   * 반환: { dir, scores:{dir: 기대값|null}, nodes, ms }
   */
  function bestMove(board, opts) {
    const depth = Math.max(1, Math.min(4, (opts && opts.depth) || 2));
    const t0 = Date.now();
    let nodes = 0;
    const cache = new Map();

    function maxNode(rk, d) {
      nodes++;
      if (d === 0) return evaluateRanks(rk);
      let best = 0; // 이동 불가(게임 오버) = 0, 평가값은 항상 양수
      for (const dir of DIRS) {
        const m = moveRanks(rk, dir);
        if (m) best = Math.max(best, chanceNode(m, d - 1));
      }
      return best;
    }

    function chanceNode(rk, d) {
      const key = d + ':' + rk.join(',');
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      nodes++;
      let total = 0, count = 0;
      for (let i = 0; i < 16; i++) {
        if (rk[i] !== 0) continue;
        count++;
        rk[i] = 1; total += 0.9 * maxNode(rk.slice(), d);
        rk[i] = 2; total += 0.1 * maxNode(rk.slice(), d);
        rk[i] = 0;
      }
      const v = count ? total / count : evaluateRanks(rk);
      cache.set(key, v);
      return v;
    }

    const rk = toRanks(board);
    const scores = { up: null, right: null, down: null, left: null };
    let dir = null, bestScore = -Infinity;
    for (const d of DIRS) {
      const m = moveRanks(rk, d);
      if (!m) continue;
      const s = chanceNode(m, depth - 1);
      scores[d] = s;
      if (s > bestScore) { bestScore = s; dir = d; }
    }
    return { dir, scores, nodes, ms: Date.now() - t0, depth };
  }

  /** 끝까지 플레이 (벤치마크·테스트용). strategy: 'ai' | 'random' */
  function playOut(seed, strategy, opts) {
    const depth = (opts && opts.depth) || 2;
    const maxMoves = (opts && opts.maxMoves) || Infinity;
    let st = newGame(seed);
    let pick = (seed ^ 0x5bd1e995) >>> 0; // 무작위 전략용 별도 난수
    const t0 = Date.now();
    while (!st.over && st.moves < maxMoves) {
      let dir;
      if (strategy === 'ai') dir = bestMove(st.board, { depth }).dir;
      else {
        const valid = validMoves(st.board);
        const r = rngNext(pick); pick = r.state;
        dir = valid[Math.floor(r.value * valid.length)];
      }
      if (!dir) break;
      st = step(st, dir).state;
    }
    return { seed, strategy, score: st.score, maxTile: maxTile(st.board), moves: st.moves, ms: Date.now() - t0, board: st.board };
  }

  return {
    SIZE, DIRS, ARROWS, NAMES, LINES, W,
    rngNext, slideRow, move, emptyCells, canMove, maxTile, validMoves,
    newGame, spawn, step, cloneState, serialize, deserialize,
    toRanks, fromRanks, moveRanks, evaluate, evaluateRanks, bestMove, playOut,
  };
});
