import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/parse.js';
import { nextRuns, runsBetween, weekGrid, parseLocal, parseOffset, UsageError } from '../src/schedule.js';

const KST = 540;
const at = (s, off = KST) => parseLocal(s, off);
const locals = (runs) => runs.map((r) => r.local);

test('next: 15분 간격 (A5-1)', () => {
  const runs = nextRuns(parse('*/15 * * * *'), { from: at('2026-12-02 10:07'), count: 5, offsetMin: KST });
  assert.deepEqual(locals(runs), [
    '2026-12-02 10:15', '2026-12-02 10:30', '2026-12-02 10:45', '2026-12-02 11:00', '2026-12-02 11:15',
  ]);
});

test('next: 기준 시각 제외 (A5-2)', () => {
  const runs = nextRuns(parse('*/15 * * * *'), { from: at('2026-12-02 10:15'), count: 1, offsetMin: KST });
  assert.deepEqual(locals(runs), ['2026-12-02 10:30']);
  // 초 단위가 있어도 같은 분은 제외
  const r2 = nextRuns(parse('* * * * *'), { from: new Date(at('2026-12-02 10:15').getTime() + 30_000), count: 1, offsetMin: KST });
  assert.deepEqual(locals(r2), ['2026-12-02 10:16']);
});

test('next: 일·요일 OR (A5-3)', () => {
  const runs = nextRuns(parse('0 9 1 * 1'), { from: at('2026-12-02 00:00'), count: 5, offsetMin: KST });
  assert.deepEqual(runs.map((r) => r.label), [
    '2026-12-07 09:00 (월)', '2026-12-14 09:00 (월)', '2026-12-21 09:00 (월)', '2026-12-28 09:00 (월)', '2027-01-01 09:00 (금)',
  ]);
  // 한쪽만 '*' 이면 AND 가 아니라 지정한 쪽만 적용
  const onlyDow = nextRuns(parse('0 9 * * 1'), { from: at('2026-12-02 00:00'), count: 1, offsetMin: KST });
  assert.deepEqual(locals(onlyDow), ['2026-12-07 09:00']);
});

test('next: 말일과 윤년 (A5-4)', () => {
  const r31 = nextRuns(parse('0 0 31 * *'), { from: at('2026-12-02 00:00'), count: 4, offsetMin: KST });
  assert.deepEqual(locals(r31), ['2026-12-31 00:00', '2027-01-31 00:00', '2027-03-31 00:00', '2027-05-31 00:00']);
  const r29 = nextRuns(parse('0 0 29 2 *'), { from: at('2026-01-01 00:00'), count: 2, offsetMin: KST });
  assert.deepEqual(locals(r29), ['2028-02-29 00:00', '2032-02-29 00:00']);
});

test('next: 불가능한 날짜 (A5-5)', () => {
  const t0 = performance.now();
  const runs = nextRuns(parse('0 0 30 2 *'), { from: at('2026-12-02 00:00'), count: 5, offsetMin: KST });
  const ms = performance.now() - t0;
  assert.equal(runs.length, 0);
  assert.ok(ms < 1000, `${ms}ms`);
});

test('next: 시간대 오프셋 (A5-6)', () => {
  const from = new Date('2026-12-02T00:00:00Z'); // KST 09:00, UTC 00:00
  const p = parse('0 12 * * *');
  const kst = nextRuns(p, { from, count: 1, offsetMin: KST });
  const utc = nextRuns(p, { from, count: 1, offsetMin: 0 });
  assert.equal(kst[0].iso, '2026-12-02T12:00:00+09:00');
  assert.equal(utc[0].iso, '2026-12-02T12:00:00+00:00');
  assert.equal(kst[0].date.toISOString(), '2026-12-02T03:00:00.000Z');
  assert.equal(utc[0].date.toISOString(), '2026-12-02T12:00:00.000Z');
  const ny = nextRuns(p, { from, count: 1, offsetMin: parseOffset('-05:00') });
  // UTC 00:00 = 뉴욕 12-01 19:00 이므로 다음 정오는 12-02
  assert.equal(ny[0].iso, '2026-12-02T12:00:00-05:00');
  assert.equal(parseOffset('UTC'), 0);
  assert.equal(parseOffset(undefined), 540);
  assert.throws(() => parseOffset('9'), UsageError);
});

