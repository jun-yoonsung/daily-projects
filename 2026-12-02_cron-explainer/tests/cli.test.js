// 실제 프로세스를 띄워 CLI 동작과 종료 코드를 확인한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/cronx.js', import.meta.url));
const cronx = (...args) => {
  const r = spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', env: { ...process.env, TZ: 'America/Los_Angeles' } });
  return { code: r.status, out: r.stdout, err: r.stderr };
};

test('cli: explain (A6-1)', () => {
  const r = cronx('explain', '*/15 9-18 * * 1-5');
  assert.equal(r.code, 0);
  assert.match(r.out, /평일\(월~금\) 9시부터 18시까지 15분마다/);
  assert.match(r.out, /필드\s+원문\s+해석/);
  assert.match(r.out, /요일\s+1-5\s+월~금/);
});

test('cli: next (A6-2)', () => {
  const r = cronx('next', '@daily', '--from', '2026-12-02 10:00', '--count', '3');
  assert.equal(r.code, 0);
  assert.match(r.out, /1\. 2026-12-03 00:00 \(목\)/);
  assert.match(r.out, /2\. 2026-12-04 00:00 \(금\)/);
  assert.match(r.out, /3\. 2026-12-05 00:00 \(토\)/);
  // 실행 환경 TZ(로스앤젤레스)와 무관하게 기본 +09:00 기준
  assert.match(r.out, /UTC\+09:00/);
});

test('cli: check (A6-3)', () => {
  const bad = cronx('check', '60 * * * *');
  assert.equal(bad.code, 1);
  assert.match(bad.err, /분 필드의 '60'은\(는\) 허용 범위\(0–59\)를 벗어났습니다/);
  const ok = cronx('check', '0 3 * * SUN');
  assert.equal(ok.code, 0);
  assert.match(ok.out, /올바른 표현식입니다: 매주 일요일 오전 3시 00분/);
});

test('cli: json 출력 (A6-4)', () => {
  const r = cronx('next', '@daily', '--from', '2026-12-02 10:00', '--count', '2', '--json');
  assert.equal(r.code, 0);
  const j = JSON.parse(r.out);
  assert.equal(j.expression, '@daily');
  assert.equal(j.normalized, '0 0 * * *');
  assert.equal(j.description, '매일 자정(0시 00분)');
  assert.equal(j.timezone, '+09:00');
  assert.deepEqual(j.runs, ['2026-12-03T00:00:00+09:00', '2026-12-04T00:00:00+09:00']);
  const ex = JSON.parse(cronx('explain', '0 9 * * 1', '--json').out);
  assert.equal(ex.fields.length, 5);
  const chk = cronx('check', '* * * * 9', '--json');
  assert.equal(chk.code, 1);
  assert.equal(JSON.parse(chk.out).valid, false);
});

test('cli: 사용법 오류와 도움말 (A6-5)', () => {
  for (const args of [
    ['next', '* * * * *', '--count', 'abc'],
    ['next', '* * * * *', '--tz', '9'],
    ['frobnicate', '* * * * *'],
    ['next', '* * * * *', '--bogus'],
    ['next'],
    [],
    ['next', '*', '*', '*', '*', '*'],
  ]) {
    const r = cronx(...args);
    assert.equal(r.code, 2, `args=${JSON.stringify(args)}`);
    assert.match(r.err, /사용법 오류/);
  }
  const h = cronx('--help');
  assert.equal(h.code, 0);
  assert.match(h.out, /사용법:/);
});

test('cli: between / week', () => {
  const b = cronx('between', '0 * * * *', '2026-12-02 00:00', '2026-12-03 00:00', '--limit', '3');
  assert.equal(b.code, 0);
  assert.match(b.out, /총 24회/);
  assert.match(b.out, /… 외 21회/);
  const w = cronx('week', '*/30 9-17 * * 1-5', '--from', '2026-12-02');
  assert.equal(w.code, 0);
  assert.match(w.out, /11-30 월  \. \. \. \. \. \. \. \. \. 2 2 2 2 2 2 2 2 2 \. \. \. \. \. \./);
  assert.match(w.out, /합계 90회/);
  const tz = cronx('next', '0 12 * * *', '--from', '2026-12-02 00:00', '--tz', 'UTC', '--count', '1', '--json');
  assert.deepEqual(JSON.parse(tz.out).runs, ['2026-12-02T12:00:00+00:00']);
});
