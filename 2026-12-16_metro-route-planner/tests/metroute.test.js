'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const { loadNetwork, validateRaw, DataError, normalizeName, resolveStation, NameError, components } = require('../src/network');
const { buildGraph, key, MODES, toTuple, cmp, edgeParts } = require('../src/graph');
const { findRoute, reach, RouteInputError } = require('../src/route');
const { main } = require('../bin/metroute');

const ROOT = path.join(__dirname, '..');
process.chdir(ROOT);
const readJSON = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const garam = () => loadNetwork(readJSON('data/garam.json'));
const tiny = () => loadNetwork(readJSON('tests/fixtures/tiny.json'));
const run = (...args) => main(args);

// 시드 고정 난수 (mulberry32)
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ── F1 ──
test('data: 기본 데이터 로드', () => {
  const net = garam();
  assert.ok(net.lines.length >= 5, `노선 ${net.lines.length}`);
  assert.ok(net.stations.length >= 30, `역 ${net.stations.length}`);
  assert.equal(components(net).length, 1);
});

test('data: 검증 오류 목록', () => {
  const errs = validateRaw(readJSON('tests/fixtures/bad.json'));
  const has = (re) => assert.ok(errs.some((e) => re.test(e)), `기대한 오류 없음: ${re}\n${errs.join('\n')}`);
  has(/A선.*구간 시간 3개가 필요하지만 2개/);
  has(/B선.*구간 2\(역5→역6\).*양수/);
  has(/C선.*역7.*두 번/);
  has(/D선.*2개 이상/);
  has(/노선 id 'A' 가 중복/);
  has(/없는역.*어느 노선에도 없습니다/);
  assert.ok(errs.length >= 6);
  assert.throws(() => loadNetwork(readJSON('tests/fixtures/bad.json')), (e) => e instanceof DataError && e.errors.length === errs.length);
  // 순환선 구간 수
  const loopBad = { lines: [{ id: 'O', stations: ['a', 'b', 'c'], times: [1, 1], loop: true }] };
  assert.ok(validateRaw(loopBad).some((e) => /순환.*3개가 필요/.test(e)));
});

// ── F2 ──
test('graph: 정점·간선 수', () => {
  const net = loadNetwork({ defaultTransfer: 4, transfers: { X: 2 }, lines: [
    { id: '1', stations: ['a', 'X', 'b'], times: [1, 1] },
    { id: '2', stations: ['c', 'X', 'd', 'e'], times: [1, 1, 1] },
  ] });
  const g = buildGraph(net);
  assert.equal(g.nodes.length, 3 + 4);
  let rides = 0; const tr = [];
  for (const [u, es] of g.adj) for (const e of es) { if (e.kind === 'ride') rides++; else tr.push([u, e.to, e.w]); }
  assert.equal(rides, 2 * (2 + 3));
  assert.deepEqual(tr.sort(), [['X|1', 'X|2', 2], ['X|2', 'X|1', 2]]);
  const net2 = loadNetwork({ defaultTransfer: 4, lines: [
    { id: '1', stations: ['a', 'X'], times: [1] }, { id: '2', stations: ['X', 'b'], times: [1] }] });
  const w = buildGraph(net2).adj.get('X|1').find((e) => e.kind === 'transfer').w;
  assert.equal(w, 4, '기본 환승 시간');
});

test('graph: 순환선', () => {
  const net = loadNetwork({ lines: [{ id: 'O', name: '순환', loop: true, stations: ['a', 'b', 'c', 'd', 'e'], times: [5, 5, 5, 5, 1] }] });
  const g = buildGraph(net);
  assert.ok(g.adj.get('e|O').some((e) => e.to === 'a|O' && e.w === 1));
  const r = findRoute(net, 'a', 'd');
  assert.equal(r.totalMinutes, 6);
  assert.deepEqual(r.path, ['a', 'e', 'd']);
  assert.equal(r.legs[0].direction, 'e', '순환선 방면은 다음 역');
});

