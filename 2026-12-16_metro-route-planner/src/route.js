'use strict';
// 경로 탐색 결과를 노선 구간(leg) 단위 안내로 묶고, 출발 시각·도달권을 계산한다.
const { resolveStation, NameError } = require('./network');
const { key, buildGraph, dijkstra, MODES } = require('./graph');

class RouteInputError extends Error {
  constructor(m) { super(m); this.name = 'RouteInputError'; }
}

/** "HH:MM" → 분. 잘못되면 RouteInputError. */
function parseClock(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s).trim());
  if (!m || +m[1] > 23 || +m[2] > 59) throw new RouteInputError(`출발 시각 형식이 잘못되었습니다: '${s}' (HH:MM, 00:00~23:59)`);
  return +m[1] * 60 + +m[2];
}

/** 분 → "HH:MM" (+일수). */
function formatClock(min) {
  const total = Math.round(min);
  const day = Math.floor(total / 1440);
  const r = total - day * 1440;
  const hh = String(Math.floor(r / 60)).padStart(2, '0');
  const mm = String(r % 60).padStart(2, '0');
  return `${hh}:${mm}${day > 0 ? ` (+${day})` : ''}`;
}

/** 노선 구간의 진행 방향 표시 이름. */
function directionOf(line, fromStation, nextStation) {
  const i = line.stations.indexOf(fromStation);
  const j = line.stations.indexOf(nextStation);
  if (line.loop) return nextStation;
  return j > i ? line.stations[line.stations.length - 1] : line.stations[0];
}

/** 정점 경로(+사용 간선)를 legs/transferSteps 로 묶는다. */
function itinerary(net, nodePath, edges) {
  const legs = [];
  const transferSteps = [];
  let cur = null;
  const [startStation, startLine] = nodePath[0].split('|');
  let curStation = startStation, curLine = startLine;
  for (const e of edges) {
    if (e.kind === 'ride') {
      if (!cur) {
        const line = net.lineById.get(curLine);
        cur = { line: line.id, lineName: line.name, color: line.color, from: curStation, to: e.station,
          stations: [curStation, e.station], minutes: e.w, direction: directionOf(line, curStation, e.station) };
      } else {
        cur.stations.push(e.station); cur.to = e.station; cur.minutes += e.w;
      }
      curStation = e.station;
    } else {
      if (cur) { legs.push(cur); cur = null; }
      transferSteps.push({ station: e.station, fromLine: curLine, toLine: e.line, minutes: e.w,
        fromLineName: net.lineById.get(curLine).name, toLineName: net.lineById.get(e.line).name, afterLeg: legs.length });
      curLine = e.line;
    }
  }
  if (cur) legs.push(cur);
  for (const l of legs) l.stops = l.stations.length - 1;
  return { legs, transferSteps };
}

/** 앞/뒤의 무의미한 환승(출발역·도착역에서의 환승)은 다중 출발/도착으로 생기지 않지만, 안전하게 제거. */
function trimEnds(nodePath, edges) {
  while (edges.length && edges[0].kind === 'transfer') { edges.shift(); nodePath.shift(); }
  while (edges.length && edges[edges.length - 1].kind === 'transfer') { edges.pop(); nodePath.pop(); }
}

function parseAvoid(net, avoid) {
  const set = new Set();
  const list = Array.isArray(avoid) ? avoid : String(avoid || '').split(',');
  for (const raw of list) {
    if (!String(raw).trim()) continue;
    set.add(resolveStation(net, raw));
  }
  return set;
}

/**
 * 두 역 사이 최적 경로.
 * opts: { mode: 'time'|'transfers'|'stops', avoid: 역 목록 또는 "a,b", depart: "HH:MM" }
 * 반환: 경로 객체 또는 경로가 없으면 { found:false, ... }
 */
