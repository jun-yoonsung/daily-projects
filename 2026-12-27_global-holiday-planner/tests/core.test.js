import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  parseISO, addDays, weekdayOf, makeCountry, dayStatus, combinedDay, reasonText, commonWorkdays,
  addBusinessDays, businessDaysBetween, monthGrid, shiftMonth, holidaysOfYear, upcomingHolidays,
  holidaysCSV, holidaysICS, singleEventICS, searchCountries, canAdd, encodeState, decodeState, todayISO,
  groupByWeek, longestRuns, commonCSV, josa,
} from '../src/core.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const index = JSON.parse(readFileSync(join(root, 'data/index.json'), 'utf8'));
const info = Object.fromEntries(index.countries.map((c) => [c.code, c]));
const load = (code) => makeCountry(JSON.parse(readFileSync(join(root, 'data/c', `${code}.json`), 'utf8')), info[code]);
const B = { min: '2024-01-01', max: '2030-12-31' };
const KR = load('KR'), US = load('US'), CN = load('CN'), SA = load('SA'), LK = load('LK'), UA = load('UA');

test('날짜 파싱은 형식과 실제 날짜를 검사한다', () => {
  assert.equal(parseISO('2026-02-29'), null);
  assert.equal(parseISO('2026-2-1'), null);
  assert.equal(parseISO('abc'), null);
  assert.ok(parseISO('2028-02-29'));
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(weekdayOf('2026-12-27'), 0);
  assert.equal(todayISO(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('하루 상태: 공휴일·주말·주말 근무일·자료 없음', () => {
  assert.equal(dayStatus(KR, '2026-09-25').type, 'holiday');
  assert.equal(dayStatus(KR, '2026-09-25').holidays[0].ko, '추석');
  assert.equal(dayStatus(KR, '2026-12-26').type, 'weekend');
  assert.equal(dayStatus(KR, '2026-12-28').type, 'work');
  assert.equal(dayStatus(CN, '2026-10-10').type, 'weekend-work');
  assert.equal(dayStatus(CN, '2026-10-10').working, true);
  // 사우디: 금·토 주말, 일요일 근무
  assert.equal(dayStatus(SA, '2026-12-25').type, 'weekend');
  assert.equal(dayStatus(SA, '2026-12-27').type, 'work');
  assert.equal(dayStatus(LK, '2028-03-01').type, 'nodata');
  assert.equal(dayStatus(UA, '2026-01-01').type, 'work');
  // 주말에 겹친 공휴일은 휴일로 표시하고 주말 표시도 남긴다
  const s = dayStatus(KR, '2026-03-01');
  assert.equal(s.type, 'holiday');
  assert.equal(s.weekend, true);
  assert.equal(dayStatus(KR, '2026-03-02').holidays[0].observed, true);
});

test('여러 나라 조합과 이유 문장', () => {
  const d = combinedDay([KR, US], '2026-12-25');
  assert.equal(d.allWorking, false);
  assert.equal(d.off.length, 2);
  assert.match(reasonText(d.off[0]), /대한민국 기독탄신일/);
  assert.match(reasonText(d.off[1]), /미국 Christmas Day/);
  assert.equal(combinedDay([KR, US], '2026-12-28').allWorking, true);
  assert.equal(combinedDay([], '2026-12-28').allWorking, false);
});

test('공통 근무일: KR·US 2026-12-21 ~ 2027-01-03 = 8일(파이썬 손 계산과 같음)', () => {
  const r = commonWorkdays([KR, US], '2026-12-21', '2027-01-03', B);
  assert.equal(r.total, 14);
  assert.deepEqual(r.working.map((d) => d.iso), ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
  assert.equal(r.notWorking.length, 6);
});

test('공통 근무일 입력 검사', () => {
  assert.equal(commonWorkdays([KR], '2026-12-31', '2026-12-01', B).error, 'end');
  assert.equal(commonWorkdays([KR], '2026-13-01', '2026-12-01', B).error, 'start');
  assert.equal(commonWorkdays([KR], '2023-12-01', '2024-01-05', B).error, 'start');
  assert.equal(commonWorkdays([KR], '2026-01-01', '2027-06-01', B).error, 'end');
  assert.equal(commonWorkdays([], '2026-01-01', '2026-01-02', B).error, 'countries');
});

test('영업일 더하기: 중국 국경절과 주말 근무일 반영', () => {
  const r = addBusinessDays([CN], '2026-09-25', 10, B);
  assert.equal(r.result, '2026-10-15');
  assert.ok(r.skipped.some((d) => d.iso === '2026-10-01'));
  assert.ok(!r.skipped.some((d) => d.iso === '2026-10-10'));
  // 0 이면 그날이 영업일이면 그대로, 아니면 다음 영업일
  assert.equal(addBusinessDays([KR], '2026-12-28', 0, B).result, '2026-12-28');
  assert.equal(addBusinessDays([KR], '2026-12-26', 0, B).result, '2026-12-28');
  // 여러 나라 기준
  assert.equal(addBusinessDays([KR, US], '2026-12-23', 2, B).result, '2026-12-28');
});

test('영업일 입력 검사와 범위 초과', () => {
  assert.equal(addBusinessDays([KR], '2026-12-01', -1, B).error, 'n');
  assert.equal(addBusinessDays([KR], '2026-12-01', 1.5, B).error, 'n');
  assert.equal(addBusinessDays([KR], '2026-12-01', '', B).error, 'n');
  assert.equal(addBusinessDays([KR], '2026-12-01', 501, B).error, 'n');
  assert.equal(addBusinessDays([KR], '2026-12-01', '3', B).result, '2026-12-04');
  assert.equal(addBusinessDays([KR], '2030-12-30', 5, B).error, 'range');
  assert.equal(addBusinessDays([LK], '2027-12-29', 5, B).error, 'range');
});

test('두 날짜 사이 영업일(양 끝 포함, 순서 바뀌어도 같음)', () => {
  assert.equal(businessDaysBetween([KR], '2026-09-01', '2026-09-30', B).count, 20);
  assert.equal(businessDaysBetween([KR], '2026-09-30', '2026-09-01', B).count, 20);
  assert.equal(businessDaysBetween([LK], '2027-12-01', '2028-01-31', B).error, 'range');
});

test('달력 격자와 달 이동', () => {
  const g = monthGrid(2027, 1);
  assert.equal(g[0][5], '2027-01-01'); // 2027-01-01 은 금요일
  assert.equal(g.flat().filter(Boolean).length, 31);
  assert.ok(g.every((w) => w.length === 7));
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
});

test('한 해 공휴일 목록·다가오는 휴일', () => {
  const rows = holidaysOfYear(KR, 2026);
  assert.equal(rows.length, 22);
  assert.equal(rows[0].date, '2026-01-01');
  assert.equal(rows[0].weekday, '목');
  const up = upcomingHolidays([KR, US], '2026-12-20', 14);
  assert.deepEqual(up.map((h) => `${h.date} ${h.code}`), ['2026-12-25 KR', '2026-12-25 US', '2027-01-01 KR', '2027-01-01 US']);
});

test('CSV·ICS 내보내기', () => {
  const rows = holidaysOfYear(KR, 2026);
  const csv = holidaysCSV(KR, rows);
  const lines = csv.replace(/\r\n$/, '').split('\r\n');
  assert.equal(lines.length, 23);
  assert.match(lines[0], /^\uFEFFdate,weekday,country/);
  const ics = holidaysICS(KR, rows, '20261227T000000Z');
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 22);
  assert.match(ics, /DTSTART;VALUE=DATE:20260917|DTSTART;VALUE=DATE:20260924/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261225\r\nDTEND;VALUE=DATE:20261226/); // 종일 일정: 끝은 다음 날
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  // 쉼표·세미콜론 이스케이프
  const sa = load('SA');
  const ics2 = holidaysICS(sa, holidaysOfYear(sa, 2027), '20261227T000000Z');
  assert.ok(!/SUMMARY:[^\r]*[^\\],/.test(ics2.replace(/\r\n /g, '')));
});

test('나라 검색: 한국어·영어·코드·별칭', () => {
  const list = index.countries;
  assert.equal(searchCountries(list, '독일')[0].code, 'DE');
  assert.equal(searchCountries(list, 'germany')[0].code, 'DE');
  assert.equal(searchCountries(list, 'de')[0].code, 'DE');
  assert.equal(searchCountries(list, '한국')[0].code, 'KR');
  assert.equal(searchCountries(list, 'usa')[0].code, 'US');
  assert.equal(searchCountries(list, '영국')[0].code, 'GB');
  assert.equal(searchCountries(list, 'uae')[0].code, 'AE');
  assert.deepEqual(searchCountries(list, 'zzzz'), []);
  assert.deepEqual(searchCountries(list, '  '), []);
});

test('나라 추가 제한', () => {
  assert.equal(canAdd(['KR'], 'KR').ok, false);
  assert.equal(canAdd(['A', 'B', 'C', 'D', 'E', 'F'], 'G').ok, false);
  assert.equal(canAdd(['KR'], 'US').ok, true);
});

test('공유 주소 상태 왕복과 잘못된 값 버리기', () => {
  const known = new Set(index.countries.map((c) => c.code));
  const st = { countries: ['KR', 'DE'], tab: 'biz', m: '2027-01', bs: '2026-09-25', n: 10, base: 'CN' };
  assert.deepEqual(decodeState(encodeState(st), known), st);
  const bad = decodeState('c=KR,XX,kr,US&tab=hack&m=2027-13&n=-3&base=ZZ&s=2026-02-30', known);
  assert.deepEqual(bad, { countries: ['KR', 'US'] });
});

test('영업일 결과 일정 ICS', () => {
  const ics = singleEventICS('2026-10-15', '납기: 중국 기준 10영업일, 쉼표', '설명; 두 줄\n둘째', '20261227T000000Z');
  assert.match(ics, /DTSTART;VALUE=DATE:20261015\r\nDTEND;VALUE=DATE:20261016/);
  assert.match(ics, /SUMMARY:납기: 중국 기준 10영업일\\, 쉼표/);
  assert.match(ics.replace(/\r\n /g, ''), /DESCRIPTION:설명\\; 두 줄\\n둘째/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 1);
});

test('공통 근무일을 월요일 시작 주로 묶는다', () => {
  const r = commonWorkdays([KR, US], '2026-12-21', '2027-01-10', B);
  const weeks = groupByWeek(r.days);
  assert.deepEqual(weeks.map((w) => w.monday), ['2026-12-21', '2026-12-28', '2027-01-04']);
  // 12/25 성탄절(두 나라), 1/1 신정(두 나라) 제외
  assert.deepEqual(weeks[0].working, ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']);
  assert.deepEqual(weeks[1].working, ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
  assert.equal(weeks[2].working.length, 5);
  assert.equal(weeks.reduce((a, w) => a + w.total, 0), r.total);
  assert.equal(weeks.reduce((a, w) => a + w.working.length, 0), r.working.length);
  // 기간 중간에서 시작하는 첫 주: 보이는 날만 센다
  const w2 = groupByWeek(commonWorkdays([KR], '2026-12-24', '2026-12-27', B).days);
  assert.equal(w2.length, 1); assert.equal(w2[0].monday, '2026-12-21'); assert.equal(w2[0].total, 4);
  assert.equal(w2[0].first, '2026-12-24'); assert.equal(w2[0].last, '2026-12-27');
  assert.deepEqual(groupByWeek([]), []);
});

test('연속 공통 근무 구간은 긴 순서, 같으면 이른 순서', () => {
  const r = commonWorkdays([KR], '2026-12-21', '2027-01-10', B);
  const runs = longestRuns(r.days, 3);
  assert.deepEqual(runs[0], { start: '2027-01-04', end: '2027-01-08', length: 5 });
  assert.deepEqual(runs[1], { start: '2026-12-21', end: '2026-12-24', length: 4 });
  assert.deepEqual(runs[2], { start: '2026-12-28', end: '2026-12-31', length: 4 });
  assert.deepEqual(longestRuns(commonWorkdays([KR], '2026-12-26', '2026-12-27', B).days), []);
  // 주말 근무일(중국 조휴)도 근무일이라 구간을 잇는다
  const cn = longestRuns(commonWorkdays([CN], '2026-09-14', '2026-10-11', B).days, 1)[0];
  assert.ok(cn.length >= 5);
});

test('공통 근무일 CSV: 날짜별 모두 근무 여부·나라별 상태·이유', () => {
  const r = commonWorkdays([KR, CN], '2026-10-09', '2026-10-12', B);
  const lines = commonCSV(r.days, [KR, CN]).replace('\uFEFF', '').trim().split('\r\n');
  assert.equal(lines[0], 'date,weekday,all_working,KR,CN,reason');
  assert.equal(lines.length, 5);
  assert.ok(lines[1].startsWith('2026-10-09,금,N,holiday,work,'));
  assert.ok(lines[2].startsWith('2026-10-10,토,N,weekend,weekend_work,'));
  assert.equal(lines[4], '2026-10-12,월,Y,work,work,');
});

test('조사: 받침 유무로 이/가·을/를, 한글이 아니면 병기', () => {
  assert.equal(josa('대한민국·중국', '이', '가'), '대한민국·중국이');
  assert.equal(josa('대한민국·인도', '이', '가'), '대한민국·인도가');
  assert.equal(josa('독일', '을', '를'), '독일을');
  assert.equal(josa('사우디아라비아', '을', '를'), '사우디아라비아를');
  assert.equal(josa('US', '이', '가'), 'US이(가)');
});