// ── F3 ──
test('route: 기준별 손계산', () => {
  const net = tiny();
  const t = findRoute(net, 'P', 'T', { mode: 'time' });
  assert.equal(t.totalMinutes, 2.5); assert.equal(t.transfers, 1); assert.equal(t.stops, 3);
  assert.deepEqual(t.path, ['P', 'U', 'W', 'T']);
  assert.deepEqual(t.legs.map((l) => l.line), ['L2', 'L3']);
  const x = findRoute(net, 'P', 'T', { mode: 'transfers' });
  assert.equal(x.transfers, 0); assert.equal(x.totalMinutes, 4); assert.deepEqual(x.path, ['P', 'Q', 'R', 'S', 'T']);
  const s = findRoute(net, 'P', 'T', { mode: 'stops' });
  assert.equal(s.stops, 2); assert.equal(s.totalMinutes, 10); assert.deepEqual(s.path, ['P', 'V', 'T']);
  assert.throws(() => findRoute(net, 'P', 'T', { mode: 'fast' }), RouteInputError);
});

function randomNet(r) {
  const pool = 5 + Math.floor(r() * 6);
  const names = Array.from({ length: pool }, (_, i) => `s${i}`);
  const nLines = 2 + Math.floor(r() * 3);
  const lines = [];
  const used = new Set();
  for (let li = 0; li < nLines; li++) {
    const k = 2 + Math.floor(r() * 4);
    const shuffled = names.slice().sort(() => r() - 0.5).slice(0, k);
    const loop = k >= 3 && r() < 0.3;
    const times = Array.from({ length: loop ? k : k - 1 }, () => 1 + Math.floor(r() * 5));
    shuffled.forEach((s) => used.add(s));
    lines.push({ id: `L${li}`, loop, stations: shuffled, times });
  }
  const transfers = {};
  for (const s of used) if (r() < 0.5) transfers[s] = 1 + Math.floor(r() * 4);
  return loadNetwork({ defaultTransfer: 1 + Math.floor(r() * 4), transfers, lines });
}

function floyd(g, mode) {
  const idx = new Map(g.nodes.map((n, i) => [n, i]));
  const N = g.nodes.length;
  const INF = null;
  const D = Array.from({ length: N }, (_, i) => Array.from({ length: N }, (_, j) => (i === j ? [0, 0, 0] : INF)));
  const better = (a, b) => b === INF || cmp(toTuple(a, mode), toTuple(b, mode)) < 0;
  for (const [u, es] of g.adj) for (const e of es) {
    const p = edgeParts(e); const i = idx.get(u), j = idx.get(e.to);
    if (better(p, D[i][j])) D[i][j] = p;
  }
  for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) {
    if (D[i][k] === INF) continue;
    for (let j = 0; j < N; j++) {
      if (D[k][j] === INF) continue;
      const c = [D[i][k][0] + D[k][j][0], D[i][k][1] + D[k][j][1], D[i][k][2] + D[k][j][2]];
      if (better(c, D[i][j])) D[i][j] = c;
    }
  }
  return { D, idx, better };
}

test('random: Floyd 대조', () => {
  const r = rng(20261216);
  let checked = 0, unreachable = 0;
  for (let n = 0; n < 200; n++) {
    const net = randomNet(r);
    const g = buildGraph(net);
    for (const mode of Object.keys(MODES)) {
      const { D, idx, better } = floyd(g, mode);
      for (let q = 0; q < 4; q++) {
        const a = net.stations[Math.floor(r() * net.stations.length)];
        const b = net.stations[Math.floor(r() * net.stations.length)];
        let best = null;
        for (const la of net.stationLines.get(a)) for (const lb of net.stationLines.get(b)) {
          const d = a === b ? [0, 0, 0] : D[idx.get(key(a, la))][idx.get(key(b, lb))];
          if (d && better(d, best)) best = d;
        }
        const route = findRoute(net, a, b, { mode });
        if (!best) { assert.equal(route.found, false); unreachable++; continue; }
        assert.equal(route.found, true);
        const got = [route.totalMinutes, route.transfers, route.stops];
        assert.deepEqual(toTuple(got, mode), toTuple(best, mode), `망 ${n} ${mode} ${a}→${b}`);
        // 경로 자체의 비용 재계산
        const legSum = route.legs.reduce((s, l) => s + l.minutes, 0) + route.transferSteps.reduce((s, t) => s + t.minutes, 0);
        assert.equal(legSum, route.totalMinutes);
        let walk = 0;
        for (const leg of route.legs) {
          const line = net.lineById.get(leg.line);
          for (let i = 1; i < leg.stations.length; i++) {
            const x = line.stations.indexOf(leg.stations[i - 1]), y = line.stations.indexOf(leg.stations[i]);
            const L = line.stations.length;
            let w;
            if (Math.abs(x - y) === 1) w = line.times[Math.min(x, y)];
            else { assert.ok(line.loop && Math.abs(x - y) === L - 1, '인접하지 않은 역'); w = line.times[L - 1]; }
            walk += w;
          }
        }
        assert.equal(walk + route.transferSteps.reduce((s, t) => s + t.minutes, 0), route.totalMinutes);
        checked++;
      }
    }
  }
  assert.ok(checked > 1500, `확인 ${checked}`);
  assert.ok(unreachable > 0, '끊긴 쌍도 일부 확인');
});

