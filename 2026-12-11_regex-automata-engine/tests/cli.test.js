import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cli, ROOT } from './helpers.js';

test('cli: match 종료 코드', () => {
  const r = cli(['match', '[a-c]+@(x|y)\\.com', 'abc@x.com', 'a@z.com']);
  assert.equal(r.code, 1);
  assert.match(r.out, /✔ 일치\s+"abc@x\.com"/);
  assert.match(r.out, /✘ 불일치\s+"a@z\.com"/);
  assert.match(r.out, /1\/2 일치/);
  assert.equal(cli(['match', '[a-c]+@(x|y)\\.com', 'abc@x.com', 'b@y.com']).code, 0);
});

test('cli: 패턴 오류 종료 코드 2', () => {
  const r = cli(['match', 'a(b|c', 'x']);
  assert.equal(r.code, 2);
  assert.match(r.err, /닫는 괄호 '\)' 가 없습니다 \(위치 5\)/);
  assert.match(r.err, /\n  a\(b\|c\n {7}\^/);
  assert.equal(cli(['nope']).code, 2);
  assert.equal(cli(['match', 'a', 'a', '--engine', 'xyz']).code, 2);
});

test('cli: match 엔진 선택', () => {
  const args = ['match', '(a|b)*abb', 'abb', 'ab', 'babb', '', 'abba', '--json'];
  const outs = ['nfa', 'dfa', 'min'].map((e) => JSON.parse(cli([...args, '--engine', e]).out).results);
  assert.deepEqual(outs[0], outs[1]);
  assert.deepEqual(outs[1], outs[2]);
  assert.deepEqual(outs[0].map((x) => x.match), [true, false, true, false, false]);
});

test('dfa: 상태 상한 (CLI)', () => {
  const p = '(a|b)*a(a|b){14}';
  const r = cli(['match', p, 'a' + 'b'.repeat(14), '--max-states', '1000']);
  assert.equal(r.code, 2);
  assert.match(r.err, /DFA 상태가 너무 많습니다/);
  const ok = cli(['match', p, 'a' + 'b'.repeat(14), '--engine', 'nfa', '--max-states', '1000']);
  assert.equal(ok.code, 0);
});

test('cli: search 파일', () => {
  const r = cli(['search', '\\d{3}-\\d{4}', '--file', 'samples/memo.txt']);
  assert.equal(r.code, 0);
  const rows = r.out.trim().split('\n').slice(1, -1).map((l) => l.trim().split(/\s+/));
  assert.deepEqual(rows, [['2', '8', '555-1234'], ['5', '14', '010-9876'], ['5', '25', '777-0000']]);
  // 열 번호 확인
  const lines = readFileSync(path.join(ROOT, 'samples/memo.txt'), 'utf8').split('\n');
  for (const [ln, col, m] of rows) assert.equal(lines[ln - 1].slice(col - 1, col - 1 + m.length), m);
  const none = cli(['search', 'zzz', '--file', 'samples/memo.txt']);
  assert.equal(none.code, 1);
  assert.match(none.out, /일치 없음/);
  assert.equal(cli(['search', 'a', '--file', 'samples/없음.txt']).code, 2);
});

test('cli: show', () => {
  const r = cli(['show', '(a|b)*abb']);
  assert.equal(r.code, 0);
  assert.match(r.out, /AST\n {2}cat\n/);
  assert.match(r.out, /상태 수: NFA \d+ · DFA \d+ · 최소 DFA 4/);
  assert.match(r.out, / →\s+0\s+1\s+0/);
  assert.match(r.out, /  \*\s+3\s+1\s+0/);
});

test('cli: show --dot', () => {
  for (const kind of ['nfa', 'dfa', 'min']) {
    const r = cli(['show', '(a|b)*abb', '--dot', '--kind', kind]);
    assert.equal(r.code, 0);
    assert.ok(r.out.startsWith('digraph'), kind);
    assert.equal((r.out.match(/\{/g) || []).length, (r.out.match(/\}/g) || []).length);
    assert.match(r.out, /\[shape=doublecircle\]/);
    if (kind === 'nfa') assert.match(r.out, /label="ε"/);
  }
});

test('cli: equiv 같음', () => {
  const r = cli(['equiv', '(a|b)*', '(a*b*)*']);
  assert.equal(r.code, 0);
  assert.match(r.out, /같은 언어입니다/);
});

test('cli: equiv 다름', () => {
  const r = cli(['equiv', 'a*b*', '(ab)*']);
  assert.equal(r.code, 1);
  assert.match(r.out, /최단 반례: "a"/);
  assert.match(r.out, /왼쪽만 받아들임/);
});

test('cli: json', () => {
  const m = JSON.parse(cli(['match', 'a+', 'aa', 'b', '--json']).out);
  assert.deepEqual(m.results, [{ input: 'aa', match: true }, { input: 'b', match: false }]);
  const s = JSON.parse(cli(['search', 'b+', 'abba cb', '--json']).out);
  assert.deepEqual(s.matches.map((x) => [x.start, x.end, x.text]), [[1, 3, 'bb'], [6, 7, 'b']]);
  const sh = JSON.parse(cli(['show', '(a|b)*abb', '--json']).out);
  assert.equal(sh.counts.min, 4);
  assert.equal(sh.ast.type, 'cat');
  const e1 = JSON.parse(cli(['equiv', 'a*b*', '(ab)*', '--json']).out);
  assert.equal(e1.equivalent, false);
  assert.equal(e1.counterexample, 'a');
  const e2 = JSON.parse(cli(['equiv', 'a|b', '[ab]', '--json']).out);
  assert.equal(e2.equivalent, true);
});

test('cli: bench', () => {
  const r = cli(['bench', '--min', '10', '--max', '22', '--step', '4', '--timeout', '500', '--json']);
  assert.equal(r.code, 0);
  const j = JSON.parse(r.out);
  assert.deepEqual(j.rows.map((x) => x.n), [10, 14, 18, 22]);
  for (const row of j.rows) {
    assert.equal(row.dfaMatch, false);
    if (row.regexpMs !== null) assert.equal(row.agree, true);
  }
  // 시간 초과 처리: 아주 짧은 제한이면 '시간 초과' 가 표시된다
  const t = cli(['bench', '--min', '27', '--max', '29', '--timeout', '50']);
  assert.equal(t.code, 0);
  assert.match(t.out, /시간 초과/);
  assert.match(t.out, /n\s+RegExp\(ms\)\s+DFA\(ms\)/);
});

test('cli: sample', () => {
  const r = cli(['sample', '(ab|c)*', '-n', '6', '--json']);
  const list = JSON.parse(r.out).samples;
  assert.deepEqual(list, ['', 'c', 'ab', 'cc', 'abc', 'cab']);
  for (const s of list) assert.ok(/^(?:(ab|c)*)$/.test(s));
  const empty = cli(['sample', '[]']);
  assert.equal(empty.code, 1);
  assert.match(empty.out, /빈 언어/);
});

test('docs: storyboard', () => {
  const html = readFileSync(path.join(ROOT, 'storyboard.html'), 'utf8');
  assert.ok(!/<script[^>]+src=|<link[^>]+href=|https?:\/\//i.test(html.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '')), '외부 의존성');
  const voidTags = new Set(['meta', 'br', 'img', 'input', 'hr', 'link', 'circle', 'line', 'path', 'rect', 'stop']);
  const stack = [];
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*?)(\/?)>/g;
  let m;
  const body = html.replace(/<!DOCTYPE[^>]*>/i, '').replace(/<pre>[\s\S]*?<\/pre>/g, (p) => p.replace(/<(?!\/?span)/g, '&lt;'));
  while ((m = re.exec(body))) {
    const [, close, tag, , self] = m;
    const t = tag.toLowerCase();
    if (self || (voidTags.has(t) && !close)) continue;
    if (close) assert.equal(stack.pop(), t, `닫는 태그 </${t}> 불일치`);
    else stack.push(t);
  }
  assert.deepEqual(stack, [], '닫히지 않은 태그');
  assert.equal((html.match(/class="scene"/g) || []).length, 6);
});