test('next: 성능 (A5-7)', () => {
  const t0 = performance.now();
  const runs = nextRuns(parse('* * * * *'), { from: at('2026-12-31 23:00'), count: 1000, offsetMin: KST });
  const ms = performance.now() - t0;
  assert.equal(runs.length, 1000);
  for (let i = 1; i < runs.length; i += 1) {
    assert.equal(runs[i].date - runs[i - 1].date, 60_000);
  }
  assert.ok(ms < 500, `${ms}ms`);
});

test('next: 월 건너뛰기와 연도 넘김', () => {
  const runs = nextRuns(parse('0 0 1 3,6 *'), { from: at('2026-12-02 00:00'), count: 3, offsetMin: KST });
  assert.deepEqual(locals(runs), ['2027-03-01 00:00', '2027-06-01 00:00', '2028-03-01 00:00']);
});

test('between: 하루 24회 (AO1-1)', () => {
  const res = runsBetween(parse('0 * * * *'), { from: at('2026-12-02 00:00'), to: at('2026-12-03 00:00'), offsetMin: KST, limit: 3 });
  assert.equal(res.total, 24);
  assert.equal(res.runs.length, 3);
  assert.equal(res.runs[0].local, '2026-12-02 00:00'); // 시작 포함
  const none = runsBetween(parse('0 * * * *'), { from: at('2026-12-02 00:00'), to: at('2026-12-02 00:00'), offsetMin: KST });
  assert.equal(none.total, 0);
});

test('week: 평일 업무시간 (AO2-1)', () => {
  const wk = weekGrid(parse('*/30 9-17 * * 1-5'), { from: at('2026-12-02'), offsetMin: KST });
  assert.equal(wk.total, 90);
  assert.equal(wk.days[0].date, '2026-11-30');
  assert.equal(wk.days[0].dow, '월');
  assert.equal(wk.days[6].dow, '일');
  for (let di = 0; di < 7; di += 1) {
    for (let h = 0; h < 24; h += 1) {
      const expected = di < 5 && h >= 9 && h <= 17 ? 2 : 0;
      assert.equal(wk.grid[di][h], expected, `${di}/${h}`);
    }
  }
});

test('parseLocal: 잘못된 시각 거부', () => {
  assert.throws(() => parseLocal('2026-02-30 00:00', KST), UsageError);
  assert.throws(() => parseLocal('2026/12/02', KST), UsageError);
  assert.throws(() => parseLocal('2026-12-02 24:00', KST), UsageError);
});

test('next: 분 단위 무차별 탐색과 대조 (무작위 표현식 200개)', () => {
  // 시드 고정 의사 난수 (mulberry32)
  let s = 20261202;
  const rnd = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const gen = [
    ['*', '*/7', '0', '5,35', '10-20', '0-59/13'],
    ['*', '*/5', '9', '0,12', '8-10', '22-23'],
    ['*', '1', '15', '31', '1-7', '*/10', '29,30'],
    ['*', '2', '1,6', '*/3', '11-12'],
    ['*', '0', '1-5', '6,0', '7', 'MON,WED', '*/2'],
  ];
  const brute = (p, fromMs, count) => {
    const f = p.fields;
    const out = [];
    let w = Math.floor((fromMs + KST * 60_000) / 60_000) * 60_000 + 60_000;
    const end = w + 3 * 366 * 86_400_000;
    for (; w < end && out.length < count; w += 60_000) {
      const d = new Date(w);
      if (!f.minute.values.includes(d.getUTCMinutes()) || !f.hour.values.includes(d.getUTCHours())) continue;
      if (!f.month.values.includes(d.getUTCMonth() + 1)) continue;
      const domOk = f.dom.values.includes(d.getUTCDate());
      const dowOk = f.dow.values.includes(d.getUTCDay());
      const dayOk = f.dom.star && f.dow.star ? true : f.dom.star ? dowOk : f.dow.star ? domOk : domOk || dowOk;
      if (dayOk) out.push(w - KST * 60_000);
    }
    return { out, endMs: end - KST * 60_000 };
  };
  const from = at('2026-12-02 10:07');
  for (let i = 0; i < 200; i += 1) {
    const expr = gen.map(pick).join(' ');
    const p = parse(expr);
    const slow = brute(p, from.getTime(), 8);
    // 무차별 탐색은 약 3년 창만 보므로 그 안에 들어오는 결과끼리 비교
    const fast = nextRuns(p, { from, count: 8, offsetMin: KST }).map((r) => r.date.getTime()).filter((t) => t < slow.endMs);
    assert.deepEqual(fast, slow.out, expr);
  }
});
