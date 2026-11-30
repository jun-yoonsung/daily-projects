'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const D = require('../diff.js');

const ROOT = path.join(__dirname, '..');
const lines = (arr) => arr.join('\n') + '\n';

function rebuild(ops) {
  const a = [], b = [];
  for (const op of ops) {
    if (op.type !== 'insert') a.push(op.aText);
    if (op.type !== 'delete') b.push(op.bText);
  }
  return [a, b];
}

// 재현 가능한 의사 난수
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

test('splitLines', () => {
  assert.deepEqual(D.splitLines(''), []);
  assert.deepEqual(D.splitLines('a\r\nb\r\n'), ['a', 'b']);
  assert.deepEqual(D.splitLines('a\nb'), ['a', 'b']);
  assert.deepEqual(D.splitLines('a\n\n'), ['a', '']);
  assert.ok(D.splitLines('x\r\ny').every((l) => !l.includes('\r')));
});

test('identical texts', () => {
  const t = lines(['one', 'two', 'three']);
  const ops = D.diffLines(t, t);
  assert.equal(ops.length, 3);
  assert.ok(ops.every((o) => o.type === 'equal'));
});

test('empty side', () => {
  const t = lines(['a', 'b', 'c']);
  assert.deepEqual(D.diffLines('', t).map((o) => o.type), ['insert', 'insert', 'insert']);
  assert.deepEqual(D.diffLines(t, '').map((o) => o.type), ['delete', 'delete', 'delete']);
  assert.deepEqual(D.diffLines('', ''), []);
});

test('minimal edit script', () => {
  const ops = D.diffLines(lines('ABCABBA'.split('')), lines('CBABAC'.split('')));
  const edits = ops.filter((o) => o.type !== 'equal').length;
  assert.equal(edits, 5);
  const [a, b] = rebuild(ops);
  assert.equal(a.join(''), 'ABCABBA');
  assert.equal(b.join(''), 'CBABAC');
});

test('reconstruct (random 200 cases)', () => {
  const r = rng(42);
  const alphabet = ['a', 'b', 'c', 'd', 'e', ''];
  for (let t = 0; t < 200; t++) {
    const gen = () => Array.from({ length: Math.floor(r() * 25) }, () => alphabet[Math.floor(r() * alphabet.length)]);
    const A = gen(), B = gen();
    const ops = D.diffLines(A.length ? lines(A) : '', B.length ? lines(B) : '');
    const [a, b] = rebuild(ops);
    assert.deepEqual(a, A, `case ${t} 원본 복원`);
    assert.deepEqual(b, B, `case ${t} 수정본 복원`);
    // 인덱스가 순서대로 증가하는지
    let ai = 0, bi = 0;
    for (const op of ops) {
      if (op.aIndex != null) assert.equal(op.aIndex, ai++);
      if (op.bIndex != null) assert.equal(op.bIndex, bi++);
    }
  }
});

test('side-by-side pairs change', () => {
  const rows = D.toSideBySide(D.diffLines(lines(['x', 'old', 'y']), lines(['x', 'new', 'y'])));
  assert.deepEqual(rows.map((r) => r.kind), ['equal', 'change', 'equal']);
  assert.equal(rows[1].left.text, 'old');
  assert.equal(rows[1].right.text, 'new');
  assert.equal(rows[1].left.no, 2);
  assert.equal(rows[1].right.no, 2);
});

test('side-by-side uneven block', () => {
  const rows = D.toSideBySide(D.diffLines(lines(['x', 'p', 'q', 'y']), lines(['x', 'r', 'y'])));
  assert.deepEqual(rows.map((r) => r.kind), ['equal', 'change', 'delete', 'equal']);
  assert.equal(rows[2].right, null);
  assert.equal(rows[2].left.text, 'q');
});

test('diffWords', () => {
  const w = D.diffWords('the quick brown fox', 'the slow brown fox');
  assert.deepEqual(w, [
    { type: 'equal', text: 'the ' },
    { type: 'delete', text: 'quick' },
    { type: 'insert', text: 'slow' },
    { type: 'equal', text: ' brown fox' },
  ]);
  // 한글 토큰
  const k = D.diffWords('date: 11-29', 'date: 11-30');
  assert.deepEqual(k.filter((x) => x.type !== 'equal').map((x) => x.text), ['29', '30']);
});

