'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const BENCH = path.join(__dirname, '..', 'tools', 'bench.js');
const run = (args) => spawnSync(process.execPath, [BENCH, ...args], { encoding: 'utf8' });

test('벤치마크 표 출력·재현성', () => {
  const a = run(['--games', '5', '--depth', '2', '--seed', '1']);
  assert.equal(a.status, 0, a.stderr);
  const lines = a.stdout.trim().split('\n');
  assert.match(lines[0], /5판, 시드 1~5, 깊이 2/);
  assert.match(lines[1], /평균 점수.*중앙값.*최대 타일 분포.*2048.*평균 수.*ms\/수/);
  assert.match(lines[2], /^AI\s/);
  assert.match(lines[3], /^무작위\s/);
  // ms/수 열(시간)을 제외한 결과가 같아야 함
  const strip = (s) => s.trim().split('\n').slice(2).map((l) => l.replace(/\s+[\d.]+$/, '')).join('\n');
  const b = run(['--games', '5', '--depth', '2', '--seed', '1']);
  assert.equal(strip(b.stdout), strip(a.stdout));
});

test('벤치마크 JSON', () => {
  const r = run(['--games', '3', '--depth', '1', '--seed', '7', '--json']);
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.equal(o.games, 3);
  assert.deepEqual(o.seeds, [7, 9]);
  assert.deepEqual(o.results.map((x) => x.strategy), ['AI', '무작위']);
  for (const x of o.results) {
    assert.equal(x.scores.length, 3);
    assert.ok(x.avgScore > 0 && x.avgMoves > 0);
    assert.equal(Object.values(x.maxTileDist).reduce((a, b) => a + b, 0), 3);
  }
});

test('잘못된 인자', () => {
  for (const args of [['--games', 'abc'], ['--depth', '9'], ['--foo'], ['--games']]) {
    const r = run(args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /^오류: /);
  }
});
