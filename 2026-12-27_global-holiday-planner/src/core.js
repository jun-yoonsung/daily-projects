// 세계 공휴일·영업일 플래너 — 핵심 로직 (DOM 없음, Node 테스트 대상)
// 날짜는 모두 "YYYY-MM-DD" 문자열과 UTC 자정 Date 로 다뤄 시간대 오차를 없앤다.

export const MAX_COUNTRIES = 6;
export const MAX_RANGE_DAYS = 366;
export const MAX_BUSINESS_DAYS = 500;
export const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'];

const DAY_MS = 86400000;
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * 한국어 조사 고르기: 마지막 글자에 받침이 있으면 a(이·을), 없으면 b(가·를).
 * 한글이 아닌 글자로 끝나면(예: 코드·영문) "a(b)" 병기.
 */
export function josa(word, a, b) {
  const ch = String(word).trim().slice(-1);
  const code = ch.charCodeAt(0) - 0xac00;
  if (!(code >= 0 && code <= 11171)) return `${word}${a}(${b})`;
  return `${word}${code % 28 ? a : b}`;
}

/** 엄격한 날짜 파싱: 형식과 실제 존재하는 날짜인지 확인. 잘못되면 null. */
export function parseISO(s) {
  if (typeof s !== 'string') return null;
  const m = ISO_RE.exec(s.trim());
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  const t = Date.UTC(y, mo - 1, d);
  const dt = new Date(t);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

export function toISO(dt) {
  return dt.toISOString().slice(0, 10);
}

export function addDays(iso, n) {
  return toISO(new Date(parseISO(iso).getTime() + n * DAY_MS));
}

export function weekdayOf(iso) {
  return parseISO(iso).getUTCDay();
}

export function daysBetween(a, b) {
  return Math.round((parseISO(b) - parseISO(a)) / DAY_MS);
}

/** 오늘(사용자 지역 시간 기준)의 ISO 날짜 */
export function todayISO(now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth() + 1, d = now.getDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** data/c/<코드>.json → 조회용 객체 */
export function makeCountry(json, info = {}) {
  const holidays = new Map();
  for (const row of json.holidays) {
    const [date, en, local, ko = null, flags = ''] = row;
    const entry = {
      date, en, local, ko,
      observed: (flags || '').includes('o'),
      estimated: (flags || '').includes('e'),
    };
    if (!holidays.has(date)) holidays.set(date, []);
    holidays.get(date).push(entry);
  }
  return {
    code: json.code,
    ko: info.ko || json.code,
    en: info.en || json.code,
    weekend: new Set(json.weekend),
    coverage: json.coverage,
    holidays,
    weekendWorkdays: new Set(json.weekendWorkdays || []),
  };
}

export function inCoverage(country, iso) {
  const y = +iso.slice(0, 4);
  return y >= country.coverage[0] && y <= country.coverage[1];
}

/**
 * 한 나라의 하루 상태.
 * type: 'work' | 'weekend-work'(주말 근무일) | 'holiday' | 'weekend' | 'nodata'
 * 근무 판정은 python-holidays is_working_day 와 같다:
 *   주말이면 주말 근무일일 때만 근무, 평일이면 공휴일이 아닐 때 근무.
 */
export function dayStatus(country, iso) {
  const hol = country.holidays.get(iso) || [];
  if (!inCoverage(country, iso)) return { type: 'nodata', working: null, holidays: [] };
  const weekend = country.weekend.has(weekdayOf(iso));
  if (weekend) {
    if (country.weekendWorkdays.has(iso)) return { type: 'weekend-work', working: true, holidays: hol };
    return { type: hol.length ? 'holiday' : 'weekend', working: false, holidays: hol, weekend: true };
  }
  if (hol.length) return { type: 'holiday', working: false, holidays: hol };
  return { type: 'work', working: true, holidays: [] };
}

export function isWorking(country, iso) {
  return dayStatus(country, iso).working === true;
}

/** 휴일 이름: 한국어가 있으면 한국어, 없으면 영어 */
export function holidayLabel(h) {
  return h.ko || h.en;
}

/** 여러 나라의 하루 상태 요약 */
export function combinedDay(countries, iso) {
  const per = countries.map((c) => ({ code: c.code, name: c.ko, ...dayStatus(c, iso) }));
  const nodata = per.filter((p) => p.type === 'nodata');
  const off = per.filter((p) => p.working === false);
  return {
    iso,
    per,
    off,
    nodata,
    allWorking: countries.length > 0 && off.length === 0 && nodata.length === 0,
  };
}

/** 사람이 읽을 이유 문장: "미국 Christmas Day" / "사우디아라비아 주말" */
export function reasonText(p) {
  if (p.type === 'nodata') return `${p.name} 자료 없음`;
  if (p.type === 'holiday') {
    const names = p.holidays.map(holidayLabel).join(', ');
    return `${p.name} ${names}${p.weekend ? '(주말)' : ''}`;
  }
  if (p.type === 'weekend') return `${p.name} 주말`;
  return '';
}

function checkRange(start, end, minISO, maxISO) {
  const s = parseISO(start), e = parseISO(end);
  if (!s) return { error: 'start', message: '시작 날짜를 YYYY-MM-DD 형식으로 입력하세요.' };
  if (!e) return { error: 'end', message: '끝 날짜를 YYYY-MM-DD 형식으로 입력하세요.' };
  if (start < minISO || start > maxISO) return { error: 'start', message: `시작 날짜는 ${minISO} ~ ${maxISO} 안이어야 합니다.` };
  if (end < minISO || end > maxISO) return { error: 'end', message: `끝 날짜는 ${minISO} ~ ${maxISO} 안이어야 합니다.` };
  if (e < s) return { error: 'end', message: '끝 날짜가 시작 날짜보다 이릅니다.' };
  if (daysBetween(start, end) + 1 > MAX_RANGE_DAYS) return { error: 'end', message: `기간은 최대 ${MAX_RANGE_DAYS}일까지 볼 수 있습니다.` };
  return null;
}

/** 기간 [start, end] 의 공통 근무일. 잘못된 입력이면 { error, message }. */
export function commonWorkdays(countries, start, end, bounds) {
  const err = checkRange(start, end, bounds.min, bounds.max);
  if (err) return err;
  if (!countries.length) return { error: 'countries', message: '나라를 하나 이상 고르세요.' };
  const days = [];
  for (let iso = start; iso <= end; iso = addDays(iso, 1)) days.push(combinedDay(countries, iso));
  const working = days.filter((d) => d.allWorking);
  const nodata = days.filter((d) => d.nodata.length);
  return { days, working, notWorking: days.filter((d) => !d.allWorking), nodataDays: nodata.length, total: days.length };
}

/**
 * commonWorkdays 의 days 를 월요일 시작 주로 묶는다(긴 기간 결과를 읽기 쉽게).
 * 각 주: { monday, first, last, total(기간 안의 날 수), working(모두 근무하는 날 ISO 목록) }
 */
export function groupByWeek(days) {
  const weeks = [];
  for (const d of days) {
    const monday = addDays(d.iso, -((weekdayOf(d.iso) + 6) % 7));
    let w = weeks[weeks.length - 1];
    if (!w || w.monday !== monday) { w = { monday, first: d.iso, last: d.iso, total: 0, working: [] }; weeks.push(w); }
    w.last = d.iso;
    w.total += 1;
    if (d.allWorking) w.working.push(d.iso);
  }
  return weeks;
}

/** 모두 근무하는 날이 끊기지 않고 이어지는 구간(출장·집중 작업용), 긴 순서 → 이른 순서로 최대 limit 개 */
export function longestRuns(days, limit = 3) {
  const runs = [];
  let cur = null;
  for (const d of days) {
    if (d.allWorking) {
      if (cur) { cur.end = d.iso; cur.length += 1; } else { cur = { start: d.iso, end: d.iso, length: 1 }; runs.push(cur); }
    } else cur = null;
  }
  return runs.sort((a, b) => b.length - a.length || (a.start < b.start ? -1 : 1)).slice(0, limit);
}

/** 근무 판정: 모든 나라가 근무해야 근무일. 자료 없는 나라가 있으면 null(판정 불가). */
function allWorkingOrNull(countries, iso) {
  const d = combinedDay(countries, iso);
  if (d.nodata.length) return null;
  return d.allWorking;
}

/**
 * 시작일 + n 영업일. 시작일 다음 날부터 센다(python-holidays get_nth_working_day 와 같은 규칙).
 * n = 0 이면 시작일이 영업일이면 그대로, 아니면 다음 영업일.
 */
export function addBusinessDays(countries, start, n, bounds) {
  if (!parseISO(start)) return { error: 'start', message: '시작일을 YYYY-MM-DD 형식으로 입력하세요.' };
  if (start < bounds.min || start > bounds.max) return { error: 'start', message: `시작일은 ${bounds.min} ~ ${bounds.max} 안이어야 합니다.` };
  if (typeof n === 'string') n = n.trim() === '' ? NaN : Number(n);
  if (!Number.isInteger(n) || n < 0) return { error: 'n', message: '영업일 수는 0 이상의 정수로 입력하세요.' };
  if (n > MAX_BUSINESS_DAYS) return { error: 'n', message: `영업일 수는 최대 ${MAX_BUSINESS_DAYS}일까지 계산합니다.` };
  if (!countries.length) return { error: 'countries', message: '나라를 하나 이상 고르세요.' };
  const skipped = [];
  let iso = start;
  const step = () => {
    const ok = allWorkingOrNull(countries, iso);
    if (ok === null) return 'nodata';
    if (!ok) skipped.push(combinedDay(countries, iso));
    return ok;
  };
  const outOfRange = () => ({ error: 'range', message: `계산이 데이터 범위(${bounds.min} ~ ${bounds.max}) 또는 자료가 있는 연도를 넘어갑니다.` });
  for (let i = 0; i < (n || 1); i++) {
    if (n) iso = addDays(iso, 1);
    for (;;) {
      if (iso > bounds.max) return outOfRange();
      const r = step();
      if (r === 'nodata') return outOfRange();
      if (r) break;
      iso = addDays(iso, 1);
    }
  }
  return { result: iso, skipped, calendarDays: daysBetween(start, iso) };
}

/** 두 날짜 사이 영업일 수(양 끝 포함, python-holidays get_working_days_count 와 같은 규칙) */
export function businessDaysBetween(countries, start, end, bounds) {
  let a = start, b = end;
  if (parseISO(a) && parseISO(b) && b < a) [a, b] = [b, a];
  const r = commonWorkdays(countries, a, b, bounds);
  if (r.error) return r;
  if (r.nodataDays) return { error: 'range', message: '기간 안에 자료가 없는 연도가 있습니다.' };
  return { count: r.working.length, total: r.total, start: a, end: b };
}

/** 달력 격자(일요일 시작). 각 칸은 ISO 날짜 또는 null */
export function monthGrid(year, month) {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = Array(first.getUTCDay()).fill(null);
  for (let d = 1; d <= days; d++) cells.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const t = (y * 12 + (m - 1)) + delta;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/** 한 나라 한 해의 공휴일 행(날짜순) */
export function holidaysOfYear(country, year) {
  const rows = [];
  for (const [date, list] of country.holidays) {
    if (+date.slice(0, 4) !== year) continue;
    for (const h of list) rows.push({ ...h, weekday: WEEKDAY_KO[weekdayOf(date)] });
  }
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return rows;
}

/** 오늘부터 days 일 안의 휴일(고른 나라 전체, 날짜순) */
export function upcomingHolidays(countries, today, days = 60) {
  const out = [];
  const end = addDays(today, days);
  for (const c of countries) {
    for (const [date, list] of c.holidays) {
      if (date < today || date > end) continue;
      for (const h of list) out.push({ code: c.code, name: c.ko, ...h });
    }
  }
  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.code < b.code ? -1 : 1));
  return out;
}

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(header, rows) {
  return '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** 공통 근무일 결과(commonWorkdays 의 days) → 날짜별 CSV: 모두 근무 여부, 나라별 상태, 이유 */
export function commonCSV(days, countries) {
  const label = { work: 'work', 'weekend-work': 'weekend_work', holiday: 'holiday', weekend: 'weekend', nodata: 'no_data' };
  return toCSV(
    ['date', 'weekday', 'all_working', ...countries.map((c) => c.code), 'reason'],
    days.map((d) => [
      d.iso, WEEKDAY_KO[weekdayOf(d.iso)], d.allWorking ? 'Y' : 'N',
      ...d.per.map((p) => label[p.type] || p.type),
      [...d.off, ...d.nodata].map(reasonText).join('; '),
    ]),
  );
}
export function holidaysCSV(country, rows) {
  return toCSV(
    ['date', 'weekday', 'country', 'name_ko', 'name_en', 'name_local', 'observed', 'estimated'],
    rows.map((r) => [r.date, r.weekday, country.code, r.ko || '', r.en, r.local, r.observed ? 'Y' : '', r.estimated ? 'Y' : '']),
  );
}

function icsEscape(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

// RFC 5545: 한 줄 75옥텟 넘으면 접기(UTF-8 바이트 기준)
function foldLine(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts = [];
  let cur = '', len = 0, limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (len + b > limit) { parts.push(cur); cur = ''; len = 0; limit = 74; }
    cur += ch; len += b;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

/** 공휴일 ICS(종일 일정). stamp = 'YYYYMMDDTHHMMSSZ' */
export function holidaysICS(country, rows, stamp) {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//daily-projects//global-holiday-planner//KO', 'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${icsEscape(`${country.ko} 공휴일`)}`,
  ];
  rows.forEach((r, i) => {
    const d = r.date.replace(/-/g, '');
    const next = addDays(r.date, 1).replace(/-/g, '');
    const tags = [r.observed ? '대체 휴일' : '', r.estimated ? '추정 날짜' : ''].filter(Boolean).join(', ');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${country.code}-${d}-${i}@global-holiday-planner`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${d}`,
      `DTEND;VALUE=DATE:${next}`,
      `SUMMARY:${icsEscape(`${country.ko}: ${r.ko || r.en}${tags ? ` (${tags})` : ''}`)}`,
      `DESCRIPTION:${icsEscape(`${r.en} / ${r.local}. 출처: python-holidays 0.111 (MIT)`)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  });
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/** 하루짜리 종일 일정 ICS(영업일 계산 결과를 캘린더에 넣기) */
export function singleEventICS(iso, summary, description, stamp) {
  const d = iso.replace(/-/g, '');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//daily-projects//global-holiday-planner//KO', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:deadline-${d}-${stamp}@global-holiday-planner`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${addDays(iso, 1).replace(/-/g, '')}`,
    `SUMMARY:${icsEscape(summary)}`, `DESCRIPTION:${icsEscape(description)}`, 'END:VEVENT', 'END:VCALENDAR',
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

// ---- 나라 검색 ----
const ALIASES = {
  KR: ['한국', '남한', '대한민국', 'korea', 'south korea', 'rok'],
  US: ['미국', 'usa', 'america', 'united states'],
  GB: ['영국', 'uk', 'britain', 'england'],
  CN: ['중국', 'china', 'prc'],
  TW: ['대만', 'taiwan'],
  JP: ['일본', 'japan'],
  DE: ['독일', 'germany'],
  AE: ['uae', '아랍에미리트', '두바이'],
  VN: ['베트남', 'vietnam'],
  NL: ['네덜란드', 'holland'],
  CZ: ['체코', 'czech'],
  RU: ['러시아', 'russia'],
  IN: ['인도', 'india'],
};

function norm(s) {
  return String(s || '').toLowerCase().normalize('NFC').replace(/[\s.·\-]/g, '');
}

/** 나라 목록 검색: 코드 일치 > 이름 앞부분 > 별칭 > 포함 */
export function searchCountries(list, query, limit = 8) {
  const q = norm(query);
  if (!q) return [];
  const scored = [];
  for (const c of list) {
    const names = [c.ko, c.en];
    let score = 0;
    if (norm(c.code) === q) score = 100;
    else if (names.some((n) => norm(n) === q)) score = 95;
    else if ((ALIASES[c.code] || []).some((a) => norm(a) === q)) score = 90;
    else if (names.some((n) => norm(n).startsWith(q))) score = 70;
    else if ((ALIASES[c.code] || []).some((a) => norm(a).startsWith(q))) score = 60;
    else if (q.length >= 2 && names.some((n) => norm(n).includes(q))) score = 40;
    if (score) scored.push({ c, score });
  }
  scored.sort((a, b) => b.score - a.score || a.c.ko.localeCompare(b.c.ko, 'ko'));
  return scored.slice(0, limit).map((s) => s.c);
}

/** 나라 추가 검사 */
export function canAdd(selected, code) {
  if (selected.includes(code)) return { ok: false, message: '이미 추가한 나라입니다.' };
  if (selected.length >= MAX_COUNTRIES) return { ok: false, message: `나라는 최대 ${MAX_COUNTRIES}개까지 고를 수 있습니다.` };
  return { ok: true };
}

// ---- 공유 주소 상태 ----
export const DEFAULT_COUNTRIES = ['KR', 'US', 'CN', 'JP'];
const TABS = ['cal', 'common', 'biz', 'list'];

export function encodeState(st) {
  const p = new URLSearchParams();
  if (st.countries?.length) p.set('c', st.countries.join(','));
  if (st.tab && st.tab !== 'cal') p.set('tab', st.tab);
  for (const k of ['m', 's', 'e', 'bs', 'n', 'base', 'ba', 'bb', 'lc', 'ly']) {
    if (st[k] != null && st[k] !== '') p.set(k, String(st[k]));
  }
  return p.toString();
}

/** 주소 문자열 → 상태. 알 수 없는 값은 버리고, 나라 코드는 known 안의 것만 */
export function decodeState(search, known) {
  const p = new URLSearchParams(search);
  const st = {};
  if (p.has('c')) {
    const codes = [];
    for (const c of p.get('c').toUpperCase().split(',')) {
      if (known.has(c) && !codes.includes(c) && codes.length < MAX_COUNTRIES) codes.push(c);
    }
    st.countries = codes;
  }
  const tab = p.get('tab');
  if (TABS.includes(tab)) st.tab = tab;
  const m = p.get('m');
  if (m && /^\d{4}-\d{2}$/.test(m) && parseISO(`${m}-01`)) st.m = m;
  for (const k of ['s', 'e', 'bs', 'ba', 'bb']) {
    const v = p.get(k);
    if (v && parseISO(v)) st[k] = v;
  }
  const n = p.get('n');
  if (n && /^\d{1,3}$/.test(n)) st.n = Number(n);
  const base = p.get('base');
  if (base && (base === 'all' || known.has(base.toUpperCase()))) st.base = base === 'all' ? 'all' : base.toUpperCase();
  const lc = p.get('lc');
  if (lc && known.has(lc.toUpperCase())) st.lc = lc.toUpperCase();
  const ly = p.get('ly');
  if (ly && /^\d{4}$/.test(ly)) st.ly = Number(ly);
  return st;
}