test('ignoreWhitespace', () => {
  const a = lines(['if (x) {', 'return  1;', '}']);
  const b = lines(['if (x) {', '    return 1;', '}']);
  assert.equal(D.diffLines(a, b).filter((o) => o.type !== 'equal').length, 2);
  const ops = D.diffLines(a, b, { ignoreWhitespace: true });
  assert.ok(ops.every((o) => o.type === 'equal'));
  assert.equal(ops[1].text, '    return 1;');
  assert.equal(ops[1].aText, 'return  1;');
});

test('ignoreCase', () => {
  const ops = D.diffLines('Hello World\n', 'hello world\n', { ignoreCase: true });
  assert.deepEqual(ops.map((o) => o.type), ['equal']);
  assert.equal(D.diffLines('Hello\n', 'hello\n')[0].type, 'delete');
});

test('stats', () => {
  const s = D.stats(D.diffLines(lines(['a', 'b', 'c', 'd']), lines(['a', 'b', 'X', 'd'])));
  assert.deepEqual(s, { added: 1, removed: 1, unchanged: 3, similarity: 75 });
});

test('stats empty', () => {
  assert.equal(D.stats(D.diffLines('', '')).similarity, 100);
  assert.equal(D.stats(D.diffLines('a\n', '')).similarity, 0);
});

const ten = Array.from({ length: 10 }, (_, i) => 'line' + (i + 1));

test('unified patch hunk', () => {
  const b = ten.slice(); b[4] = 'CHANGED';
  const p = D.toUnifiedPatch(D.diffLines(lines(ten), lines(b)));
  const expected = [
    '--- a', '+++ b', '@@ -2,7 +2,7 @@',
    ' line2', ' line3', ' line4', '-line5', '+CHANGED', ' line6', ' line7', ' line8', '',
  ].join('\n');
  assert.equal(p, expected);
});

test('unified patch merge', () => {
  const count = (p) => (p.match(/^@@ /gm) || []).length;
  const src = Array.from({ length: 30 }, (_, i) => 'L' + i);
  const b6 = src.slice(); b6[5] = 'X'; b6[12] = 'Y'; // 사이 동일 6줄
  assert.equal(count(D.toUnifiedPatch(D.diffLines(lines(src), lines(b6)))), 1);
  const b7 = src.slice(); b7[5] = 'X'; b7[13] = 'Y'; // 사이 동일 7줄
  assert.equal(count(D.toUnifiedPatch(D.diffLines(lines(src), lines(b7)))), 2);
});

test('unified patch identical', () => {
  assert.equal(D.toUnifiedPatch(D.diffLines(lines(ten), lines(ten))), '');
});

