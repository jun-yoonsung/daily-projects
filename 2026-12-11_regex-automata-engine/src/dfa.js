// 부분집합 구성 DFA, Hopcroft 최소화, 매칭, 동치 판정, 문자열 열거
import { Partition } from './charset.js';
import { epsClosure, nfaSets } from './nfa.js';

export const MAX_DFA_STATES = 10000;

export class DfaLimitError extends Error {
  constructor(n) { super(`DFA 상태가 너무 많습니다 (상한 ${n}). --engine nfa 로 매칭하거나 패턴을 줄여 주세요`); this.name = 'DfaLimitError'; }
}

export function partitionFor(...nfas) {
  return new Partition(nfas.flatMap(nfaSets));
}

// DFA: {start, accept: boolean[], trans: Int32Array[] (상태 × 클래스, -1 = 데드), partition, nfaSets?: number[][]}
export function buildDfa(nfa, partition = partitionFor(nfa), maxStates = MAX_DFA_STATES) {
  const k = partition.size;
  // NFA 상태별 클래스 → 다음 상태 목록
  const moves = nfa.states.map((st) => {
    const m = new Map();
    for (const { set, to } of st.edges) for (const c of partition.classesIn(set)) {
      if (!m.has(c)) m.set(c, []);
      m.get(c).push(to);
    }
    return m;
  });
  const index = new Map();
  const sets = [];
  const trans = [];
  const accept = [];
  const add = (closure) => {
    const key = closure.join(',');
    let id = index.get(key);
    if (id === undefined) {
      if (sets.length >= maxStates) throw new DfaLimitError(maxStates);
      id = sets.length;
      index.set(key, id);
      sets.push(closure);
      trans.push(new Int32Array(k).fill(-1));
      accept.push(closure.includes(nfa.accept));
    }
    return id;
  };
  const start = add(epsClosure(nfa, [nfa.start]));
  for (let s = 0; s < sets.length; s++) {
    const byClass = new Map();
    for (const q of sets[s]) for (const [c, tos] of moves[q]) {
      if (!byClass.has(c)) byClass.set(c, new Set());
      for (const t of tos) byClass.get(c).add(t);
    }
    for (const [c, tos] of byClass) trans[s][c] = add(epsClosure(nfa, [...tos]));
  }
  return { start, accept, trans, partition, nfaSets: sets };
}

// Hopcroft 분할 정제. 결과는 데드 상태를 뺀 뒤 시작 상태부터 BFS 순서로 번호를 매긴 정규형.
export function minimize(dfa) {
  const n = dfa.trans.length;
  const k = dfa.partition.size;
  const N = n + 1; // 마지막 = 데드 상태
  const dead = n;
  const delta = (s, c) => (s === dead ? dead : dfa.trans[s][c] === -1 ? dead : dfa.trans[s][c]);
  // 역전이: inv[c][t] = t 로 들어오는 상태 목록
  const inv = Array.from({ length: k }, () => Array.from({ length: N }, () => []));
  for (let s = 0; s < N; s++) for (let c = 0; c < k; c++) inv[c][delta(s, c)].push(s);

  const block = new Int32Array(N);
  const blocks = [];
  const F = [], NF = [];
  for (let s = 0; s < N; s++) (s < n && dfa.accept[s] ? F : NF).push(s);
  for (const b of [F, NF]) if (b.length) { const id = blocks.length; blocks.push(new Set(b)); for (const s of b) block[s] = id; }
  const work = [];
  const inWork = new Set();
  for (let b = 0; b < blocks.length; b++) { work.push(b); inWork.add(b); }

  while (work.length) {
    const A = work.pop();
    inWork.delete(A);
    const members = [...blocks[A]];
    for (let c = 0; c < k; c++) {
      // X = A 로 c 전이하는 상태들, 블록별로 묶기
      const hit = new Map();
      for (const t of members) for (const s of inv[c][t]) {
        const b = block[s];
        if (!hit.has(b)) hit.set(b, []);
        hit.get(b).push(s);
      }
      for (const [b, xs] of hit) {
        if (xs.length === blocks[b].size) continue; // 블록 전체가 X 안 → 분할 없음
        const nb = blocks.length;
        const moved = new Set(xs);
        blocks.push(moved);
        for (const s of moved) { blocks[b].delete(s); block[s] = nb; }
        if (inWork.has(b)) { work.push(nb); inWork.add(nb); }
        else { const small = blocks[b].size <= moved.size ? b : nb; work.push(small); inWork.add(small); }
      }
    }
  }

  // 수락 블록에 도달할 수 없는 블록 = 데드
  const B = blocks.length;
  const btrans = Array.from({ length: B }, () => new Int32Array(k));
  const bacc = new Array(B).fill(false);
  for (let b = 0; b < B; b++) {
    const rep = blocks[b].values().next().value;
    if (rep === undefined) continue;
    bacc[b] = rep < n && dfa.accept[rep];
    for (let c = 0; c < k; c++) btrans[b][c] = block[delta(rep, c)];
  }
  const live = new Array(B).fill(false);
  const rev = Array.from({ length: B }, () => []);
  for (let b = 0; b < B; b++) for (let c = 0; c < k; c++) rev[btrans[b][c]].push(b);
  const q = [];
  for (let b = 0; b < B; b++) if (bacc[b]) { live[b] = true; q.push(b); }
  while (q.length) { const b = q.pop(); for (const p of rev[b]) if (!live[p]) { live[p] = true; q.push(p); } }

  // 시작 블록부터 BFS 번호 매기기
  const startB = block[dfa.start];
  const id = new Map();
  const order = [];
  const trans = [], accept = [];
  if (live[startB]) {
    id.set(startB, 0); order.push(startB);
    for (let h = 0; h < order.length; h++) {
      const b = order[h];
      for (let c = 0; c < k; c++) {
        const t = btrans[b][c];
        if (live[t] && !id.has(t)) { id.set(t, order.length); order.push(t); }
      }
    }
  }
  for (const b of order) {
    const row = new Int32Array(k).fill(-1);
    for (let c = 0; c < k; c++) { const t = btrans[b][c]; if (live[t]) row[c] = id.get(t); }
    trans.push(row);
    accept.push(bacc[b]);
  }
  if (order.length === 0) {
    // 빈 언어: 수락 없는 단일 시작 상태
    trans.push(new Int32Array(k).fill(-1)); accept.push(false);
  }
  return { start: 0, accept, trans, partition: dfa.partition };
}

