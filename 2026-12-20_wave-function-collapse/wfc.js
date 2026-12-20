/*
 * wfc.js — 파동 함수 붕괴(Wave Function Collapse, 단순 타일 모델) 엔진
 * 화면 코드와 분리된 순수 모듈 (외부 의존성 없음).
 * 브라우저에서는 window.WFC, Node.js 에서는 require('./wfc.js') 로 사용한다.
 *
 * 용어
 *   - 방향 dir: 0=N(위), 1=E(오른쪽), 2=S(아래), 3=W(왼쪽)
 *   - 타일 변형(variant): 정의된 타일을 회전해 만든 실제 배치 단위. 번호 0 … T-1
 *   - wave: 칸마다 "아직 가능한 타일" 비트 배열. 후보가 1개면 확정, 0개면 모순
 *   - allowMask[dir][a*T+b] = 1 ⇔ 타일 a 의 dir 쪽 이웃으로 타일 b 가 올 수 있음
 *
 * 알고리즘
 *   관찰(observe): 미확정 칸 중 가중치 섀넌 엔트로피가 최소인 칸(동률은 시드 난수) → 가중치 비례로 타일 선택
 *   전파(propagate): 큐 기반 아크 일관성(AC-3). 후보가 줄어든 칸의 이웃에서 지지받지 못하는 후보 제거
 *   모순(contradiction): 결정 스택을 되돌려 고른 타일을 금지(백트래킹). 스택 한도를 넘겨 잘린 시도는
 *     더 되돌릴 수 없으면 재시작, 스택이 잘리지 않았는데 비면 "해가 없음"(완전 탐색)으로 실패.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WFC = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DX = [0, 1, 0, -1];
  var DY = [-1, 0, 1, 0];
  var DIR_NAMES = ['위', '오른쪽', '아래', '왼쪽'];
  function opp(d) { return (d + 2) % 4; }

  function WFCError(message) {
    var e = new Error(message);
    e.name = 'WFCError';
    return e;
  }

  /** mulberry32 — 32비트 시드 결정적 난수 (0 이상 1 미만) */
  function mulberry32(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** 문자열/숫자 시드를 32비트 정수로 (FNV-1a). 정수 문자열은 그 값을 그대로 쓴다. */
  function normalizeSeed(seed) {
    if (typeof seed === 'number' && isFinite(seed)) return Math.floor(seed) >>> 0;
    var str = String(seed == null ? '' : seed).trim();
    if (/^\d{1,9}$/.test(str)) return parseInt(str, 10) >>> 0;
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }

  /** 소켓 배열을 시계 방향으로 r×90° 회전: 새 dir 쪽 소켓 = 원래 (dir - r) 쪽 소켓 */
  function rotateEdges(edges, r) {
    var out = [];
    for (var d = 0; d < 4; d++) out[d] = edges[(d - r + 4) % 4];
    return out;
  }

  /**
   * 타일셋 정의를 규칙으로 컴파일한다.
   * mode 'edges'    : tiles[i].edges = [N,E,S,W] 소켓(문자열). 마주 보는 소켓이 같으면 이웃 가능. rotations 1|2|4
   * mode 'neighbors': neighbors = { id: [허용 이웃 id …] } (방향 무관, 대칭으로 합침). rotations 는 1 이어야 함
   */
  function compile(def) {
    if (!def || typeof def !== 'object') throw WFCError('타일셋 정의가 객체가 아닙니다.');
    var mode = def.mode;
    if (mode !== 'edges' && mode !== 'neighbors') throw WFCError("타일셋 mode 는 'edges' 또는 'neighbors' 여야 합니다: " + mode);
    if (!Array.isArray(def.tiles) || def.tiles.length === 0) throw WFCError('타일셋에 타일이 하나도 없습니다.');
    var seen = {};
    var tiles = [];
    def.tiles.forEach(function (t, i) {
      if (!t || typeof t.id !== 'string' || !t.id) throw WFCError((i + 1) + '번째 타일에 id(문자열)가 없습니다.');
      if (seen[t.id]) throw WFCError('타일 id 가 중복됩니다: ' + t.id);
      seen[t.id] = true;
      var w = t.weight == null ? 1 : t.weight;
      if (typeof w !== 'number' || !(w > 0) || !isFinite(w)) throw WFCError('타일 "' + t.id + '" 의 가중치는 0 보다 큰 수여야 합니다: ' + t.weight);
      var rots = t.rotations == null ? 1 : t.rotations;
      if (rots !== 1 && rots !== 2 && rots !== 4) throw WFCError('타일 "' + t.id + '" 의 rotations 는 1, 2, 4 중 하나여야 합니다: ' + t.rotations);
      if (mode === 'edges') {
        if (!Array.isArray(t.edges) || t.edges.length !== 4) throw WFCError('타일 "' + t.id + '" 의 edges 는 [위, 오른쪽, 아래, 왼쪽] 소켓 4개여야 합니다.');
        t.edges.forEach(function (s) { if (typeof s !== 'string' || !s) throw WFCError('타일 "' + t.id + '" 의 소켓은 빈 문자열이 아닌 문자열이어야 합니다.'); });
        for (var r = 0; r < rots; r++) {
          tiles.push({ key: rots > 1 ? t.id + '@' + (r * 90) : t.id, base: t.id, rot: r, weight: w, edges: rotateEdges(t.edges, r), name: t.name || t.id });
        }
      } else {
        if (rots !== 1) throw WFCError('neighbors 방식에서는 회전을 쓸 수 없습니다: ' + t.id);
        tiles.push({ key: t.id, base: t.id, rot: 0, weight: w, edges: null, name: t.name || t.id });
      }
    });
    var T = tiles.length;
    var index = {};
    tiles.forEach(function (t, i) { index[t.key] = i; });
    var allowMask = [0, 1, 2, 3].map(function () { return new Uint8Array(T * T); });
    if (mode === 'edges') {
      for (var d = 0; d < 4; d++) {
        for (var a = 0; a < T; a++) {
          for (var b = 0; b < T; b++) {
            if (tiles[a].edges[d] === tiles[b].edges[opp(d)]) allowMask[d][a * T + b] = 1;
          }
        }
      }
    } else {
      var nb = def.neighbors;
      if (!nb || typeof nb !== 'object') throw WFCError('neighbors 방식에는 neighbors 목록이 필요합니다.');
      Object.keys(nb).forEach(function (id) {
        if (!(id in index)) throw WFCError('neighbors 에 없는 타일 id 가 있습니다: ' + id);
        if (!Array.isArray(nb[id])) throw WFCError('neighbors["' + id + '"] 는 배열이어야 합니다.');
        nb[id].forEach(function (other) {
          if (!(other in index)) throw WFCError('neighbors["' + id + '"] 에 없는 타일 id 가 있습니다: ' + other);
          var a = index[id], b = index[other];
          for (var d = 0; d < 4; d++) { allowMask[d][a * T + b] = 1; allowMask[d][b * T + a] = 1; }
        });
      });
    }
    var allow = [0, 1, 2, 3].map(function (d) {
      var lists = [];
      for (var a = 0; a < T; a++) {
        var l = [];
        for (var b = 0; b < T; b++) if (allowMask[d][a * T + b]) l.push(b);
        lists.push(l);
      }
      return lists;
    });
    return { name: def.name || '', mode: mode, T: T, tiles: tiles, index: index, allowMask: allowMask, allow: allow };
  }

  /**
   * 모델 생성. opts: { width, height, seed, pins:[{x,y,key}], maxSnapshots=64, maxAttempts=20, maxBacktracks }
   * 핀이 규칙상 불가능하면(전파 중 모순) WFCError 를 던진다.
   */
  function createModel(rules, opts) {
    opts = opts || {};
    var W = opts.width | 0, H = opts.height | 0;
    if (!(W >= 1 && H >= 1)) throw WFCError('격자 크기는 1 이상이어야 합니다: ' + opts.width + '×' + opts.height);
    var T = rules.T, N = W * H;
    var tiles = rules.tiles, allowMask = rules.allowMask;
    var weights = tiles.map(function (t) { return t.weight; });
    var wlogw = weights.map(function (w) { return w * Math.log(w); });
    var maxSnapshots = opts.maxSnapshots == null ? 64 : Math.max(1, opts.maxSnapshots | 0);
    var maxAttempts = opts.maxAttempts == null ? 20 : Math.max(1, opts.maxAttempts | 0);
    var maxBacktracks = opts.maxBacktracks == null ? Math.max(200, N * 4) : Math.max(1, opts.maxBacktracks | 0);
    var seed = normalizeSeed(opts.seed == null ? 1 : opts.seed);
    var rng = mulberry32(seed);

    var wave = new Uint8Array(N * T);
    var count = new Int32Array(N);
    var sumW = new Float64Array(N);
    var sumWlogW = new Float64Array(N);
    var inQueue = new Uint8Array(N);

    var m = {
      width: W, height: H, rules: rules, seed: seed,
      status: 'running', failReason: '',
      stats: { steps: 0, backtracks: 0, restarts: 0, propagations: 0, collapsed: 0 },
      lastCell: -1, lastEvent: '',
      pins: [],
      stack: [], truncated: false, attemptBacktracks: 0
    };

    function removeTile(c, t) {
      wave[c * T + t] = 0;
      count[c]--;
      sumW[c] -= weights[t];
      sumWlogW[c] -= wlogw[t];
    }

    function resetWave() {
      wave.fill(1);
      for (var c = 0; c < N; c++) {
        count[c] = T;
        var s = 0, sl = 0;
        for (var t = 0; t < T; t++) { s += weights[t]; sl += wlogw[t]; }
        sumW[c] = s; sumWlogW[c] = sl;
      }
    }

    /** 큐에 든 칸들로부터 아크 일관성 전파. 모순이면 false */
    function propagate(seeds) {
      inQueue.fill(0);
      var q = [];
      for (var i = 0; i < seeds.length; i++) { if (!inQueue[seeds[i]]) { q.push(seeds[i]); inQueue[seeds[i]] = 1; } }
      var qi = 0;
      while (qi < q.length) {
        var c = q[qi++]; inQueue[c] = 0;
        var cx = c % W, cy = (c / W) | 0;
        for (var d = 0; d < 4; d++) {
          var nx = cx + DX[d], ny = cy + DY[d];
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          var n = ny * W + nx;
          var mask = allowMask[d];
          var changed = false;
          for (var b = 0; b < T; b++) {
            if (!wave[n * T + b]) continue;
            var ok = false;
            for (var a = 0; a < T; a++) {
              if (wave[c * T + a] && mask[a * T + b]) { ok = true; break; }
            }
            if (!ok) { removeTile(n, b); changed = true; m.stats.propagations++; }
          }
          if (changed) {
            if (count[n] === 0) return false;
            if (!inQueue[n]) { q.push(n); inQueue[n] = 1; }
          }
        }
        if (q.length > 4096 && qi > 2048) { q = q.slice(qi); qi = 0; }
      }
      return true;
    }

    function restrictTo(c, t) {
      for (var k = 0; k < T; k++) if (k !== t && wave[c * T + k]) removeTile(c, k);
    }

    function snapshot() {
      return { wave: wave.slice(), count: count.slice(), sumW: sumW.slice(), sumWlogW: sumWlogW.slice() };
    }
    function restore(s) {
      wave.set(s.wave); count.set(s.count); sumW.set(s.sumW); sumWlogW.set(s.sumWlogW);
    }

    function entropy(c) {
      return Math.log(sumW[c]) - sumWlogW[c] / sumW[c];
    }

    var base = null; // 핀 반영 후 초기 상태

    function applyPins(pins) {
      resetWave();
      if (!propagate(allCells())) throw WFCError('타일셋 규칙으로는 이 크기의 격자를 채울 수 없습니다.');
      for (var i = 0; i < pins.length; i++) {
        var p = pins[i];
        var t = rules.index[p.key];
        if (t == null) throw WFCError('알 수 없는 타일입니다: ' + p.key);
        if (!(p.x >= 0 && p.y >= 0 && p.x < W && p.y < H)) throw WFCError('격자 밖 칸은 고정할 수 없습니다: (' + p.x + ',' + p.y + ')');
        var c = p.y * W + p.x;
        if (!wave[c * T + t]) throw WFCError('(' + p.x + ',' + p.y + ') 에 ' + tiles[t].name + '을(를) 고정할 수 없습니다: 다른 고정 타일과 규칙이 맞지 않습니다.');
        restrictTo(c, t);
        if (!propagate([c])) throw WFCError('(' + p.x + ',' + p.y + ') 에 ' + tiles[t].name + '을(를) 고정할 수 없습니다: 이웃 칸과 규칙이 맞지 않습니다.');
      }
    }

    function allCells() { var a = []; for (var c = 0; c < N; c++) a.push(c); return a; }

    function startAttempt() {
      restore(base);
      m.stack = [];
      m.truncated = false;
      m.attemptBacktracks = 0;
    }

    function finishIfDone() {
      for (var c = 0; c < N; c++) if (count[c] !== 1) return false;
      m.status = 'done';
      m.lastEvent = 'done';
      return true;
    }

    function restart(reason) {
      if (m.stats.restarts + 1 >= maxAttempts) {
        m.status = 'failed';
        m.failReason = '시도 한도(' + maxAttempts + '회)를 넘겼습니다: ' + reason;
        m.lastEvent = 'failed';
        return;
      }
      m.stats.restarts++;
      m.lastEvent = 'restart';
      startAttempt();
    }

    /** 모순 처리: 결정 스택을 되돌린다 */
    function backtrack() {
      for (;;) {
        if (m.stack.length === 0) {
          if (!m.truncated) {
            m.status = 'failed';
            m.failReason = '가능한 배치가 없습니다(모든 경우를 확인했습니다).';
            m.lastEvent = 'failed';
          } else {
            restart('되돌릴 기록이 더 없습니다');
          }
          return;
        }
        if (m.attemptBacktracks >= maxBacktracks) { restart('되돌리기 한도 초과'); return; }
        var f = m.stack.pop();
        restore(f.snap);
        m.stats.backtracks++;
        m.attemptBacktracks++;
        m.lastEvent = 'backtrack';
        m.lastCell = f.cell;
        removeTile(f.cell, f.tile);
        if (count[f.cell] > 0 && propagate([f.cell])) return;
      }
    }

    /** 최소 엔트로피 칸 선택 (동률은 난수). 미확정 칸이 없으면 -1 */
    function pickCell() {
      var best = Infinity, ties = [];
      for (var c = 0; c < N; c++) {
        if (count[c] <= 1) continue;
        var h = entropy(c);
        if (h < best - 1e-12) { best = h; ties = [c]; }
        else if (Math.abs(h - best) <= 1e-12) ties.push(c);
      }
      if (!ties.length) return -1;
      return ties[Math.floor(rng() * ties.length)];
    }

    function pickTile(c) {
      var r = rng() * sumW[c];
      var last = -1;
      for (var t = 0; t < T; t++) {
        if (!wave[c * T + t]) continue;
        last = t;
        r -= weights[t];
        if (r < 0) return t;
      }
      return last;
    }

    /** 한 단계: 관찰 1회 + 전파 (모순이면 되돌리기까지). 진행 상태를 반환 */
    m.step = function () {
      if (m.status !== 'running') return m.status;
      if (finishIfDone()) return m.status;
      var c = pickCell();
      var t = pickTile(c);
      m.stats.steps++;
      if (m.stack.length >= maxSnapshots) { m.stack.shift(); m.truncated = true; }
      m.stack.push({ snap: snapshot(), cell: c, tile: t });
      restrictTo(c, t);
      m.lastCell = c;
      m.lastEvent = 'collapse';
      if (!propagate([c])) backtrack();
      if (m.status === 'running') finishIfDone();
      return m.status;
    };

    /** 끝(완성/실패)까지 실행. maxSteps 로 단계 수 제한 가능 */
    m.run = function (maxSteps) {
      var limit = maxSteps == null ? Infinity : maxSteps;
      var n = 0;
      while (m.status === 'running' && n < limit) { m.step(); n++; }
      return m.status;
    };

    m.count = function (x, y) { return count[y * W + x]; };
    m.counts = function () { return count; };
    m.candidates = function (x, y) {
      var c = y * W + x, out = [];
      for (var t = 0; t < T; t++) if (wave[c * T + t]) out.push(t);
      return out;
    };
    m.entropyAt = function (x, y) { var c = y * W + x; return count[c] > 1 ? entropy(c) : 0; };
    /** 확정 타일 번호 배열(미확정 -1, 모순 -2) */
    m.getGrid = function () {
      var g = new Array(N);
      for (var c = 0; c < N; c++) {
        if (count[c] === 1) { for (var t = 0; t < T; t++) if (wave[c * T + t]) { g[c] = t; break; } }
        else g[c] = count[c] === 0 ? -2 : -1;
      }
      return g;
    };
    m.collapsedCount = function () { var k = 0; for (var c = 0; c < N; c++) if (count[c] === 1) k++; return k; };
    m.isPinned = function (x, y) { return m.pins.some(function (p) { return p.x === x && p.y === y; }); };
    m.toJSON = function () {
      var g = m.getGrid(), rows = [];
      for (var y = 0; y < H; y++) {
        var row = [];
        for (var x = 0; x < W; x++) { var t = g[y * W + x]; row.push(t >= 0 ? tiles[t].key : null); }
        rows.push(row);
      }
      return { tileset: rules.name, width: W, height: H, seed: seed, status: m.status, pins: m.pins.slice(), grid: rows };
    };

    m.pins = (opts.pins || []).map(function (p) { return { x: p.x, y: p.y, key: p.key }; });
    applyPins(m.pins);
    base = snapshot();
    startAttempt();
    finishIfDone();
    return m;
  }

  /** 완성 격자 검증: 모든 가로·세로 인접 쌍이 규칙을 지키는지. 미확정/모순 칸도 위반으로 보고 */
  function verify(rules, grid, W, H) {
    var T = rules.T, violations = [];
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var a = grid[y * W + x];
        if (!(a >= 0 && a < T)) { violations.push({ x: x, y: y, dir: -1, a: a, b: null, reason: '미확정 칸' }); continue; }
        for (var d = 1; d <= 2; d++) { // 오른쪽, 아래만 보면 모든 쌍을 한 번씩 검사
          var nx = x + DX[d], ny = y + DY[d];
          if (nx >= W || ny >= H) continue;
          var b = grid[ny * W + nx];
          if (!(b >= 0 && b < T)) continue;
          if (!rules.allowMask[d][a * T + b]) violations.push({ x: x, y: y, dir: d, a: a, b: b, reason: DIR_NAMES[d] + ' 이웃 불일치' });
        }
      }
    }
    return { ok: violations.length === 0, violations: violations };
  }

  return {
    compile: compile,
    createModel: createModel,
    verify: verify,
    mulberry32: mulberry32,
    normalizeSeed: normalizeSeed,
    rotateEdges: rotateEdges,
    WFCError: WFCError,
    DX: DX, DY: DY, DIR_NAMES: DIR_NAMES
  };
});