test('route: 같은 역', () => {
  const r = findRoute(garam(), '시청', '시청역', { depart: '10:00' });
  assert.equal(r.found, true); assert.equal(r.totalMinutes, 0); assert.equal(r.transfers, 0); assert.deepEqual(r.legs, []);
  assert.equal(r.arrive, '10:00');
  const c = run('route', '시청', '시청');
  assert.equal(c.code, 0); assert.match(c.out.join('\n'), /이미 도착/);
});

// ── F4 ──
test('cli: route 텍스트', () => {
  const c = run('route', '강변', '시청');
  assert.equal(c.code, 0);
  const t = c.out.join('\n');
  assert.match(t, /강변 → 시청/);
  assert.match(t, /■ 1호선 강변 → 중앙광장 {2}\(2정거장, 5분, 해돋이 방면\)/);
  assert.match(t, /⇄ 중앙광장 환승 3분 {2}1호선 → 2호선/);
  assert.match(t, /총 10분 · 환승 1회 · 3정거장/);
  const legMins = [...t.matchAll(/정거장, (\d+)분/g)].reduce((s, m) => s + +m[1], 0);
  const trMins = [...t.matchAll(/환승 (\d+)분/g)].reduce((s, m) => s + +m[1], 0);
  assert.equal(legMins + trMins, 10);
  const x = run('route', '나루터', '숲마을', '--mode', 'transfers').out.join('\n');
  assert.match(x, /기준: 최소 환승/);
  assert.match(x, /최단 시간 기준이면 13분 · 환승 2회/);
});

// ── F5 ──
test('cli: depart', () => {
  const c = run('route', '버들골', '등대', '--depart', '23:50');
  assert.equal(c.code, 0);
  const t = c.out.join('\n');
  assert.match(t, /^ 23:50 /m);
  const total = +/총 (\d+)분/.exec(t)[1];
  assert.ok(total >= 20);
  const arrive = (23 * 60 + 50 + total) - 1440;
  const hh = String(Math.floor(arrive / 60)).padStart(2, '0'), mm = String(arrive % 60).padStart(2, '0');
  assert.match(t, new RegExp(`${hh}:${mm} \\(\\+1\\)\\s+도착`));
  assert.equal(run('route', '강변', '시청', '--depart', '25:00').code, 2);
  assert.equal(run('route', '강변', '시청', '--depart', '8시').code, 2);
});

// ── F6 ──
test('names: 정규화', () => {
  const net = garam();
  assert.equal(normalizeName(' 시 청 역 '), '시청');
  assert.equal(resolveStation(net, '시청역'), '시청');
  assert.equal(resolveStation(net, ' 시청 '), '시청');
  assert.equal(normalizeName('역'), '역');
});

test('cli: 모르는 역', () => {
  const c = run('route', '강변', '시정');
  assert.equal(c.code, 2);
  assert.match(c.err.join('\n'), /역 '시정'을\(를\) 찾을 수 없습니다\. 혹시: 시청/);
  assert.throws(() => resolveStation(garam(), '우주정거장'), (e) => e instanceof NameError);
  assert.equal(run('info', '없는곳').code, 2);
});

