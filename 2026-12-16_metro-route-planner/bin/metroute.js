#!/usr/bin/env node
'use strict';
// metroute — 지하철 최단 경로 탐색기 CLI
const fs = require('fs');
const path = require('path');
const { loadNetwork, validateRaw, DataError, NameError, resolveStation, resolveLine, transferTime, components } = require('../src/network');
const { findRoute, reach, RouteInputError } = require('../src/route');
const { MODES } = require('../src/graph');

const DEFAULT_DATA = path.join(__dirname, '..', 'data', 'garam.json');

const HELP = `metroute — 지하철 최단 경로 탐색기 (가상 도시 가람시 노선 내장)

사용법:
  metroute route <출발역> <도착역> [--mode time|transfers|stops] [--avoid 역,역] [--depart HH:MM] [--json]
  metroute reach <역> --within <분> [--avoid 역,역] [--json]
  metroute lines [--json]
  metroute stations [--line <노선>] [--json]
  metroute info <역> [--json]
  metroute validate [파일]

공통 옵션:
  --data <파일>   다른 노선 JSON 사용(기본: data/garam.json)
  --json          JSON 으로 출력
  --no-color      색 끄기(파이프로 보낼 때는 자동으로 꺼짐)
  -h, --help      도움말

종료 코드: 0 성공 · 1 경로 없음/데이터 문제 · 2 사용법·역 이름 오류`;

class UsageError extends Error {}

function parseArgs(argv) {
  const opts = { _: [] };
  const valued = new Set(['--data', '--mode', '--avoid', '--depart', '--within', '--line']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--no-color') opts.noColor = true;
    else if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const name = eq >= 0 ? a.slice(0, eq) : a;
      if (!valued.has(name)) throw new UsageError(`알 수 없는 옵션: ${name}`);
      let v;
      if (eq >= 0) v = a.slice(eq + 1);
      else { v = argv[++i]; if (v === undefined) throw new UsageError(`${name} 에 값이 필요합니다.`); }
      opts[name.slice(2)] = v;
    } else opts._.push(a);
  }
  return opts;
}

// ── 출력 도우미 ──────────────────────────────────────────
function charWidth(ch) {
  const c = ch.codePointAt(0);
  return (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) ||
    (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xff60) ? 2 : 1;
}
const width = (s) => [...String(s)].reduce((w, ch) => w + charWidth(ch), 0);
const pad = (s, n) => String(s) + ' '.repeat(Math.max(0, n - width(s)));
const padL = (s, n) => ' '.repeat(Math.max(0, n - width(s))) + String(s);

function makeColor(enabled) {
  const hex = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return [136, 136, 136]; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  return {
    line: (l, text) => (enabled ? `\x1b[38;2;${hex(l.color).join(';')}m■\x1b[0m ${text}` : `■ ${text}`),
    bold: (s) => (enabled ? `\x1b[1m${s}\x1b[0m` : s),
    ok: (s) => (enabled ? `\x1b[32m${s}\x1b[0m` : s),
    bad: (s) => (enabled ? `\x1b[31m${s}\x1b[0m` : s),
    dim: (s) => (enabled ? `\x1b[2m${s}\x1b[0m` : s),
  };
}

function readNetwork(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
    throw new DataError([`노선 데이터 파일을 읽을 수 없습니다: ${file} (${e.code || e.message})`]);
  }
  let raw;
  try { raw = JSON.parse(text); } catch (e) {
    throw new DataError([`JSON 형식이 잘못되었습니다: ${file} (${e.message})`]);
  }
  return { raw, net: null, load: () => loadNetwork(raw) };
}

function lineTotal(l) { return l.times.reduce((a, b) => a + b, 0); }

// ── 명령 ────────────────────────────────────────────────
function cmdLines(net, o, out, C) {
  if (o.json) return out(JSON.stringify({ city: net.city, lines: net.lines.map((l) => ({ id: l.id, name: l.name, color: l.color, loop: l.loop, stations: l.stations.length, totalMinutes: lineTotal(l) })) }, null, 2)), 0;
  out(`${net.city} 노선 ${net.lines.length}개 · 역 ${net.stations.length}개`);
  out(` ${pad('노선', 10)} ${padL('역 수', 5)}  ${pad('형태', 6)} 전 구간`);
  for (const l of net.lines) {
    out(` ${pad(C.line(l, l.name), 10 + (C.line(l, '').length - 2))} ${padL(l.stations.length, 5)}  ${pad(l.loop ? '순환' : '직선', 6)} ${lineTotal(l)}분${l.loop ? '(한 바퀴)' : ''}`);
    out(C.dim(`   ${l.stations.join(' - ')}${l.loop ? ` - (${l.stations[0]})` : ''}`));
  }
  return 0;
}

