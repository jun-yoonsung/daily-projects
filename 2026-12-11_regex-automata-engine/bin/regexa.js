#!/usr/bin/env node
// regexa — 정규식 오토마타 엔진 CLI
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import {
  compile, matcher, search, lineCol, equiv, sample, astTree, astToJson, formatTable, dfaTable, toDot,
  RegexSyntaxError, NfaLimitError, DfaLimitError, dfaMatch,
} from '../src/index.js';

const HELP = `regexa — 정규식 → Thompson NFA → DFA → 최소 DFA 엔진

사용법:
  regexa match  <패턴> <문자열...> [--engine nfa|dfa|min] [--json]
  regexa search <패턴> (<텍스트> | --file <경로>) [--engine nfa|dfa|min] [--json]
  regexa show   <패턴> [--dot --kind nfa|dfa|min] [--json]
  regexa equiv  <패턴1> <패턴2> [--json]
  regexa sample <패턴> [-n 개수] [--json]
  regexa bench  [--pattern "(a+)+b"] [--min 10] [--max 26] [--step 2] [--timeout 2000] [--json]

공통 옵션: --max-states <n> (DFA 상태 상한, 기본 10000)
종료 코드: 0 = 성공/모두 일치/같은 언어, 1 = 불일치/일치 없음/다른 언어, 2 = 패턴·사용법 오류`;

function parseArgs(argv) {
  const pos = [];
  const opt = {};
  const withValue = new Set(['--engine', '--file', '--kind', '-n', '--pattern', '--min', '--max', '--step', '--timeout', '--max-states']);
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    if (a === '--') { pos.push(...argv.slice(k + 1)); break; }
    if (withValue.has(a)) {
      if (k + 1 >= argv.length) throw new UsageError(`${a} 옵션에 값이 필요합니다`);
      opt[a.replace(/^-+/, '')] = argv[++k];
    } else if (a === '--json' || a === '--dot' || a === '-h' || a === '--help') opt[a.replace(/^-+/, '')] = true;
    else if (a.startsWith('--')) throw new UsageError(`알 수 없는 옵션 ${a}`);
    else pos.push(a);
  }
  return { pos, opt };
}

class UsageError extends Error {}

const out = (s) => process.stdout.write(s + '\n');
const q = (s) => JSON.stringify(s);

function engineOf(opt) {
  const e = opt.engine || 'min';
  if (!['nfa', 'dfa', 'min'].includes(e)) throw new UsageError(`--engine 은 nfa, dfa, min 중 하나여야 합니다 (입력: ${e})`);
  return e;
}
const ENGINE_NAME = { nfa: 'NFA 시뮬레이션', dfa: 'DFA', min: '최소 DFA' };

function compileOpt(pattern, opt) {
  const maxDfaStates = opt['max-states'] ? Number(opt['max-states']) : undefined;
  if (maxDfaStates !== undefined && !(maxDfaStates > 0)) throw new UsageError('--max-states 는 양의 정수여야 합니다');
  return compile(pattern, maxDfaStates ? { maxDfaStates } : {});
}

function cmdMatch(pos, opt) {
  if (pos.length < 2) throw new UsageError('match 에는 패턴과 문자열이 1개 이상 필요합니다');
  const [pattern, ...strs] = pos;
  const engine = engineOf(opt);
  const c = compileOpt(pattern, opt);
  const m = matcher(c, engine);
  const results = strs.map((s) => ({ input: s, match: m(s) }));
  const ok = results.filter((r) => r.match).length;
  if (opt.json) out(JSON.stringify({ pattern, engine, results, matched: ok, total: results.length }));
  else {
    const states = engine === 'nfa' ? `NFA 상태 ${c.nfa.states.length}` : `상태 ${(engine === 'dfa' ? c.dfa : c.min).trans.length}`;
    out(`패턴: ${pattern}   (엔진: ${ENGINE_NAME[engine]}, ${states})`);
    for (const r of results) out(`${r.match ? '✔ 일치  ' : '✘ 불일치'}  ${q(r.input)}`);
    out(`${ok}/${results.length} 일치`);
  }
  return ok === results.length ? 0 : 1;
}

