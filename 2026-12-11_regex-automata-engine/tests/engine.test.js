import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, RegexSyntaxError, compile, matcher, search, equiv, astTree, collectSets } from '../src/index.js';
import { normalize, complement, Partition, contains } from '../src/charset.js';
import { buildNfa, nfaMatch } from '../src/nfa.js';
import { DfaLimitError } from '../src/dfa.js';
import { rng, randomPattern, randomString } from './helpers.js';

test('parse: 지원 문법 전체', () => {
  const ast = parse('a(b|c)*d+e?f{2,3}[^x-z]\\.');
  const tree = astTree(ast).join('\n');
  for (const op of ['cat', 'star', 'alt', 'plus', 'opt', 'repeat{2,3}', "'a'", "'.'", '[^x-z]']) assert.ok(tree.includes(op), `${op} 가 트리에 없음\n${tree}`);
  // 추가 문법들도 오류 없이 파싱
  for (const p of ['', '()', 'a|', '(?:ab)+', '[]', '[^]', '[-a]', '[a-]', '\\x41\\u00e9', '\\d\\D\\w\\W\\s\\S', 'a{3}', 'a{2,}', 'a{0}', '[\\]\\\\]', ']', '}']) parse(p);
});

test('parse: 오류 위치', () => {
  const cases = [
    ['a(b|c', 5, '닫는 괄호'], ['*a', 0, '앞에 반복할 대상'], ['a{3,1}', 1, '반복 범위'], ['[z-a]', 1, '범위 순서'],
    ['a\\', 1, '역슬래시'], ['[abc', 0, '대괄호'], ['a{1001}', 1, '1000 이하'], ['a)', 1, "여는 괄호"], ['a**', 2, '연달아'],
    ['a*?', 2, '게으른'], ['(?=a)', 0, '(?'], ['\\1', 0, '역참조'], ['a{', 1, "'{' 수량자"], ['\\q', 0, '알 수 없는 이스케이프'], ['\\b', 0, '단어 경계'],
  ];
  for (const [p, idx, frag] of cases) {
    assert.throws(() => parse(p), (e) => {
      assert.ok(e instanceof RegexSyntaxError, p);
      assert.equal(e.index, idx, `${p} 의 위치`);
      assert.ok(e.message.includes(frag), `${p}: ${e.message}`);
      assert.ok(e.pretty().includes('^'));
      return true;
    });
  }
});

test('parse: 앵커', () => {
  const a = matcher(compile('^abc$')), b = matcher(compile('abc'));
  for (const s of ['abc', 'abcd', 'xabc', '']) assert.equal(a(s), b(s));
  assert.ok(matcher(compile('a\\$'))('a$'), '이스케이프된 $ 는 문자');
  for (const p of ['a^b', 'a$b', '(^a)', 'a|^b']) assert.throws(() => parse(p), /앵커/);
});

test('charset: 정규화·여집합', () => {
  assert.deepEqual(normalize([[5, 9], [1, 3], [4, 4]]), [[1, 9]]);
  assert.deepEqual(normalize([[1, 2], [5, 6]]), [[1, 2], [5, 6]]);
  const r = rng(7);
  for (let t = 0; t < 200; t++) {
    const set = normalize(Array.from({ length: 1 + Math.floor(r() * 5) }, () => { const a = Math.floor(r() * 300); return [a, a + Math.floor(r() * 40)]; }));
    assert.deepEqual(complement(complement(set)), set);
    for (let k = 0; k < 20; k++) { const c = Math.floor(r() * 400); assert.notEqual(contains(set, c), contains(complement(set), c)); }
  }
});

test('charset: 알파벳 분할', () => {
  const sets = collectSets(parse('[a-m]x|[h-z]'));
  const P = new Partition(sets);
  const boundaries = new Set(sets.flatMap((s) => s.flatMap(([a, b]) => [a, b + 1])));
  assert.ok(P.size <= boundaries.size + 1);
  for (let c = 0; c < P.size; c++) {
    const [lo, hi] = P.classRange(c);
    for (const s of sets) for (const ch of [lo, hi, (lo + hi) >> 1]) assert.equal(contains(s, ch), contains(s, lo));
  }
  assert.equal(P.classOf('a'.charCodeAt(0)), P.classOf('g'.charCodeAt(0)));
  assert.notEqual(P.classOf('g'.charCodeAt(0)), P.classOf('h'.charCodeAt(0)));
});

test('nfa: 기본 매칭', () => {
  const nfa = buildNfa(parse('(a|b)*abb'));
  assert.ok(nfa.states.length <= 2 * 8, `NFA 상태 ${nfa.states.length}`); // 연산자/리터럴당 최대 2개
  for (const s of ['abb', 'aabb', 'babb']) assert.ok(nfaMatch(nfa, s), s);
  for (const s of ['ab', 'abba', '']) assert.ok(!nfaMatch(nfa, s), s);
  // 선형성: 패턴 길이에 비례
  const n1 = buildNfa(parse('a'.repeat(50))).states.length, n2 = buildNfa(parse('a'.repeat(100))).states.length;
  assert.equal(n2, 2 * n1);
});