function cmdStations(net, o, out, C) {
  if (o.line !== undefined) {
    const l = resolveLine(net, o.line);
    if (o.json) return out(JSON.stringify({ line: l.id, name: l.name, loop: l.loop, stations: l.stations.map((s, i) => ({ station: s, fromStart: l.times.slice(0, i).reduce((a, b) => a + b, 0), lines: net.stationLines.get(s) })) }, null, 2)), 0;
    out(`${C.line(l, l.name)} — 역 ${l.stations.length}개${l.loop ? ' (순환)' : ''}`);
    let t = 0;
    l.stations.forEach((s, i) => {
      const others = net.stationLines.get(s).filter((x) => x !== l.id).map((x) => net.lineById.get(x).name);
      out(` ${padL(t, 3)}분  ${pad(s, 10)}${others.length ? C.dim(`환승: ${others.join(', ')}`) : ''}`);
      t += l.times[i] || 0;
    });
    if (l.loop) out(C.dim(` ${padL(t, 3)}분  (→ ${l.stations[0]} 한 바퀴)`));
    return 0;
  }
  const list = [...net.stations].sort((a, b) => a.localeCompare(b, 'ko'));
  if (o.json) return out(JSON.stringify(list.map((s) => ({ station: s, lines: net.stationLines.get(s) })), null, 2)), 0;
  out(`역 ${list.length}개 (가나다순)`);
  for (const s of list) out(` ${pad(s, 10)} ${net.stationLines.get(s).map((x) => net.lineById.get(x).name).join(', ')}`);
  return 0;
}

function neighbors(net, s) {
  return net.stationLines.get(s).map((id) => {
    const l = net.lineById.get(id); const n = l.stations.length; const i = l.stations.indexOf(s);
    const prev = i > 0 ? { station: l.stations[i - 1], minutes: l.times[i - 1] } : l.loop ? { station: l.stations[n - 1], minutes: l.times[n - 1] } : null;
    const next = i < n - 1 ? { station: l.stations[i + 1], minutes: l.times[i] } : l.loop ? { station: l.stations[0], minutes: l.times[n - 1] } : null;
    return { line: id, name: l.name, prev, next, line_: l };
  });
}

function cmdInfo(net, o, out, C) {
  if (!o._[1]) throw new UsageError('사용법: info <역>');
  const s = resolveStation(net, o._[1]);
  const nb = neighbors(net, s);
  const isX = nb.length > 1;
  if (o.json) return out(JSON.stringify({ station: s, transfer: isX ? transferTime(net, s) : null, lines: nb.map(({ line_, ...r }) => r) }, null, 2)), 0;
  out(`${C.bold(s)}${isX ? ` — 환승역 · 환승 시간 ${transferTime(net, s)}분` : ''}`);
  for (const r of nb) {
    const p = r.prev ? `${r.prev.station}(${r.prev.minutes}분)` : '(종점)';
    const n = r.next ? `${r.next.station}(${r.next.minutes}분)` : '(종점)';
    out(` ${C.line(r.line_, pad(r.name, 8))} ${p} ↔ ${n}`);
  }
  return 0;
}

function cmdRoute(net, o, out, C) {
  if (o._.length < 3) throw new UsageError('사용법: route <출발역> <도착역> [--mode time|transfers|stops] [--avoid 역,역] [--depart HH:MM]');
  if (o._.length > 3) throw new UsageError(`인자가 너무 많습니다: ${o._.slice(3).join(' ')}`);
  const r = findRoute(net, o._[1], o._[2], { mode: o.mode, avoid: o.avoid, depart: o.depart });
  if (o.json) {
    const { nodes, ...rest } = r;
    out(JSON.stringify(rest, null, 2));
    return r.found ? 0 : 1;
  }
  const head = `${C.bold(`${r.from} → ${r.to}`)}  (기준: ${r.modeLabel}${r.avoid.length ? `, 우회: ${r.avoid.join(', ')}` : ''})`;
  if (!r.found) { out(head); out(C.bad(`경로 없음: ${r.from} → ${r.to}`)); return 1; }
  out(head);
  if (!r.legs.length) { out(C.ok('이미 도착: 출발역과 도착역이 같습니다. 총 0분')); return 0; }
  const clock = (x) => (x !== undefined ? `${pad(x, 11)}` : '');
  const tc = r.depart !== undefined;
  let ti = 0;
  const printTransfers = (upto) => {
    while (ti < r.transferSteps.length && r.transferSteps[ti].afterLeg === upto) {
      const t = r.transferSteps[ti++];
      out(` ${tc ? clock(t.depart) : ''}⇄ ${t.station} 환승 ${t.minutes}분  ${t.fromLineName} → ${t.toLineName}`);
    }
  };
  r.legs.forEach((leg, i) => {
    printTransfers(i);
    const l = net.lineById.get(leg.line);
    out(` ${tc ? clock(leg.depart) : ''}${C.line(l, l.name)} ${leg.from} → ${leg.to}  (${leg.stops}정거장, ${leg.minutes}분, ${leg.direction} 방면)`);
    if (leg.stations.length > 2) out(` ${tc ? ' '.repeat(11) : ''}  ${C.dim(leg.stations.join(' › '))}`);
  });
  printTransfers(r.legs.length);
  if (tc) out(` ${clock(r.arrive)}도착`);
  out(C.ok(`총 ${r.totalMinutes}분 · 환승 ${r.transfers}회 · ${r.stops}정거장`));
  if (r.mode !== 'time') {
    const alt = findRoute(net, r.from, r.to, { mode: 'time', avoid: r.avoid });
    if (alt.found && (alt.totalMinutes !== r.totalMinutes || alt.transfers !== r.transfers)) {
      out(C.dim(`(최단 시간 기준이면 ${alt.totalMinutes}분 · 환승 ${alt.transfers}회)`));
    }
  }
  return 0;
}