function findRoute(net, fromName, toName, opts = {}) {
  const mode = opts.mode || 'time';
  if (!MODES[mode]) throw new RouteInputError(`기준은 time, transfers, stops 중 하나여야 합니다: '${mode}'`);
  const from = resolveStation(net, fromName);
  const to = resolveStation(net, toName);
  const avoid = parseAvoid(net, opts.avoid);
  for (const s of [from, to]) {
    if (avoid.has(s)) throw new RouteInputError(`출발역/도착역 '${s}' 은(는) 우회할 수 없습니다.`);
  }
  const departMin = opts.depart !== undefined && opts.depart !== null ? parseClock(opts.depart) : null;
  const base = { from, to, mode, modeLabel: MODES[mode].label, avoid: [...avoid] };
  if (from === to) {
    return { ...base, found: true, totalMinutes: 0, transfers: 0, stops: 0, legs: [], transferSteps: [], path: [from],
      ...(departMin !== null ? { depart: formatClock(departMin), arrive: formatClock(departMin) } : {}) };
  }
  const graph = buildGraph(net, avoid);
  const sources = net.stationLines.get(from).map((l) => key(from, l));
  const targets = new Set(net.stationLines.get(to).map((l) => key(to, l)));
  const res = dijkstra(graph, sources, mode, (u) => targets.has(u));
  if (!res.target) return { ...base, found: false };
  const nodePath = [res.target];
  const edges = [];
  let u = res.target;
  while (res.prev.has(u)) {
    const p = res.prev.get(u);
    edges.push(p.edge); nodePath.push(p.from); u = p.from;
  }
  nodePath.reverse(); edges.reverse();
  trimEnds(nodePath, edges);
  const { legs, transferSteps } = itinerary(net, nodePath, edges);
  const totalMinutes = edges.reduce((s, e) => s + e.w, 0);
  const out = {
    ...base, found: true, totalMinutes,
    transfers: transferSteps.length,
    stops: legs.reduce((s, l) => s + l.stops, 0),
    legs, transferSteps,
    path: [from, ...edges.filter((e) => e.kind === 'ride').map((e) => e.station)],
    nodes: nodePath,
  };
  if (departMin !== null) applyClock(out, departMin);
  return out;
}

/** 구간·환승마다 시각을 붙인다. */
function applyClock(route, departMin) {
  let t = departMin;
  let ti = 0;
  const steps = route.transferSteps;
  route.legs.forEach((leg, i) => {
    while (ti < steps.length && steps[ti].afterLeg === i) {
      steps[ti].depart = formatClock(t); t += steps[ti].minutes; steps[ti].arrive = formatClock(t); ti++;
    }
    leg.depart = formatClock(t); t += leg.minutes; leg.arrive = formatClock(t);
  });
  while (ti < steps.length) { steps[ti].depart = formatClock(t); t += steps[ti].minutes; steps[ti].arrive = formatClock(t); ti++; }
  route.depart = formatClock(departMin);
  route.arrive = formatClock(t);
}

/** 한 역에서 within 분 이내에 닿는 역 목록(최단 시간 기준). */
function reach(net, fromName, within, opts = {}) {
  if (!(typeof within === 'number' && Number.isFinite(within) && within >= 0)) {
    throw new RouteInputError(`--within 은 0 이상의 수여야 합니다: '${within}'`);
  }
  const from = resolveStation(net, fromName);
  const avoid = parseAvoid(net, opts.avoid);
  if (avoid.has(from)) throw new RouteInputError(`출발역 '${from}' 은(는) 우회할 수 없습니다.`);
  const graph = buildGraph(net, avoid);
  const sources = net.stationLines.get(from).map((l) => key(from, l));
  const { dist } = dijkstra(graph, sources, 'time');
  const best = new Map();
  for (const [node, d] of dist) {
    const [s, line] = node.split('|');
    const b = best.get(s);
    if (!b || d[0] < b.minutes || (d[0] === b.minutes && d[1] < b.transfers)) best.set(s, { station: s, minutes: d[0], transfers: d[1], line });
  }
  return [...best.values()]
    .filter((x) => x.minutes <= within + 1e-9)
    .map((x) => ({ ...x, lineName: net.lineById.get(x.line).name }))
    .sort((a, b) => a.minutes - b.minutes || a.transfers - b.transfers || a.station.localeCompare(b.station, 'ko'));
}

module.exports = { findRoute, reach, parseClock, formatClock, RouteInputError, NameError, itinerary };