test('dfa: 교과서 예제', () => {
  const c = compile('(a|b)*abb');
  assert.equal(c.min.trans.length, 4);
  assert.ok(c.dfa.trans.length >= 4);
});

test('dfa: 최소성', () => {
  const pairs = [['(a|b)*', '(a*b*)*'], ['a(ba)*', '(ab)*a'], ['a{2,4}', 'aa(a|aa)?'], ['[ab]+c?', '(a|b)(a|b)*(c|)']];
  for (const [x, y] of pairs) assert.equal(compile(x).min.trans.length, compile(y).min.trans.length, `${x} vs ${y}`);
});

test('dfa: 상태 상한', () => {
  const c = compile('(a|b)*a(a|b){14}', { maxDfaStates: 1000 });
  assert.throws(() => c.dfa, (e) => e instanceof DfaLimitError && /DFA 상태가 너무 많습니다/.test(e.message));
  const m = matcher(c, 'nfa');
  assert.ok(m('a' + 'b'.repeat(14)));
  assert.ok(!m('b'.repeat(15)));
});

test('random: RegExp 대조', () => {
  const r = rng(20261211);
  let checked = 0;
  for (let t = 0; t < 300; t++) {
    const p = randomPattern(r);
    const re = new RegExp('^(?:' + p + ')$');
    const c = compile(p);
    const ms = ['nfa', 'dfa', 'min'].map((e) => matcher(c, e));
    for (let k = 0; k < 30; k++) {
      const s = randomString(r);
      const want = re.test(s);
      for (const [i, m] of ms.entries()) assert.equal(m(s), want, `패턴 ${JSON.stringify(p)} 문자열 ${JSON.stringify(s)} 엔진 ${i}`);
      checked++;
    }
  }
  assert.equal(checked, 9000);
});

function bruteSearch(p, text) {
  const re = new RegExp('^(?:' + p + ')$');
  const out = [];
  let i = 0;
  while (i <= text.length) {
    let e = -1;
    for (let j = text.length; j >= i; j--) if (re.test(text.slice(i, j))) { e = j; break; }
    if (e === -1) { i++; continue; }
    out.push({ start: i, end: e, text: text.slice(i, e) });
    i = e === i ? i + 1 : e;
  }
  return out;
}

test('random: search 무차별 대조', () => {
  const r = rng(99);
  for (let t = 0; t < 150; t++) {
    const p = randomPattern(r);
    const text = randomString(r, 14);
    const c = compile(p);
    const want = bruteSearch(p, text);
    for (const e of ['nfa', 'min']) assert.deepEqual(search(c, text, e), want, `${JSON.stringify(p)} / ${JSON.stringify(text)} / ${e}`);
  }
});

test('random: equiv 무차별 대조', () => {
  const r = rng(4242);
  const L = 4;
  let diff = 0, same = 0;
  for (let t = 0; t < 200; t++) {
    const p1 = randomPattern(r), p2 = t % 4 === 0 ? `(?:${p1})` + (r() < 0.5 ? '' : '|' + p1) : randomPattern(r);
    const res = equiv(p1, p2);
    const r1 = new RegExp('^(?:' + p1 + ')$'), r2 = new RegExp('^(?:' + p2 + ')$');
    // 무차별 비교용 알파벳: 두 패턴의 알파벳 분할 클래스 대표 문자
    const P = new Partition([...collectSets(parse(p1)), ...collectSets(parse(p2))]);
    const reps = Array.from({ length: P.size }, (_, c) => String.fromCharCode(P.classRange(c)[0]));
    let firstDiff = null;
    let level = [''];
    for (let len = 0; len <= L && firstDiff === null; len++) {
      for (const s of level) if (r1.test(s) !== r2.test(s)) { firstDiff = s; break; }
      if (len < L && level.length * reps.length <= 200000) level = level.flatMap((s) => reps.map((ch) => s + ch)); else if (len < L) break;
    }
    if (res.equivalent) {
      same++;
      assert.equal(firstDiff, null, `${p1} ≡ ${p2} 라고 했지만 ${JSON.stringify(firstDiff)} 에서 다름`);
    } else {
      diff++;
      const ce = res.counterexample;
      assert.notEqual(r1.test(ce), r2.test(ce), `반례 ${JSON.stringify(ce)} 가 실제로는 차이 없음`);
      assert.equal(r1.test(ce), res.leftAccepts);
      if (firstDiff !== null) {
        assert.ok(ce.length <= firstDiff.length, '더 짧은 반례가 있음');
        if (ce.length === firstDiff.length) assert.equal(ce, firstDiff, '같은 길이에서 사전순 최소가 아님');
      } else assert.ok(ce.length > L);
    }
  }
  assert.ok(same > 20 && diff > 20, `same=${same} diff=${diff}`);
});