function cmdSearch(pos, opt) {
  if (pos.length < 1) throw new UsageError('search 에는 패턴이 필요합니다');
  const pattern = pos[0];
  let text;
  if (opt.file) {
    try { text = readFileSync(opt.file, 'utf8'); } catch (e) { throw new UsageError(`파일을 읽을 수 없습니다: ${opt.file}`); }
  } else if (pos.length >= 2) text = pos.slice(1).join(' ');
  else throw new UsageError('search 에는 텍스트 인자나 --file 이 필요합니다');
  const engine = engineOf(opt);
  const c = compileOpt(pattern, opt);
  const matches = search(c, text, engine).map((m) => ({ ...m, ...lineCol(text, m.start) }));
  if (opt.json) out(JSON.stringify({ pattern, engine, count: matches.length, matches }));
  else if (matches.length === 0) out('일치 없음');
  else {
    out(' 줄   열  일치');
    for (const m of matches) out(`${String(m.line).padStart(3)}  ${String(m.col).padStart(3)}  ${m.text === '' ? '(빈 문자열)' : q(m.text).slice(1, -1)}`);
    out(`${matches.length}개 일치`);
  }
  return matches.length ? 0 : 1;
}

function cmdShow(pos, opt) {
  if (pos.length !== 1) throw new UsageError('show 에는 패턴 1개가 필요합니다');
  const c = compileOpt(pos[0], opt);
  if (opt.dot) {
    const kind = opt.kind || 'min';
    if (!['nfa', 'dfa', 'min'].includes(kind)) throw new UsageError('--kind 는 nfa, dfa, min 중 하나여야 합니다');
    out(toDot(c, kind));
    return 0;
  }
  const counts = { nfa: c.nfa.states.length, dfa: c.dfa.trans.length, min: c.min.trans.length };
  if (opt.json) {
    const t = dfaTable(c.min);
    out(JSON.stringify({ pattern: pos[0], ast: astToJson(c.ast), counts, alphabetClasses: c.dfa.partition.size,
      min: { start: c.min.start, accept: c.min.accept.map((a, s) => (a ? s : -1)).filter((s) => s >= 0), classes: t.labels, rows: t.rows.map((r) => r.cells) } }));
    return 0;
  }
  out(`패턴: ${pos[0]}`);
  out('AST');
  for (const l of astTree(c.ast)) out('  ' + l);
  out(`상태 수: NFA ${counts.nfa} · DFA ${counts.dfa} · 최소 DFA ${counts.min}   (알파벳 클래스 ${c.dfa.partition.size}개)`);
  out('최소 DFA 전이 (→ 시작, * 수락, - 데드)');
  for (const l of formatTable(c.min)) out(l);
  return 0;
}

function cmdEquiv(pos, opt) {
  if (pos.length !== 2) throw new UsageError('equiv 에는 패턴 2개가 필요합니다');
  const [p1, p2] = pos;
  const r = equiv(p1, p2, opt['max-states'] ? { maxDfaStates: Number(opt['max-states']) } : {});
  if (opt.json) { out(JSON.stringify({ left: p1, right: p2, ...r })); return r.equivalent ? 0 : 1; }
  if (r.equivalent) out(`같은 언어입니다 (최소 DFA 상태 ${r.leftStates} = ${r.rightStates})`);
  else {
    out('다른 언어입니다');
    out(`최단 반례: ${q(r.counterexample)}`);
    out(`  왼쪽  ${p1} : ${r.leftAccepts ? '✔ 받아들임' : '✘ 거부'}`);
    out(`  오른쪽 ${p2} : ${r.rightAccepts ? '✔ 받아들임' : '✘ 거부'}`);
    out(`  (${r.leftAccepts ? '왼쪽만' : '오른쪽만'} 받아들임)`);
  }
  return r.equivalent ? 0 : 1;
}

function cmdSample(pos, opt) {
  if (pos.length !== 1) throw new UsageError('sample 에는 패턴 1개가 필요합니다');
  const n = opt.n === undefined ? 10 : Number(opt.n);
  if (!Number.isInteger(n) || n < 1) throw new UsageError('-n 은 1 이상의 정수여야 합니다');
  const c = compileOpt(pos[0], opt);
  const list = sample(c, n);
  if (opt.json) { out(JSON.stringify({ pattern: pos[0], samples: list })); return list.length ? 0 : 1; }
  if (!list.length) { out('받아들이는 문자열이 없습니다 (빈 언어)'); return 1; }
  out(`패턴 ${pos[0]} 이 받아들이는 문자열 (길이순·사전순, 문자 클래스마다 대표 문자 사용):`);
  list.forEach((s, k) => out(`${String(k + 1).padStart(3)}. ${q(s)}`));
  return 0;
}