function hasGnuPatch() {
  try { execFileSync('patch', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
}

test('patch applies with GNU patch', { skip: !hasGnuPatch() && 'patch 명령 없음' }, () => {
  const r = rng(7);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tdv-'));
  try {
    const words = ['alpha', 'beta', 'gamma', 'delta', '가나다', '', 'x y z'];
    for (let t = 0; t < 30; t++) {
      const gen = (n) => Array.from({ length: n }, () => words[Math.floor(r() * words.length)] + (r() < 0.3 ? ' ' + t : ''));
      const A = gen(5 + Math.floor(r() * 40));
      const B = A.filter(() => r() > 0.15).flatMap((l) => (r() < 0.1 ? [l, 'new ' + t] : [r() < 0.1 ? l + '!' : l]));
      const aText = A.length ? lines(A) : '';
      const bText = B.length ? lines(B) : '';
      const ops = D.diffLines(aText, bText);
      const patch = D.toUnifiedPatch(ops);
      if (!patch) { assert.equal(aText, bText); continue; }
      const f = path.join(dir, 'f.txt');
      fs.writeFileSync(f, aText);
      fs.writeFileSync(path.join(dir, 'p.diff'), patch);
      execFileSync('patch', ['-s', '--no-backup-if-mismatch', f, path.join(dir, 'p.diff')], { stdio: 'pipe' });
      assert.equal(fs.readFileSync(f, 'utf8'), bText, `case ${t}`);
    }
    // 마지막 줄바꿈 없는 경우
    const f = path.join(dir, 'g.txt');
    fs.writeFileSync(f, 'a\nb');
    const ops = D.diffLines('a\nb', 'a\nc');
    fs.writeFileSync(path.join(dir, 'q.diff'), D.toUnifiedPatch(ops, { aEndsNL: false, bEndsNL: false }));
    execFileSync('patch', ['-s', '--no-backup-if-mismatch', f, path.join(dir, 'q.diff')], { stdio: 'pipe' });
    assert.equal(fs.readFileSync(f, 'utf8'), 'a\nc');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('no external refs', () => {
  for (const name of ['index.html', 'diff.js', 'storyboard.html']) {
    const src = fs.readFileSync(path.join(ROOT, name), 'utf8');
    assert.doesNotMatch(src, /(src|href)\s*=\s*["']?\s*https?:/i, name);
    assert.doesNotMatch(src, /@import|url\(\s*["']?https?:/i, name);
    assert.doesNotMatch(src, /fetch\(|XMLHttpRequest/, name);
  }
});

test('performance 2000 lines', () => {
  const r = rng(99);
  const A = Array.from({ length: 2000 }, (_, i) => `row ${i} ${Math.floor(r() * 1e6)}`);
  const B = A.map((l, i) => (r() < 0.05 ? l + ' edited' : l));
  const t0 = process.hrtime.bigint();
  const ops = D.diffLines(lines(A), lines(B));
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  const [a, b] = rebuild(ops);
  assert.deepEqual(a, A);
  assert.deepEqual(b, B);
  assert.ok(ms < 1000, `${ms.toFixed(1)}ms`);
});

// ---- F11 / F12: 접기 · 변경 블록 ----
const eqLines = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
const unfold = (items) => items.flatMap((it) => (it.fold ? it.rows : [it]));
const shape = (items) => items.map((it) => (it.fold ? `F${it.hidden}` : it.kind[0])).join(' ');

test('foldRows middle', () => {
  const A = ['x', ...eqLines('m', 20), 'y'];
  const B = ['X', ...eqLines('m', 20), 'Y'];
  const rows = D.compare(lines(A), lines(B)).rows;
  const items = D.foldRows(rows);
  assert.equal(shape(items), 'c e e e F14 e e e c');
  const f = items.find((it) => it.fold);
  assert.equal(f.id, 4); // 원래 행 인덱스: change(0) + 문맥 3줄(1..3) 다음
  assert.equal(f.rows[0].left.no, 5);
  assert.equal(f.rows[13].left.no, 18);
});

test('foldRows edges', () => {
  const A = [...eqLines('s', 10), 'x', ...eqLines('e', 10)];
  const B = [...eqLines('s', 10), 'X', ...eqLines('e', 10)];
  const items = D.foldRows(D.compare(lines(A), lines(B)).rows);
  assert.equal(shape(items), 'F7 e e e c e e e F7');
  assert.equal(items[0].id, 0);
  // context 옵션
  assert.equal(shape(D.foldRows(D.compare(lines(A), lines(B)).rows, { context: 1 })), 'F9 e c e F9');
});

test('foldRows small gap & roundtrip', () => {
  // 사이 동일 9줄: 3+3 문맥 → 숨김 3 (< 4) → 접지 않음
  const A = ['x', ...eqLines('m', 9), 'y'];
  const B = ['X', ...eqLines('m', 9), 'Y'];
  const rows = D.compare(lines(A), lines(B)).rows;
  const items = D.foldRows(rows);
  assert.ok(items.every((it) => !it.fold));
  assert.equal(items.length, rows.length);
  // 사이 동일 10줄 → 숨김 4 → 접음
  const rows2 = D.compare(lines(['x', ...eqLines('m', 10), 'y']), lines(['X', ...eqLines('m', 10), 'Y'])).rows;
  assert.equal(shape(D.foldRows(rows2)), 'c e e e F4 e e e c');
  // 변경 없음 → 그대로
  const same = D.compare('a\nb\n', 'a\nb\n').rows;
  assert.deepEqual(D.foldRows(same), same);
  // 무작위 왕복: 펼치면 원래 배열과 같다
  const r = rng(7);
  for (let t = 0; t < 100; t++) {
    const base = Array.from({ length: 60 }, (_, i) => 'L' + i);
    const mod = base.filter(() => r() > 0.05).map((l) => (r() < 0.05 ? l + '!' : l));
    const rr = D.compare(lines(base), lines(mod)).rows;
    assert.deepEqual(unfold(D.foldRows(rr)), rr);
  }
});

test('changeBlocks', () => {
  const rows = D.compare(lines(['a', 'b', 'c', 'd', 'e', 'f']), lines(['a', 'B', 'C', 'd', 'e', 'f', 'g'])).rows;
  // 행: e c c e e e i
  assert.deepEqual(D.changeBlocks(rows), [1, 6]);
  assert.deepEqual(D.changeBlocks(D.compare('a\n', 'a\n').rows), []);
  assert.deepEqual(D.changeBlocks(D.compare('', 'x\ny\n').rows), [0]);
});
