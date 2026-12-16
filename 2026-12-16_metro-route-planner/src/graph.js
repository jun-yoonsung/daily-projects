'use strict';
// (역, 노선) 확장 그래프와 사전식 비용 다익스트라.
const { transferTime } = require('./network');

const key = (station, lineId) => `${station}|${lineId}`;

/**
 * 확장 그래프를 만든다. 정점 = "역|노선id".
 * 간선 kind: 'ride'(같은 노선 인접 역, 양방향) / 'transfer'(같은 역 다른 노선, 양방향)
 * avoid: 제외할 역 이름 집합(해당 역의 모든 정점 제거).
 */
function buildGraph(net, avoid = new Set()) {
  const adj = new Map();
  const nodes = [];
  const add = (u) => { if (!adj.has(u)) { adj.set(u, []); nodes.push(u); } };
  for (const l of net.lines) {
    for (const s of l.stations) if (!avoid.has(s)) add(key(s, l.id));
    const n = l.stations.length;
    const segs = l.loop ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = l.stations[i], b = l.stations[(i + 1) % n];
      if (avoid.has(a) || avoid.has(b)) continue;
      const w = l.times[i];
      adj.get(key(a, l.id)).push({ to: key(b, l.id), w, kind: 'ride', line: l.id, station: b });
      adj.get(key(b, l.id)).push({ to: key(a, l.id), w, kind: 'ride', line: l.id, station: a });
    }
  }
  for (const [s, ids] of net.stationLines) {
    if (avoid.has(s) || ids.length < 2) continue;
    const w = transferTime(net, s);
    for (const x of ids) for (const y of ids) {
      if (x !== y) adj.get(key(s, x)).push({ to: key(s, y), w, kind: 'transfer', line: y, station: s });
    }
  }
  return { adj, nodes };
}

/** 간선의 기본 비용 성분 [시간, 환승, 정거장]. */
const edgeParts = (e) => (e.kind === 'ride' ? [e.w, 0, 1] : [e.w, 1, 0]);

/** 기준별로 [시간, 환승, 정거장] 을 비교 순서 튜플로 재배열. */
const MODES = {
  time: { label: '최단 시간', order: [0, 1, 2] },
  transfers: { label: '최소 환승', order: [1, 0, 2] },
  stops: { label: '최소 정거장', order: [2, 0, 1] },
};

function toTuple(parts, mode) { return MODES[mode].order.map((i) => parts[i]); }

function cmp(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i] - 1e-9) return -1;
    if (a[i] > b[i] + 1e-9) return 1;
  }
  return 0;
}

class MinHeap {
  constructor(less) { this.a = []; this.less = less; }
  get size() { return this.a.length; }
  push(x) {
    const a = this.a; a.push(x);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(a[i], a[p])) break;
      [a[i], a[p]] = [a[p], a[i]]; i = p;
    }
  }
  pop() {
    const a = this.a; const top = a[0]; const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && this.less(a[l], a[m])) m = l;
        if (r < a.length && this.less(a[r], a[m])) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]]; i = m;
      }
    }
    return top;
  }
}

/**
 * 다중 출발 다익스트라. sources: 시작 정점 목록(비용 0).
 * 반환: { dist: Map(정점→[시간,환승,정거장]), prev: Map(정점→{from, edge}) }
 * stopAt(정점) 이 true 인 정점이 처음 확정되면 즉시 멈추고 그 정점을 target 으로 돌려준다.
 */
function dijkstra(graph, sources, mode = 'time', stopAt = null) {
  if (!MODES[mode]) throw new Error(`알 수 없는 기준: ${mode}`);
  const dist = new Map();
  const prev = new Map();
  const done = new Set();
  const heap = new MinHeap((x, y) => cmp(x.t, y.t) < 0);
  for (const s of sources) {
    if (!graph.adj.has(s)) continue;
    dist.set(s, [0, 0, 0]);
    heap.push({ u: s, t: [0, 0, 0] });
  }
  while (heap.size) {
    const { u, t } = heap.pop();
    if (done.has(u)) continue;
    if (cmp(t, toTuple(dist.get(u), mode)) !== 0) continue;
    done.add(u);
    if (stopAt && stopAt(u)) return { dist, prev, target: u, settled: done };
    const du = dist.get(u);
    for (const e of graph.adj.get(u)) {
      if (done.has(e.to)) continue;
      const p = edgeParts(e);
      const nd = [du[0] + p[0], du[1] + p[1], du[2] + p[2]];
      const old = dist.get(e.to);
      const nt = toTuple(nd, mode);
      if (!old || cmp(nt, toTuple(old, mode)) < 0) {
        dist.set(e.to, nd);
        prev.set(e.to, { from: u, edge: e });
        heap.push({ u: e.to, t: nt });
      }
    }
  }
  return { dist, prev, target: null, settled: done };
}

module.exports = { key, buildGraph, dijkstra, MODES, toTuple, cmp, edgeParts, MinHeap };
