import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCalendar, LunarError, yearGapja, dayGapja, weekday, dayNumber, isoFromDay } from '../src/lunar.js';
import { occurrence, upcoming, nextAll, validateAnniv, ddayText } from '../src/anniv.js';
import { buildIcs, buildCsv, foldLine } from '../src/export.js';
import { encodeList, decodeList, readHash, shareUrl, loadSaved, save, sanitize } from '../src/state.js';

const data = JSON.parse(readFileSync(new URL('../data/lunar.json', import.meta.url)));
const samples = JSON.parse(readFileSync(new URL('./fixtures/samples.json', import.meta.url))).rows;
const cal = createCalendar(data);

test('범위: 양력 1900-01-31 – 2050-01-22', () => {
  assert.equal(cal.minSolar, '1900-01-31');
  assert.equal(cal.maxSolar, '2050-01-22');
});

test('파이썬판 기준값 302개와 음력 변환·간지 일치', () => {
  for (const r of samples) {
    const l = cal.toLunar(r.solar);
    assert.deepEqual([l.year, l.month, l.day, l.leap], r.lunar, r.solar);
    assert.equal(yearGapja(l.year).gapja + '년', r.yearGapja, r.solar);
    assert.equal(dayGapja(r.solar) + '일', r.dayGapja, r.solar);
    // 거꾸로 바꾸면 같은 양력
    assert.equal(cal.toSolar(l.year, l.month, l.day, l.leap), r.solar);
  }
});

test('A1: 2027-09-15 → 음력 8월 15일, 수요일, 정미년 양띠', () => {
  assert.deepEqual(cal.toLunar('2027-09-15'), { year: 2027, month: 8, day: 15, leap: false, monthDays: 29 });
  assert.equal(weekday('2027-09-15'), '수');
  assert.deepEqual(yearGapja(2027), { gapja: '정미', animal: '양' });
});

test('A2: 윤달 변환과 없는 윤달 오류', () => {
  assert.equal(cal.toSolar(2025, 6, 1, true), '2025-07-25');
  assert.throws(() => cal.toSolar(2026, 6, 1, true), (e) => e instanceof LunarError && e.code === 'noLeap' && /윤6월이 없습니다/.test(e.message));
});

test('A3: 없는 날짜·범위 밖·형식 오류', () => {
  assert.throws(() => cal.toSolar(2027, 1, 30), (e) => e.code === 'noDay' && /29일까지/.test(e.message));
  assert.throws(() => cal.toLunar('1899-12-31'), (e) => e.code === 'range');
  assert.throws(() => cal.toLunar('2050-01-23'), (e) => e.code === 'range');
  assert.throws(() => cal.toLunar('2027-02-30'), (e) => e.code === 'invalid');
  assert.throws(() => cal.toSolar(2050, 1, 1), (e) => e.code === 'range');
  assert.throws(() => cal.toSolar(2027, 13, 1), (e) => e.code === 'invalid');
});

test('dayNumber/isoFromDay 왕복', () => {
  for (const iso of ['1900-01-31', '2000-02-29', '2050-01-22']) assert.equal(isoFromDay(dayNumber(iso)), iso);
  assert.ok(Number.isNaN(dayNumber('2027-2-3')));
});

const mom = { id: 'm1', name: '어머니 생신', kind: 'birthday', month: 3, day: 12, leap: false, eve: false };

test('A4: 앞으로 10년, 오늘 이후만', () => {
  const list = upcoming(cal, mom, '2027-01-01', 10);
  assert.equal(list.length, 10);
  assert.equal(list[0].solar, '2027-04-18');
  assert.equal(list[0].lunarYear, 2027);
  assert.equal(list[9].lunarYear, 2036);
  // 올해 기념일이 지나면 내년부터
  assert.equal(upcoming(cal, mom, '2027-04-19', 1)[0].lunarYear, 2028);
  // 당일은 포함
  assert.equal(upcoming(cal, mom, '2027-04-18', 1)[0].solar, '2027-04-18');
});

test('A5: 30일이 없는 해는 그믐으로 당김', () => {
  const g = { id: 'g', name: '할아버지 제사', kind: 'memorial', month: 11, day: 30, leap: false, eve: false };
  let small = 0;
  for (let y = 1900; y <= 2049; y++) {
    const occ = occurrence(cal, g, y);
    const days = cal.monthInfo(y, 11, false).days;
    if (days === 29) {
      small++;
      assert.deepEqual(occ.rules, ['lastDay']);
      assert.equal(occ.lunar.day, 29);
    } else {
      assert.deepEqual(occ.rules, []);
    }
    assert.equal(cal.toLunar(occ.solar).month, 11);
  }
  assert.ok(small > 20);
});

