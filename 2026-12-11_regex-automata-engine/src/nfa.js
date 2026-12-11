// Thompson NFA 구성과 시뮬레이션
export const MAX_NFA_STATES = 20000;

export class NfaLimitError extends Error {
  constructor(n) { super(`NFA 상태가 너무 많습니다 (상한 ${n}). 반복 횟수를 줄여 주세요`); this.name = 'NfaLimitError'; }
}

export function buildNfa(ast, maxStates = MAX_NFA_STATES) {
  const states = []; // {eps:number[], edges:[{set, to}]}
  const newState = () => {
    if (states.length >= maxStates) throw new NfaLimitError(maxStates);
    states.push({ eps: [], edges: [] });
    return states.length - 1;
  };

  // 조각: {start, end} — end 에는 나가는 전이가 없다
  function build(node) {
    switch (node.type) {
      case 'empty': { const s = newState(), e = newState(); states[s].eps.push(e); return { start: s, end: e }; }
      case 'set': { const s = newState(), e = newState(); states[s].edges.push({ set: node.set, to: e }); return { start: s, end: e }; }
      case 'group': return build(node.child);
      case 'cat': {
        const frags = node.items.map(build);
        for (let k = 0; k + 1 < frags.length; k++) states[frags[k].end].eps.push(frags[k + 1].start);
        return { start: frags[0].start, end: frags[frags.length - 1].end };
      }
      case 'alt': {
        const s = newState();
        const frags = node.items.map(build);
        const e = newState();
        for (const f of frags) { states[s].eps.push(f.start); states[f.end].eps.push(e); }
        return { start: s, end: e };
      }
      case 'star': case 'opt': case 'plus': {
        const s = newState();
        const f = build(node.child);
        const e = newState();
        states[s].eps.push(f.start);
        states[f.end].eps.push(e);
        if (node.type !== 'plus') states[s].eps.push(e);
        if (node.type !== 'opt') states[f.end].eps.push(f.start);
        return { start: s, end: e };
      }
      case 'repeat': {
        const parts = [];
        for (let k = 0; k < node.min; k++) parts.push(node.child);
        if (node.max === null) parts.push({ type: 'star', child: node.child });
        else for (let k = node.min; k < node.max; k++) parts.push({ type: 'opt', child: node.child });
        if (parts.length === 0) return build({ type: 'empty' });
        // 선택 부분은 중첩해 (a(a(a)?)?)? 처럼 만들 수도 있지만, 연결된 opt 로도 같은 언어다
        return build(parts.length === 1 ? parts[0] : { type: 'cat', items: parts });
      }
      default: throw new Error('알 수 없는 노드 ' + node.type);
    }
  }
  const f = build(ast);
  return { start: f.start, accept: f.end, states };
}

export function epsClosure(nfa, seeds) {
  const seen = new Uint8Array(nfa.states.length);
  const stack = [...seeds];
  for (const s of seeds) seen[s] = 1;
  while (stack.length) {
    const s = stack.pop();
    for (const t of nfa.states[s].eps) if (!seen[t]) { seen[t] = 1; stack.push(t); }
  }
  const out = [];
  for (let k = 0; k < seen.length; k++) if (seen[k]) out.push(k);
  return out;
}

import { contains } from './charset.js';

export function nfaStep(nfa, current, code) {
  const next = [];
  for (const s of current) for (const { set, to } of nfa.states[s].edges) if (contains(set, code)) next.push(to);
  return epsClosure(nfa, next);
}

export function nfaMatch(nfa, str) {
  let cur = epsClosure(nfa, [nfa.start]);
  for (let k = 0; k < str.length && cur.length; k++) cur = nfaStep(nfa, cur, str.charCodeAt(k));
  return cur.includes(nfa.accept);
}

export function nfaSets(nfa) {
  const out = [];
  for (const st of nfa.states) for (const e of st.edges) out.push(e.set);
  return out;
}
