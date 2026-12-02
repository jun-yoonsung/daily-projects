// 실행 시각 계산. 시각은 "벽시계"(지정한 UTC 오프셋 기준) 성분으로 탐색하고,
// 결과는 실제 순간(Date)과 오프셋이 붙은 ISO 문자열로 돌려준다.

const MINUTE = 60_000;
export const DOW_KO = ['일', '월', '화', '수', '목', '금', '토'];
// 불가능한 조합(예: 2월 30일)에 대비한 최대 탐색 기간. 윤년·요일 주기(28년)를 덮는다.
const SEARCH_YEARS = 29;

export class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UsageError';
  }
}

export function parseOffset(text) {
  if (text === undefined || text === null) return 9 * 60;
  const t = String(text).trim();
  if (/^(z|utc)$/i.test(t)) return 0;
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(t);
  if (!m || Number(m[2]) > 14 || Number(m[3]) > 59) {
    throw new UsageError(`--tz '${text}' 형식이 올바르지 않습니다. 예: +09:00, -05:00, UTC`);
  }
  const mins = Number(m[2]) * 60 + Number(m[3]);
  return m[1] === '-' ? -mins : mins;
}

export function formatOffset(offsetMin) {
  const sign = offsetMin < 0 ? '-' : '+';
  const a = Math.abs(offsetMin);
  return `${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

/** "YYYY-MM-DD[ T]HH:MM" 또는 "YYYY-MM-DD" 를 오프셋 기준 벽시계 시각으로 해석해 Date 반환 */
export function parseLocal(text, offsetMin) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(text).trim());
  if (!m) throw new UsageError(`시각 '${text}' 형식이 올바르지 않습니다. 예: "2026-12-02 09:30" 또는 "2026-12-02"`);
  const [y, mo, d, h = '0', mi = '0', s = '0'] = m.slice(1);
  const wall = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  const check = new Date(wall);
  if (check.getUTCMonth() !== +mo - 1 || check.getUTCDate() !== +d || +h > 23 || +mi > 59) {
    throw new UsageError(`시각 '${text}' 은(는) 존재하지 않는 날짜/시각입니다.`);
  }
  return new Date(wall - offsetMin * MINUTE);
}

function wallParts(wallMs) {
  const d = new Date(wallMs);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes() };
}

function pad(n) {
  return String(n).padStart(2, '0');
}

export function makeRun(wallMs, offsetMin) {
  const p = wallParts(wallMs);
  const dow = new Date(wallMs).getUTCDay();
  const local = `${p.y}-${pad(p.mo)}-${pad(p.d)} ${pad(p.h)}:${pad(p.mi)}`;
  return {
    date: new Date(wallMs - offsetMin * MINUTE),
    iso: `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}:00${formatOffset(offsetMin)}`,
    local,
    dow,
    label: `${local} (${DOW_KO[dow]})`,
  };
}

function daysInMonth(y, mo) {
  return new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

function firstAtLeast(sorted, v) {
  for (const x of sorted) if (x >= v) return x;
  return undefined;
}

function dayMatches(f, y, mo, d) {
  const domOk = f.dom.values.includes(d);
  const dowOk = f.dow.values.includes(new Date(Date.UTC(y, mo - 1, d)).getUTCDay());
  if (f.dom.star && f.dow.star) return true;
  if (f.dom.star) return dowOk;
  if (f.dow.star) return domOk;
  return domOk || dowOk; // 둘 다 지정하면 OR (표준 크론 규칙)
}

/**
 * 벽시계 시각 startWallMs(포함)부터 일치하는 시각을 차례로 내보내는 제너레이터.
 * 일치 시각이 SEARCH_YEARS 년 안에 없으면 종료한다.
 */
export function* iterateWall(parsed, startWallMs) {
  const f = parsed.fields;
  const months = f.month.values;
  const hours = f.hour.values;
  const minutes = f.minute.values;
  let { y, mo, d, h, mi } = wallParts(Math.ceil(startWallMs / MINUTE) * MINUTE);
  const limitYear = y + SEARCH_YEARS;

  const nextMonth = () => { mo += 1; if (mo > 12) { mo = 1; y += 1; } d = 1; h = 0; mi = 0; };
  const nextDay = () => { d += 1; h = 0; mi = 0; if (d > daysInMonth(y, mo)) nextMonth(); };
  const nextHour = () => { h += 1; mi = 0; if (h > 23) nextDay(); };

  while (y <= limitYear) {
    if (!months.includes(mo)) {
      const m2 = firstAtLeast(months, mo);
      if (m2 === undefined) { y += 1; mo = months[0]; } else { mo = m2; }
      d = 1; h = 0; mi = 0;
      continue;
    }
    if (!dayMatches(f, y, mo, d)) { nextDay(); continue; }
    const h2 = firstAtLeast(hours, h);
    if (h2 === undefined) { nextDay(); continue; }
    if (h2 !== h) { h = h2; mi = 0; }
    const m2 = firstAtLeast(minutes, mi);
    if (m2 === undefined) { nextHour(); continue; }
    mi = m2;
    yield Date.UTC(y, mo - 1, d, h, mi);
    mi += 1;
    if (mi > 59) nextHour();
  }
}

/** from(Date) 이후(같은 분은 제외) count 개의 실행 시각 */
export function nextRuns(parsed, { from = new Date(), count = 5, offsetMin = 540 } = {}) {
  const fromWall = from.getTime() + offsetMin * MINUTE;
  const start = Math.floor(fromWall / MINUTE) * MINUTE + MINUTE;
  const runs = [];
  if (count <= 0) return runs;
  for (const w of iterateWall(parsed, start)) {
    runs.push(makeRun(w, offsetMin));
    if (runs.length >= count) break;
  }
  return runs;
}

/** [from, to) 구간의 실행 시각. 총 개수는 maxCount 까지 센다. */
export function runsBetween(parsed, { from, to, offsetMin = 540, limit = 20, maxCount = 1_000_000 }) {
  const startWall = from.getTime() + offsetMin * MINUTE;
  const endWall = to.getTime() + offsetMin * MINUTE;
  const runs = [];
  let total = 0;
  let truncated = false;
  if (endWall > startWall) {
    for (const w of iterateWall(parsed, startWall)) {
      if (w >= endWall) break;
      total += 1;
      if (runs.length < limit) runs.push(makeRun(w, offsetMin));
      if (total >= maxCount) { truncated = true; break; }
    }
  }
  return { total, runs, truncated };
}

/** 기준 시각이 속한 주(월~일)의 7×24 실행 횟수 격자 */
export function weekGrid(parsed, { from, offsetMin = 540 }) {
  const fromWall = from.getTime() + offsetMin * MINUTE;
  const day0 = Math.floor(fromWall / 86_400_000) * 86_400_000;
  const dow = new Date(day0).getUTCDay();
  const monday = day0 - ((dow + 6) % 7) * 86_400_000;
  const end = monday + 7 * 86_400_000;
  const grid = Array.from({ length: 7 }, () => new Array(24).fill(0));
  let total = 0;
  for (const w of iterateWall(parsed, monday)) {
    if (w >= end) break;
    const di = Math.floor((w - monday) / 86_400_000);
    grid[di][new Date(w).getUTCHours()] += 1;
    total += 1;
  }
  const days = grid.map((_, i) => {
    const p = wallParts(monday + i * 86_400_000);
    return { date: `${p.y}-${pad(p.mo)}-${pad(p.d)}`, dow: DOW_KO[(i + 1) % 7] };
  });
  return { days, grid, total };
}