test('A6: 윤달 기념일 — 윤달 있는 해는 윤달, 없는 해는 평달', () => {
  const a = { id: 'l', name: '윤달 생일', kind: 'birthday', month: 4, day: 5, leap: true, eve: false };
  const o2020 = occurrence(cal, a, 2020);
  assert.deepEqual(o2020.rules, []);
  assert.equal(o2020.solar, cal.toSolar(2020, 4, 5, true));
  const o2021 = occurrence(cal, a, 2021);
  assert.deepEqual(o2021.rules, ['leapToNormal']);
  assert.equal(o2021.solar, cal.toSolar(2021, 4, 5, false));
  // 윤달 + 30일 두 규칙이 겹치는 경우
  const b = { ...a, day: 30 };
  const o = occurrence(cal, b, 2021);
  assert.ok(o.rules.includes('leapToNormal'));
});

test('제사 전날 저녁 옵션: 지내는 날은 하루 앞', () => {
  const g = { id: 'g', name: '제사', kind: 'memorial', month: 3, day: 12, leap: false, eve: true };
  const [o] = upcoming(cal, g, '2027-01-01', 1);
  assert.equal(o.solar, '2027-04-18');
  assert.equal(o.observed, '2027-04-17');
  // 기일 당일이 오늘이어도 지내는 날(어제)이 지났으면 다음 해
  assert.equal(upcoming(cal, g, '2027-04-18', 1)[0].lunarYear, 2028);
});

test('A7: 다가오는 날 가까운 순, 오늘 표시', () => {
  const b = { id: 'b', name: '아버지 생신', kind: 'birthday', month: 11, day: 24, leap: false, eve: false };
  const rows = nextAll(cal, [mom, b], '2027-01-01');
  assert.equal(rows[0].anniv.name, '아버지 생신');
  assert.equal(rows[0].occ.solar, '2027-01-01'); // 2027-01-01 = 음력 2026-11-24
  assert.equal(ddayText(rows[0].diff), '오늘');
  assert.equal(ddayText(rows[1].diff), 'D-107');
});

test('표 끝: 2049년 이후는 만들지 않는다', () => {
  const list = upcoming(cal, mom, '2045-01-01', 20);
  assert.equal(list.at(-1).lunarYear, 2049);
  assert.equal(list.length, 5);
});

test('입력 검사', () => {
  assert.deepEqual(validateAnniv(mom), {});
  const e = validateAnniv({ name: ' ', kind: 'birthday', month: 13, day: 31 });
  assert.ok(e.name && e.month && e.day);
});

test('A9: ICS — 일정 수·날짜·줄 접기', () => {
  const items = upcoming(cal, mom, '2027-01-01', 10).map((occ) => ({ anniv: mom, occ }));
  const ics = buildIcs(items, '20270101T000000Z');
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 10);
  assert.match(ics, /DTSTART;VALUE=DATE:20270418\r\nDTEND;VALUE=DATE:20270419/);
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.equal(foldLine('가'.repeat(40)).split('\r\n ').join(''), '가'.repeat(40));
  const csv = buildCsv(items);
  assert.equal(csv.trim().split('\r\n').length, 11);
  assert.match(csv, /어머니 생신,생일,음력 3월 12일,2027,3월 12일,2027-04-18,일,2027-04-18,/);
});

test('A8: 공유 주소·저장 왕복, 잘못된 값은 버림', () => {
  const list = [mom, { id: 'x', name: 'a.b~c', kind: 'memorial', month: 11, day: 30, leap: true, eve: true }];
  const dec = decodeList(encodeList(list));
  assert.deepEqual(dec.map(({ id, ...r }) => r), list.map(({ id, ...r }) => r));
  const url = shareUrl('https://x/', [mom], 20);
  const h = readHash(url.split('#')[1]);
  assert.equal(h.years, 20);
  assert.equal(h.list[0].name, '어머니 생신');
  assert.deepEqual(readHash('#a=z.13.40.0.0.x').list, []);
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.ok(save(storage, [mom], 5));
  assert.deepEqual(loadSaved(storage), { list: [mom], years: 5 });
  assert.deepEqual(loadSaved({ getItem: () => '{bad' }).list, []);
  assert.equal(sanitize([{ name: 'x', kind: 'birthday', month: 0, day: 1 }]).length, 0);
});

test('명절 이름 = python-holidays 한국 공휴일 이름(2000–2049, 설·추석 연휴·부처님오신날)', async () => {
  const { feastName } = await import('../src/feasts.js');
  const kr = JSON.parse(readFileSync(new URL('./fixtures/kr_feasts.json', import.meta.url))).days;
  assert.equal(Object.keys(kr).length, 350); // 50년 × 7일
  for (const [iso, name] of Object.entries(kr)) assert.equal(feastName(cal, iso), name, iso);
  // 반대로: 화면이 설·추석 연휴·부처님오신날로 표시하는 날은 모두 python-holidays 에 있다
  let n = 0;
  for (let d = dayNumber('2000-01-01'); d <= dayNumber('2049-12-31'); d++) {
    const name = feastName(cal, isoFromDay(d));
    if (name && /설날|추석|부처님/.test(name)) {
      n++;
      assert.equal(kr[isoFromDay(d)], name, isoFromDay(d));
    }
  }
  assert.equal(n, Object.keys(kr).length);
  assert.equal(feastName(cal, '1900-01-30'), null);
});
