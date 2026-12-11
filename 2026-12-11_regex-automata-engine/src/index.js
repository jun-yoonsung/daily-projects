// 라이브러리 진입점: 컴파일 파이프라인, 검색, 출력 도우미
import { parse, collectSets, RegexSyntaxError } from './parser.js';
import { buildNfa, nfaMatch, epsClosure, nfaStep, NfaLimitError } from './nfa.js';
import { buildDfa, minimize, dfaMatch, longestMatchFrom, equivalence, sampleStrings, usedClasses, partitionFor, DfaLimitError, MAX_DFA_STATES } from './dfa.js';
import { showSet, showChar } from './charset.js';

export { parse, RegexSyntaxError, NfaLimitError, DfaLimitError, buildNfa, buildDfa, minimize, nfaMatch, dfaMatch, collectSets };

export function compile(pattern, { maxDfaStates = MAX_DFA_STATES } = {}) {
  const ast = parse(pattern);
  const nfa = buildNfa(ast);
  let dfa = null, min = null;
  return {
    pattern, ast, nfa,
    get dfa() { return dfa || (dfa = buildDfa(nfa, partitionFor(nfa), maxDfaStates)); },
    get min() { return min || (min = minimize(this.dfa)); },
  };
}

export function matcher(compiled, engine = 'min') {
  if (engine === 'nfa') return (s) => nfaMatch(compiled.nfa, s);
  const d = engine === 'dfa' ? compiled.dfa : compiled.min;
  return (s) => dfaMatch(d, s);
}

// NFA 로 가장 긴 접두 일치
function nfaLongestFrom(nfa, text, from) {
  let cur = epsClosure(nfa, [nfa.start]);
  let best = cur.includes(nfa.accept) ? from : -1;
  for (let i = from; i < text.length && cur.length; i++) {
    cur = nfaStep(nfa, cur, text.charCodeAt(i));
    if (cur.includes(nfa.accept)) best = i + 1;
  }
  return best;
}

// 겹치지 않는 가장 왼쪽-가장 긴 일치. 빈 일치 뒤에는 한 칸 전진.
export function search(compiled, text, engine = 'min') {
  const longest = engine === 'nfa' ? (i) => nfaLongestFrom(compiled.nfa, text, i)
    : (i) => longestMatchFrom(engine === 'dfa' ? compiled.dfa : compiled.min, text, i);
  const out = [];
  let i = 0;
  while (i <= text.length) {
    const e = longest(i);
    if (e === -1) { i++; continue; }
    out.push({ start: i, end: e, text: text.slice(i, e) });
    i = e === i ? i + 1 : e;
  }
  return out;
}

export function lineCol(text, offset) {
  let line = 1, col = 1;
  for (let i = 0; i < offset; i++) { if (text[i] === '\n') { line++; col = 1; } else col++; }
  return { line, col };
}

export function equiv(p1, p2, opts = {}) {
  const a = parse(p1), b = parse(p2);
  const n1 = buildNfa(a), n2 = buildNfa(b);
  const P = partitionFor(n1, n2);
  const max = opts.maxDfaStates ?? MAX_DFA_STATES;
  const m1 = minimize(buildDfa(n1, P, max)), m2 = minimize(buildDfa(n2, P, max));
  return { ...equivalence(m1, m2), leftStates: m1.trans.length, rightStates: m2.trans.length };
}

export function sample(compiled, count) {
  return sampleStrings(compiled.min, count);
}

// ---------- 출력 도우미 ----------
export function astLabel(node) {
  switch (node.type) {
    case 'set': return showSet(node.set);
    case 'repeat': return `repeat{${node.min},${node.max === null ? '' : node.max}}`;
    case 'empty': return 'ε';
    default: return node.type;
  }
}

export function astTree(node, prefix = '', isLast = true, isRoot = true) {
  const lines = [];
  const head = isRoot ? '' : prefix + (isLast ? '└ ' : '├ ');
  lines.push(head + astLabel(node));
  const kids = node.items || (node.child ? [node.child] : []);
  const childPrefix = isRoot ? '' : prefix + (isLast ? '  ' : '│ ');
  kids.forEach((k, idx) => lines.push(...astTree(k, childPrefix, idx === kids.length - 1, false)));
  return lines;
}

export function astToJson(node) {
  const out = { type: node.type };
  if (node.type === 'set') out.set = showSet(node.set);
  if (node.type === 'repeat') { out.min = node.min; out.max = node.max; }
  if (node.items) out.items = node.items.map(astToJson);
  if (node.child) out.child = astToJson(node.child);
  return out;
}

export function classLabel(partition, c) {
  const [a, b] = partition.classRange(c);
  return showSet([[a, b]]);
}

export function dfaTable(dfa) {
  const cls = usedClasses(dfa);
  const labels = cls.map((c) => classLabel(dfa.partition, c));
  const rows = dfa.trans.map((row, s) => ({
    mark: (s === dfa.start ? '→' : ' ') + (dfa.accept[s] ? '*' : ' '),
    state: s,
    cells: cls.map((c) => (row[c] === -1 ? '-' : String(row[c]))),
  }));
  return { labels, rows };
}

export function formatTable(dfa) {
  const { labels, rows } = dfaTable(dfa);
  const widths = labels.map((l, j) => Math.max(l.length, ...rows.map((r) => r.cells[j].length)));
  const sw = Math.max(2, String(rows.length - 1).length);
  const lines = ['     ' + ' '.repeat(sw) + '  ' + labels.map((l, j) => l.padStart(widths[j])).join('  ')];
  for (const r of rows) lines.push(` ${r.mark}  ${String(r.state).padStart(sw)}  ${r.cells.map((c, j) => c.padStart(widths[j])).join('  ')}`);
  return lines;
}

const dotEsc = (s) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

export function toDot(compiled, kind = 'min') {
  const lines = [`digraph ${kind === 'nfa' ? 'NFA' : 'DFA'} {`, '  rankdir=LR;', '  node [shape=circle];', '  __start [shape=point];'];
  if (kind === 'nfa') {
    const { nfa } = compiled;
    lines.push(`  ${nfa.accept} [shape=doublecircle];`);
    lines.push(`  __start -> ${nfa.start};`);
    nfa.states.forEach((st, s) => {
      for (const t of st.eps) lines.push(`  ${s} -> ${t} [label="ε", style=dashed];`);
      for (const { set, to } of st.edges) lines.push(`  ${s} -> ${to} [label="${dotEsc(showSet(set))}"];`);
    });
  } else {
    const d = kind === 'dfa' ? compiled.dfa : compiled.min;
    d.accept.forEach((a, s) => { if (a) lines.push(`  ${s} [shape=doublecircle];`); });
    lines.push(`  __start -> ${d.start};`);
    d.trans.forEach((row, s) => {
      // 같은 목적지로 가는 클래스를 하나의 라벨로 합친다
      const byTo = new Map();
      row.forEach((t, c) => { if (t !== -1) { if (!byTo.has(t)) byTo.set(t, []); byTo.get(t).push(d.partition.classRange(c)); } });
      for (const [t, ranges] of byTo) lines.push(`  ${s} -> ${t} [label="${dotEsc(showSet(ranges))}"];`);
    });
  }
  lines.push('}');
  return lines.join('\n');
}

export { showChar, showSet, usedClasses };