export function dfaMatch(dfa, str) {
  let s = dfa.start;
  const P = dfa.partition;
  for (let i = 0; i < str.length; i++) {
    s = dfa.trans[s][P.classOf(str.charCodeAt(i))];
    if (s === -1) return false;
  }
  return dfa.accept[s];
}

// 가장 긴 접두 일치 끝 위치(없으면 -1): text[from..end) 가 일치하는 최대 end
export function longestMatchFrom(dfa, text, from) {
  let s = dfa.start;
  let best = dfa.accept[s] ? from : -1;
  const P = dfa.partition;
  for (let i = from; i < text.length; i++) {
    s = dfa.trans[s][P.classOf(text.charCodeAt(i))];
    if (s === -1) break;
    if (dfa.accept[s]) best = i + 1;
  }
  return best;
}

// 사용되는(어떤 상태에서든 데드가 아닌 곳으로 가는) 클래스
export function usedClasses(dfa) {
  const out = [];
  for (let c = 0; c < dfa.partition.size; c++) if (dfa.trans.some((row) => row[c] !== -1)) out.push(c);
  return out;
}

// 같은 분할 위의 두 DFA 동치 판정 — 곱 오토마타 BFS, 최단·사전순 최소 반례
export function equivalence(d1, d2) {
  if (d1.partition !== d2.partition) throw new Error('두 DFA 는 같은 알파벳 분할을 써야 합니다');
  const P = d1.partition;
  const k = P.size;
  const acc = (d, s) => s !== -1 && d.accept[s];
  const key = (a, b) => `${a},${b}`;
  const seen = new Map();
  const queue = [[d1.start, d2.start]];
  seen.set(key(d1.start, d2.start), null);
  for (let h = 0; h < queue.length; h++) {
    const [a, b] = queue[h];
    if (acc(d1, a) !== acc(d2, b)) {
      // 경로 복원
      const codes = [];
      let cur = key(a, b);
      while (seen.get(cur)) { const { prev, c } = seen.get(cur); codes.push(P.classRange(c)[0]); cur = prev; }
      const str = String.fromCharCode(...codes.reverse());
      return { equivalent: false, counterexample: str, leftAccepts: acc(d1, a), rightAccepts: acc(d2, b) };
    }
    for (let c = 0; c < k; c++) {
      const na = a === -1 ? -1 : d1.trans[a][c];
      const nb = b === -1 ? -1 : d2.trans[b][c];
      if (na === -1 && nb === -1) continue;
      const kk = key(na, nb);
      if (!seen.has(kk)) { seen.set(kk, { prev: key(a, b), c }); queue.push([na, nb]); }
    }
  }
  return { equivalent: true };
}

// 받아들이는 문자열을 길이순·사전순으로 최대 count 개 (클래스마다 가장 작은 문자를 대표로 사용)
export function sampleStrings(dfa, count, maxLen = 50, maxFrontier = 20000) {
  const P = dfa.partition;
  const classes = usedClasses(dfa);
  // 수락 상태로 갈 수 있는 상태만 확장 (최소 DFA 라면 모두)
  const out = [];
  let level = [['', dfa.start]];
  for (let len = 0; len <= maxLen && out.length < count && level.length; len++) {
    for (const [s, st] of level) { if (dfa.accept[st]) { out.push(s); if (out.length >= count) return out; } }
    const next = [];
    for (const [s, st] of level) {
      for (const c of classes) {
        const t = dfa.trans[st][c];
        if (t !== -1) next.push([s + String.fromCharCode(P.classRange(c)[0]), t]);
        if (next.length >= maxFrontier) break;
      }
      if (next.length >= maxFrontier) break;
    }
    level = next;
  }
  return out;
}
