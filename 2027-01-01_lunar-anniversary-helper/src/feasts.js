// 음력 명절 이름: 설날·정월대보름·부처님오신날·단오·추석과 설날·추석 전날·다음날(연휴).
import { dayNumber, isoFromDay } from './lunar.js';

export const FEASTS = { '1-1': '설날', '1-15': '정월대보름', '4-8': '부처님오신날', '5-5': '단오', '8-15': '추석' };

/** 양력 날짜의 명절 이름(없으면 null). 윤달에는 명절이 없다. */
export function feastName(cal, iso) {
  const at = (n) => {
    try {
      return cal.toLunar(isoFromDay(n));
    } catch {
      return null; // 표 범위 밖
    }
  };
  const n = dayNumber(iso);
  const l = at(n);
  if (!l) return null;
  const own = !l.leap && FEASTS[`${l.month}-${l.day}`];
  if (own) return own;
  for (const [delta, word] of [[1, '전날'], [-1, '다음날']]) {
    const x = at(n + delta);
    if (x && !x.leap && ((x.month === 1 && x.day === 1) || (x.month === 8 && x.day === 15))) {
      return `${x.month === 1 ? '설날' : '추석'} ${word}`;
    }
  }
  return null;
}