function cmdReach(net, o, out, C) {
  if (!o._[1]) throw new UsageError('사용법: reach <역> --within <분>');
  if (o.within === undefined) throw new UsageError('reach 에는 --within <분> 이 필요합니다.');
  const w = Number(o.within);
  if (!Number.isFinite(w) || w < 0 || String(o.within).trim() === '') throw new UsageError(`--within 은 0 이상의 수여야 합니다: '${o.within}'`);
  const list = reach(net, o._[1], w, { avoid: o.avoid });
  const from = list[0].station;
  if (o.json) return out(JSON.stringify({ from, within: w, stations: list }, null, 2)), 0;
  out(`${C.bold(from)}에서 ${w}분 이내: ${list.length}개 역`);
  for (const x of list) {
    const extra = x.minutes === 0 ? '' : C.dim(`(${x.lineName}${x.transfers ? `, 환승 ${x.transfers}회` : ''})`);
    out(` ${padL(x.minutes, 4)}분  ${pad(x.station, 10)} ${extra}`);
  }
  return 0;
}

function cmdValidate(file, o, out, C) {
  let raw;
  try { raw = readNetwork(file).raw; } catch (e) { if (e instanceof DataError) { out(C.bad(`문제 1건`)); out(` - ${e.errors[0]}`); return 1; } throw e; }
  const errors = validateRaw(raw);
  let comps = null;
  if (!errors.length) {
    const net = loadNetwork(raw);
    comps = components(net);
    if (comps.length > 1) {
      errors.push(`노선망이 ${comps.length}개 묶음으로 나뉘어 서로 갈 수 없습니다:`);
      comps.forEach((c, i) => errors.push(`   묶음 ${i + 1} (${c.length}개 역): ${c.join(', ')}`));
    }
    if (o.json) return out(JSON.stringify({ ok: !errors.length, errors, lines: net.lines.length, stations: net.stations.length, components: comps }, null, 2)), errors.length ? 1 : 0;
    if (!errors.length) { out(`${C.ok('문제 없음')} — 노선 ${net.lines.length}개 · 역 ${net.stations.length}개 · 모두 연결됨`); return 0; }
  }
  if (o.json) return out(JSON.stringify({ ok: false, errors }, null, 2)), 1;
  const n = errors.filter((e) => !e.startsWith('   ')).length;
  out(C.bad(`문제 ${n}건`));
  for (const e of errors) out(e.startsWith('   ') ? e : ` - ${e}`);
  return 1;
}

function main(argv, io = {}) {
  const outLines = [];
  const errLines = [];
  const out = io.out || ((s) => outLines.push(s));
  const err = io.err || ((s) => errLines.push(s));
  let code;
  let o;
  try {
    o = parseArgs(argv);
    if (o.help || o._.length === 0) { out(HELP); return { code: o.help ? 0 : 2, out: outLines, err: errLines }; }
    const C = makeColor(!o.noColor && !o.json && !!io.tty && !process.env.NO_COLOR);
    const cmd = o._[0];
    if (cmd === 'validate') {
      code = cmdValidate(o._[1] || o.data || DEFAULT_DATA, o, out, C);
    } else {
      const cmds = { route: cmdRoute, reach: cmdReach, lines: cmdLines, stations: cmdStations, info: cmdInfo };
      if (!cmds[cmd]) throw new UsageError(`알 수 없는 명령: ${cmd} (route, reach, lines, stations, info, validate)`);
      if (o.mode !== undefined && !MODES[o.mode]) throw new UsageError(`--mode 는 time, transfers, stops 중 하나여야 합니다: '${o.mode}'`);
      const net = readNetwork(o.data || DEFAULT_DATA).load();
      code = cmds[cmd](net, o, out, C);
    }
  } catch (e) {
    if (e instanceof UsageError || e instanceof NameError || e instanceof RouteInputError) { err(`오류: ${e.message}`); code = 2; }
    else if (e instanceof DataError) { err('노선 데이터 오류:'); for (const m of e.errors) err(` - ${m}`); code = 1; }
    else throw e;
  }
  return { code, out: outLines, err: errLines };
}

if (require.main === module) {
  // `| head` 처럼 출력 파이프가 먼저 닫혀도 오류 없이 끝낸다.
  process.stdout.on('error', (e) => { if (e.code === 'EPIPE') process.exit(0); throw e; });
  const r = main(process.argv.slice(2), {
    out: (s) => process.stdout.write(s + '\n'),
    err: (s) => process.stderr.write(s + '\n'),
    tty: process.stdout.isTTY,
  });
  process.exitCode = r.code;
}

module.exports = { main };