// ── F7 ──
test('route: 우회', () => {
  const net = garam();
  const base = findRoute(net, '강변', '시청');
  assert.ok(base.path.includes('중앙광장'));
  const r = findRoute(net, '강변', '시청', { avoid: '중앙광장' });
  assert.equal(r.found, true);
  assert.ok(!r.path.includes('중앙광장'));
  assert.ok(!r.transferSteps.some((t) => t.station === '중앙광장'));
  assert.ok(r.totalMinutes >= base.totalMinutes);
  // 무작위 쌍에서도 avoid 역이 경로에 절대 나오지 않음
  const rand = rng(7);
  for (let i = 0; i < 300; i++) {
    const pick = () => net.stations[Math.floor(rand() * net.stations.length)];
    const a = pick(), b = pick(), v = pick();
    if (v === a || v === b) continue;
    const rr = findRoute(net, a, b, { avoid: [v] });
    if (rr.found) assert.ok(!rr.path.includes(v));
    const r0 = findRoute(net, a, b);
    if (rr.found) assert.ok(rr.totalMinutes >= r0.totalMinutes);
  }
});

test('cli: 우회 오류·경로 없음', () => {
  const a = run('route', '강변', '시청', '--avoid', '강변');
  assert.equal(a.code, 2); assert.match(a.err.join('\n'), /우회할 수 없습니다/);
  const b = run('route', '천문대', '바닷가', '--avoid', '과학단지,연구소');
  assert.equal(b.code, 1); assert.match(b.out.join('\n'), /경로 없음/);
  const c = run('--data', 'tests/fixtures/disconnected.json', 'route', '가', '마');
  assert.equal(c.code, 1);
  const d = run('route', '강변', '시청', '--avoid', '없는역이름');
  assert.equal(d.code, 2);
});

// ── F8 ──
test('cli: json', () => {
  const c = run('route', '나루터', '숲마을', '--json', '--depart', '07:00');
  assert.equal(c.code, 0);
  const j = JSON.parse(c.out.join('\n'));
  for (const k of ['totalMinutes', 'transfers', 'stops', 'legs', 'transferSteps', 'mode']) assert.ok(k in j, k);
  assert.equal(j.mode, 'time');
  const sum = j.legs.reduce((s, l) => s + l.minutes, 0) + j.transferSteps.reduce((s, t) => s + t.minutes, 0);
  assert.equal(sum, j.totalMinutes);
  assert.equal(j.depart, '07:00');
  const nf = JSON.parse(run('route', '천문대', '바닷가', '--avoid', '과학단지,연구소', '--json').out.join('\n'));
  assert.equal(nf.found, false);
  for (const cmd of [['lines'], ['stations'], ['info', '서문'], ['reach', '서문', '--within', '5']]) {
    const r = run(...cmd, '--json');
    assert.equal(r.code, 0); JSON.parse(r.out.join('\n'));
  }
});

// ── F9 ──
test('cli: 조회 명령', () => {
  const l = run('lines').out.join('\n');
  assert.match(l, /가람시 노선 6개 · 역 30개/);
  assert.match(l, /2호선\s+8\s+순환\s+23분\(한 바퀴\)/);
  const s = run('stations', '--line', '2');
  assert.equal(s.code, 0);
  const order = s.out.slice(1, 9).map((x) => x.trim().split(/\s+/)[1]);
  assert.deepEqual(order, ['중앙광장', '시청', '대학로', '공원입구', '동문', '조선소', '항구', '서문']);
  assert.equal(run('stations', '--line', '공항선').code, 0);
  assert.equal(run('stations', '--line', '9').code, 2);
  const i = run('info', '중앙광장').out.join('\n');
  assert.match(i, /환승 시간 3분/);
  assert.match(i, /1호선\s+나루터\(2분\) ↔ 박물관\(3분\)/);
  assert.match(i, /2호선\s+서문\(3분\) ↔ 시청\(2분\)/);
  assert.match(run('info', '버들골').out.join('\n'), /\(종점\) ↔ 강변\(3분\)/);
  assert.equal(run('stations').out.length, 31);
});

