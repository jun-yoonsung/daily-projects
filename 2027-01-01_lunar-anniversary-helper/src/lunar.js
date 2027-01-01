// 음력 표(data/lunar.json) 하나로 양력↔음력을 바꾸는 순수 함수 모음. 화면·저장과 무관하다.

const DAY_MS = 86400000;
const STEMS = '갑을병정무기경신임계';
const BRANCHES = '자축인묘진사오미신유술해';
const ANIMALS = ['쥐', '소', '호랑이', '토끼', '용', '뱀', '말', '양', '원숭이', '닭', '개', '돼지'];
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
// 1900-01-31(양력)의 일진은 갑진일(60갑자 40번째). 파이썬판 기준값과 테스트로 대조한다.
const DAY_GAPJA_BASE = { day: Date.UTC(1900, 0, 31) / DAY_MS, index: 40 };

export class LunarError extends Error {
  /** code: 'invalid' | 'range' | 'noLeap' | 'noDay' */
  constructor(code, message) {
    super(message);
    this.name = 'LunarError';
    this.code = code;
  }
}

/** 'YYYY-MM-DD' → 1970-01-01 부터 센 날 수(UTC, 시간대 영향 없음). 형식이 틀리면 NaN. */
export function dayNumber(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  if (!m) return NaN;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return NaN;
  return t / DAY_MS;
}

export function isoFromDay(n) {
  const d = new Date(n * DAY_MS);
  const p = (v) => String(v).padStart(2, '0');
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

export function weekday(iso) {
  return WEEKDAYS[new Date(dayNumber(iso) * DAY_MS).getUTCDay()];
}

export function gapjaName(index) {
  const i = ((index % 60) + 60) % 60;
  return STEMS[i % 10] + BRANCHES[i % 12];
}

/** 음력 해의 간지(예: 2027 → 정미)와 띠(양). */
export function yearGapja(lunarYear) {
  const i = (((lunarYear - 4) % 60) + 60) % 60;
  return { gapja: gapjaName(i), animal: ANIMALS[i % 12] };
}

/** 양력 날짜의 일진(예: 정유). */
export function dayGapja(iso) {
  const n = dayNumber(iso);
  return gapjaName(DAY_GAPJA_BASE.index + (n - DAY_GAPJA_BASE.day));
}

export function createCalendar(data) {
  if (!data || !Array.isArray(data.years) || !data.years.length) throw new Error('음력 표 형식이 올바르지 않습니다');
  const months = []; // {y, m, leap, days, start(day number)}
  const byKey = new Map();
  const leapOf = new Map();
  for (const yr of data.years) {
    leapOf.set(yr.y, yr.leap);
    for (const [m, leap, days, start] of yr.months) {
      const rec = { y: yr.y, m, leap: leap === 1, days, start: dayNumber(start) };
      months.push(rec);
      byKey.set(`${yr.y}-${m}-${leap ? 1 : 0}`, rec);
    }
  }
  const firstYear = data.firstYear;
  const lastYear = data.lastYear;
  const minDay = months[0].start;
  const last = months[months.length - 1];
  const maxDay = last.start + last.days - 1;

  function findMonthByDay(n) {
    let lo = 0;
    let hi = months.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (months[mid].start <= n) lo = mid;
      else hi = mid - 1;
    }
    return months[lo];
  }

  /** 양력 'YYYY-MM-DD' → {year, month, day, leap, monthDays} */
  function toLunar(iso) {
    const n = dayNumber(iso);
    if (Number.isNaN(n)) throw new LunarError('invalid', '날짜 형식이 올바르지 않습니다(예: 2027-09-15).');
    if (n < minDay || n > maxDay) {
      throw new LunarError('range', `지원 범위는 양력 ${isoFromDay(minDay)} – ${isoFromDay(maxDay)} 입니다.`);
    }
    const rec = findMonthByDay(n);
    return { year: rec.y, month: rec.m, day: n - rec.start + 1, leap: rec.leap, monthDays: rec.days };
  }

  /** 그 음력 달 정보. 없으면 null. */
  function monthInfo(y, m, leap = false) {
    const rec = byKey.get(`${y}-${m}-${leap ? 1 : 0}`);
    return rec ? { days: rec.days, start: isoFromDay(rec.start) } : null;
  }

  function leapMonth(y) {
    return leapOf.get(y) || 0;
  }

  /** 음력 → 양력 'YYYY-MM-DD'. 없는 날짜면 LunarError. */
  function toSolar(y, m, d, leap = false) {
    if (![y, m, d].every(Number.isInteger) || m < 1 || m > 12 || d < 1 || d > 30) {
      throw new LunarError('invalid', '음력 월은 1–12, 일은 1–30 사이 정수로 넣어 주세요.');
    }
    if (y < firstYear || y > lastYear) throw new LunarError('range', `지원 범위는 음력 ${firstYear}–${lastYear}년입니다.`);
    const rec = byKey.get(`${y}-${m}-${leap ? 1 : 0}`);
    if (!rec) {
      const lm = leapMonth(y);
      throw new LunarError('noLeap', `음력 ${y}년에는 윤${m}월이 없습니다${lm ? ` (그해 윤달은 윤${lm}월)` : ' (그해에는 윤달이 없음)'}.`);
    }
    if (d > rec.days) throw new LunarError('noDay', `음력 ${y}년 ${leap ? '윤' : ''}${m}월은 ${rec.days}일까지입니다.`);
    return isoFromDay(rec.start + d - 1);
  }

  return {
    firstYear, lastYear, minSolar: isoFromDay(minDay), maxSolar: isoFromDay(maxDay),
    toLunar, toSolar, monthInfo, leapMonth,
  };
}

/** 음력 날짜를 사람이 읽는 문구로: "2025년 윤6월 1일" */
export function formatLunar({ year, month, day, leap }, withYear = true) {
  return `${withYear ? `${year}년 ` : ''}${leap ? '윤' : ''}${month}월 ${day}일`;
}
