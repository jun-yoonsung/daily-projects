// 이모지 버전과 발표 연도(Unicode Technical Standard #51 의 이모지 버전 표 기준).
// E0.6·E0.7 은 이모지 버전 체계 이전에 Unicode 6.0(2010)·7.0(2014)으로 들어온 문자다.
export const VERSION_YEARS = [
  [0.6, 2010], [0.7, 2014], [1, 2015], [2, 2015], [3, 2016], [4, 2016], [5, 2017],
  [11, 2018], [12, 2019], [12.1, 2019], [13, 2020], [13.1, 2020], [14, 2021],
  [15, 2022], [15.1, 2023], [16, 2024], [17, 2025], [18, 2026],
];
const MAP = new Map(VERSION_YEARS);

export function versionLabel(v) {
  return `이모지 ${Number.isInteger(v) ? v.toFixed(1) : String(v)}`;
}

export function versionYear(v) {
  return MAP.get(v) ?? null;
}

/** 필터 선택지: 'E13.0 이하 (2020년까지 발표)' 처럼 */
export function versionOptions() {
  return VERSION_YEARS.filter(([v]) => v >= 1).map(([v, y]) => ({ value: v, text: `${versionLabel(v)} 이하 (${y}년까지 발표)` }));
}
