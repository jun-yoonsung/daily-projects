// 음력 기념일 규칙과 해마다의 양력 날짜 계산. 화면과 무관한 순수 함수.
import { dayNumber, isoFromDay } from './lunar.js';

export const KINDS = { birthday: '생일', memorial: '제사', other: '기타' };
export const RULE_TEXT = {
  lastDay: '그믐으로 당김',
  leapToNormal: '윤달이 없어 평달로',
};

/** 입력값 검사. 문제 있는 칸 → 이유. 문제 없으면 빈 객체. */
export function validateAnniv(a) {
  const err = {};
  const name = String(a.name ?? '').trim();
  if (!name) err.name = '이름을 넣어 주세요.';
  else if (name.length > 30) err.name = '이름은 30자 이내로 넣어 주세요.';
  if (!Number.isInteger(a.month) || a.month < 1 || a.month > 12) err.month = '음력 월은 1–12 사이로 넣어 주세요.';
  if (!Number.isInteger(a.day) || a.day < 1 || a.day > 30) err.day = '음력 일은 1–30 사이로 넣어 주세요(음력 달은 29일 또는 30일).';
  if (!(a.kind in KINDS)) err.kind = '종류를 골라 주세요.';
  return err;
}

/**
 * 음력 해 lunarYear 에 기념일 a 가 오는 양력 날짜.
 * 규칙: ① 윤달 기념일인데 그해 그 윤달이 없으면 평달 같은 날, ② 그 달이 29일까지인데 30일이면 29일(그믐).
 * 표 범위 밖이면 null.
 */
export function occurrence(cal, a, lunarYear) {
  if (lunarYear < cal.firstYear || lunarYear > cal.lastYear) return null;
  const rules = [];
  let leap = !!a.leap;
  if (leap && cal.leapMonth(lunarYear) !== a.month) {
    leap = false;
    rules.push('leapToNormal');
  }
  const info = cal.monthInfo(lunarYear, a.month, leap);
  if (!info) return null;
  let day = a.day;
  if (day > info.days) {
    day = info.days;
    rules.push('lastDay');
  }
  const solar = cal.toSolar(lunarYear, a.month, day, leap);
  const observed = a.kind === 'memorial' && a.eve ? isoFromDay(dayNumber(solar) - 1) : solar;
  return { lunarYear, lunar: { year: lunarYear, month: a.month, day, leap }, solar, observed, rules };
}

/** 오늘(포함) 이후로 오는 기념일 날짜 count 개. 기준은 지내는 날(observed). */
export function upcoming(cal, a, todayIso, count = 10) {
  const today = dayNumber(todayIso);
  const out = [];
  let y;
  try {
    y = cal.toLunar(todayIso).year - 1;
  } catch {
    y = cal.firstYear;
  }
  for (; y <= cal.lastYear && out.length < count; y++) {
    const occ = occurrence(cal, a, y);
    if (occ && dayNumber(occ.observed) >= today) out.push(occ);
  }
  return out;
}

export function daysBetween(fromIso, toIso) {
  return dayNumber(toIso) - dayNumber(fromIso);
}

export function ddayText(diff) {
  if (diff === 0) return '오늘';
  return diff > 0 ? `D-${diff}` : `D+${-diff}`;
}

/** 모든 기념일의 바로 다음 날짜를 가까운 순으로. */
export function nextAll(cal, list, todayIso) {
  const rows = [];
  for (const a of list) {
    const [occ] = upcoming(cal, a, todayIso, 1);
    if (occ) rows.push({ anniv: a, occ, diff: daysBetween(todayIso, occ.observed) });
  }
  return rows.sort((p, q) => p.diff - q.diff || p.anniv.name.localeCompare(q.anniv.name, 'ko'));
}

/** 기념일의 음력 날짜 문구: "음력 윤4월 5일" */
export function lunarLabel(a) {
  return `음력 ${a.leap ? '윤' : ''}${a.month}월 ${a.day}일`;
}