// ── F12 ──
test('cli: --data', () => {
  const c = run('--data', 'tests/fixtures/tiny.json', 'route', 'P', 'T', '--json');
  assert.equal(c.code, 0);
  assert.equal(JSON.parse(c.out.join('\n')).totalMinutes, 2.5);
  const nf = run('--data', 'tests/fixtures/none.json', 'lines');
  assert.equal(nf.code, 1); assert.match(nf.err.join('\n'), /읽을 수 없습니다/);
  const tmp = path.join(require('os').tmpdir(), `metroute-broken-${process.pid}.json`);
  fs.writeFileSync(tmp, '{ "lines": [ ');
  const br = run('--data', tmp, 'lines');
  fs.unlinkSync(tmp);
  assert.equal(br.code, 1); assert.match(br.err.join('\n'), /JSON 형식이 잘못/);
  const bad = run('--data', 'tests/fixtures/bad.json', 'lines');
  assert.equal(bad.code, 1); assert.match(bad.err.join('\n'), /노선 데이터 오류/);
});

// ── F10 ──
test('cli: reach', () => {
  const net = garam();
  const c = run('reach', '시청', '--within', '10');
  assert.equal(c.code, 0);
  const rows = c.out.slice(1).map((x) => { const m = /^\s*(\d+)분\s+(\S+)/.exec(x); return [+m[1], m[2]]; });
  assert.deepEqual(rows[0], [0, '시청']);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i][0] >= rows[i - 1][0], '시간순');
  for (const [m, s] of rows) { assert.ok(m <= 10); assert.equal(findRoute(net, '시청', s).totalMinutes, m, s); }
  const inside = new Set(rows.map((r) => r[1]));
  for (const s of net.stations) if (!inside.has(s)) assert.ok(findRoute(net, '시청', s).totalMinutes > 10, s);
  assert.equal(run('reach', '시청').code, 2);
  assert.equal(run('reach', '시청', '--within', '-3').code, 2);
  assert.equal(reach(net, '시청', 0).length, 1);
});

// ── F11 ──
test('cli: validate', () => {
  const ok = run('validate');
  assert.equal(ok.code, 0); assert.match(ok.out.join('\n'), /문제 없음.*모두 연결됨/);
  const dc = run('validate', 'tests/fixtures/disconnected.json');
  assert.equal(dc.code, 1);
  const t = dc.out.join('\n');
  assert.match(t, /2개 묶음/); assert.match(t, /가, 나, 다/); assert.match(t, /라, 마/);
  const bad = run('validate', 'tests/fixtures/bad.json');
  assert.equal(bad.code, 1); assert.match(bad.out.join('\n'), /문제 6건/);
});

test('cli: 사용법 오류·종료 코드(실제 프로세스)', () => {
  assert.equal(run('fly').code, 2);
  assert.equal(run('route', '강변').code, 2);
  assert.equal(run('route', '강변', '시청', '--mode', 'fast').code, 2);
  assert.equal(run('route', '강변', '시청', '--bogus').code, 2);
  assert.equal(run('--help').code, 0);
  const p = spawnSync(process.execPath, [path.join(ROOT, 'bin/metroute.js'), 'route', '강변', '시정'], { encoding: 'utf8' });
  assert.equal(p.status, 2); assert.match(p.stderr, /혹시: 시청/);
  const q = spawnSync(process.execPath, [path.join(ROOT, 'bin/metroute.js'), 'route', '강변', '시청'], { encoding: 'utf8' });
  assert.equal(q.status, 0); assert.ok(!q.stdout.includes('\x1b['), '파이프 출력엔 색 없음');
});

// ── 문서 ──
test('docs: storyboard', () => {
  const html = fs.readFileSync(path.join(ROOT, 'storyboard.html'), 'utf8');
  assert.ok(!/<script[^>]*\ssrc=/i.test(html)); assert.ok(!/<link[^>]*href=/i.test(html)); assert.ok(!/https?:\/\//i.test(html));
  const voids = new Set(['meta', 'br', 'img', 'hr', 'input', 'link', 'path', 'circle', 'line', 'rect']);
  const stack = [];
  const body = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<!DOCTYPE[^>]*>/i, '').replace(/<style[\s\S]*?<\/style>/i, '<style></style>');
  for (const m of body.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g)) {
    const [, close, name, , self] = m; const n = name.toLowerCase();
    if (self || (voids.has(n) && !close)) continue;
    if (close) { assert.equal(stack.pop(), n, `닫는 태그 불일치: ${n}`); } else stack.push(n);
  }
  assert.deepEqual(stack, []);
  assert.equal((html.match(/class="scene"/g) || []).length, 7);
});