function cmdBench(pos, opt) {
  const pattern = opt.pattern || '(a+)+b';
  const num = (k, d) => { const v = opt[k] === undefined ? d : Number(opt[k]); if (!Number.isInteger(v) || v < 0) throw new UsageError(`--${k} 은 0 이상의 정수여야 합니다`); return v; };
  const lo = num('min', 10), hi = num('max', 26), step = Math.max(1, num('step', 2)), timeout = num('timeout', 2000);
  const c = compileOpt(pattern, opt);
  const rows = [];
  let timedOut = false;
  for (let n = lo; n <= hi; n += step) {
    const input = 'a'.repeat(n);
    // DFA: 여러 번 반복해 평균
    const reps = 200;
    const t0 = process.hrtime.bigint();
    let dres;
    for (let r = 0; r < reps; r++) dres = dfaMatch(c.min, input);
    const dfaMs = Number(process.hrtime.bigint() - t0) / 1e6 / reps;
    let jsMs = null, jsRes = null;
    if (!timedOut) {
      const code = `const re=new RegExp(${q('^(?:' + pattern + ')$')});const s=${q(input)};const t=process.hrtime.bigint();const m=re.test(s);process.stdout.write(JSON.stringify({ms:Number(process.hrtime.bigint()-t)/1e6,m}))`;
      const p = spawnSync(process.execPath, ['-e', code], { timeout, encoding: 'utf8' });
      if (p.error || p.status !== 0 || !p.stdout) timedOut = true;
      else { const j = JSON.parse(p.stdout); jsMs = j.ms; jsRes = j.m; }
    }
    rows.push({ n, regexpMs: jsMs, regexpMatch: jsRes, dfaMs, dfaMatch: dres, agree: jsRes === null ? null : jsRes === dres });
  }
  if (opt.json) { out(JSON.stringify({ pattern, timeout, rows })); return 0; }
  out(`패턴 ${pattern} 에 'a' × n 전체 매칭 (RegExp 는 자식 프로세스, 시간 제한 ${timeout}ms)`);
  out('   n    RegExp(ms)     DFA(ms)  결과');
  for (const r of rows) {
    const js = r.regexpMs === null ? '시간 초과'.padStart(8) : r.regexpMs.toFixed(2).padStart(12);
    const res = (r.dfaMatch ? '일치' : '불일치') + (r.agree === false ? ' (RegExp 와 다름!)' : '');
    out(`${String(r.n).padStart(4)}  ${js}  ${r.dfaMs.toFixed(4).padStart(10)}  ${res}`);
  }
  return rows.some((r) => r.agree === false) ? 1 : 0;
}

export function main(argv) {
  try {
    const [cmd, ...rest] = argv;
    if (!cmd || cmd === '-h' || cmd === '--help' || cmd === 'help') { out(HELP); return cmd ? 0 : 2; }
    const { pos, opt } = parseArgs(rest);
    if (opt.h || opt.help) { out(HELP); return 0; }
    switch (cmd) {
      case 'match': return cmdMatch(pos, opt);
      case 'search': return cmdSearch(pos, opt);
      case 'show': return cmdShow(pos, opt);
      case 'equiv': return cmdEquiv(pos, opt);
      case 'sample': return cmdSample(pos, opt);
      case 'bench': return cmdBench(pos, opt);
      default: throw new UsageError(`알 수 없는 명령 '${cmd}' 입니다 (regexa --help 참고)`);
    }
  } catch (e) {
    if (e instanceof RegexSyntaxError) { process.stderr.write(e.pretty() + '\n'); return 2; }
    if (e instanceof UsageError || e instanceof NfaLimitError || e instanceof DfaLimitError) { process.stderr.write(`오류: ${e.message}\n`); return 2; }
    throw e;
  }
}

process.exitCode = main(process.argv.slice(2));
