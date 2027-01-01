// 캘린더(ICS)·CSV 만들기. 순수 함수.
import { KINDS, RULE_TEXT, lunarLabel } from './anniv.js';
import { weekday, dayNumber, isoFromDay } from './lunar.js';

const compact = (iso) => iso.replaceAll('-', '');

function escapeText(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** RFC 5545: 한 줄은 75옥텟 이하로 접는다(UTF-8 글자를 자르지 않음). */
export function foldLine(line) {
  const enc = new TextEncoder();
  const parts = [];
  let cur = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > limit) {
      parts.push(cur);
      cur = '';
      bytes = 0;
      limit = 74; // 이어지는 줄은 맨 앞 공백 1옥텟
    }
    cur += ch;
    bytes += b;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

/** items: [{anniv, occ}] → ICS 문자열. now: 'YYYYMMDDTHHMMSSZ' (테스트에서 고정) */
export function buildIcs(items, now) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//daily-projects//lunar-anniversary-helper//KO',
    'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:음력 기념일'];
  for (const { anniv, occ } of items) {
    const rules = occ.rules.map((r) => RULE_TEXT[r]).join(', ');
    const desc = [`${lunarLabel(anniv)} (${occ.lunarYear}년: ${occ.lunar.leap ? '윤' : ''}${occ.lunar.month}월 ${occ.lunar.day}일)`,
      rules && `규칙: ${rules}`,
      occ.observed !== occ.solar && `기일 ${occ.solar}, 전날 저녁에 지냄`,
      '한국천문연구원 기준 음력 표(korean-lunar-calendar 0.4.0)로 계산'].filter(Boolean).join('\n');
    const start = occ.observed;
    lines.push('BEGIN:VEVENT',
      `UID:${anniv.id}-${occ.lunarYear}@lunar-anniversary-helper`,
      `DTSTAMP:${now}`,
      `DTSTART;VALUE=DATE:${compact(start)}`,
      `DTEND;VALUE=DATE:${compact(isoFromDay(dayNumber(start) + 1))}`,
      `SUMMARY:${escapeText(`${anniv.name} (${lunarLabel(anniv)})`)}`,
      `DESCRIPTION:${escapeText(desc)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildCsv(items) {
  const head = ['이름', '종류', '음력 기념일', '음력 해', '그해 음력 날짜', '양력 날짜', '요일', '지내는 날', '규칙'];
  const rows = items.map(({ anniv, occ }) => [anniv.name, KINDS[anniv.kind], lunarLabel(anniv), occ.lunarYear,
    `${occ.lunar.leap ? '윤' : ''}${occ.lunar.month}월 ${occ.lunar.day}일`, occ.solar, weekday(occ.solar), occ.observed,
    occ.rules.map((r) => RULE_TEXT[r]).join(' / ')]);
  return '\uFEFF' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
