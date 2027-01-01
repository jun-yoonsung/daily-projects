#!/usr/bin/env python3
"""data/lunar.json 자동 검증.

1) 구조: 해 수, 달 수(12 또는 13), 일수(29/30), 윤달 위치, 달과 달이 하루도 빠짐없이 이어지는지,
   한 해 길이(평년 353–355일, 윤년 383–385일).
2) 독립 대조 ①: python-holidays 0.111 의 한국 음력 명절 표(설날·추석·부처님오신날, 1901–2049).
3) 독립 대조 ②: 파이썬판 korean_lunar_calendar 0.4.0 으로 양력 모든 날(약 5만 4천 일)을 음력으로 바꿔 1:1 비교.
4) 참고: 중국 기준 lunardate 0.3.1 과 달 시작일이 다른 경우를 세어 DATA.md 에 적는다(불일치가 오류는 아님).

사용법: python3 tools/validate.py   (pip install holidays==0.111 korean_lunar_calendar==0.4.0 lunardate==0.3.1)
"""
import json
import os
import sys
from datetime import date, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data", "lunar.json")
errors = []


def check(cond, msg):
    if not cond:
        errors.append(msg)


def iso(s):
    return date.fromisoformat(s)


def main():
    d = json.load(open(DATA, encoding="utf-8"))
    years = d["years"]
    check(len(years) == 150 and years[0]["y"] == 1900 and years[-1]["y"] == 2049, "해 범위가 1900–2049 가 아님")
    prev_end = None
    leap_years = 0
    table = {}  # (y, m, leap) -> (start, days)
    for yr in years:
        ms = yr["months"]
        leap = yr["leap"]
        check(len(ms) == (13 if leap else 12), f"{yr['y']} 달 수 {len(ms)}")
        check(0 <= leap <= 12, f"{yr['y']} 윤달 {leap}")
        leap_years += 1 if leap else 0
        total = 0
        order = [(m, l) for m, l, _, _ in ms]
        expect = []
        for m in range(1, 13):
            expect.append((m, 0))
            if m == leap:
                expect.append((m, 1))
        check(order == expect, f"{yr['y']} 달 순서 이상")
        for m, l, days, start in ms:
            check(days in (29, 30), f"{yr['y']}-{m} 일수 {days}")
            s = iso(start)
            if prev_end is not None:
                check(s == prev_end, f"{yr['y']}-{m}{'(윤)' if l else ''} 시작 {s} != 앞 달 끝 다음날 {prev_end}")
            prev_end = s + timedelta(days=days)
            total += days
            table[(yr["y"], m, l)] = (s, days)
        check((353 <= total <= 355) if not leap else (383 <= total <= 385), f"{yr['y']} 한 해 길이 {total}")
        # 설날은 양력 1월 21일–2월 20일 사이
        ny = iso(ms[0][3])
        check(date(yr["y"], 1, 21) <= ny <= date(yr["y"], 2, 20), f"{yr['y']} 설날 {ny} 범위 밖")
    print(f"[구조] 150해, 달 {len(table)}개, 윤년 {leap_years}해, 이어짐·길이 검사 완료")

    # 알려진 기준값(한국천문연구원 발표와 같은 날짜로 널리 알려진 값)
    anchors = {(2026, 1, 0): date(2026, 2, 17), (2027, 1, 0): date(2027, 2, 7), (2020, 4, 1): date(2020, 5, 23),
               (2023, 2, 1): date(2023, 3, 22), (2025, 6, 1): date(2025, 7, 25)}
    for k, v in anchors.items():
        check(table.get(k, (None,))[0] == v, f"기준값 {k} 시작일 {table.get(k)} != {v}")
    check(table[(2027, 8, 0)][0] + timedelta(days=14) == date(2027, 9, 15), "2027 추석이 9월 15일이 아님")

    # ② python-holidays 한국 음력 명절 표
    from holidays.calendars.chinese import _ChineseLunisolar, KOREAN_CALENDAR
    import holidays
    cal = _ChineseLunisolar(KOREAN_CALENDAR)
    # python-holidays 가 한국 전용으로 따로 적어 둔 1910년 이전 날짜 3건은 KASI 표(및 중국 기준 lunardate)와
    # 하루 다르다. 출처 간 차이로 보고 DATA.md '알려진 한계'에 적었으며, 그 밖의 불일치는 실패로 본다.
    known = {("buddha_birthday_date", 1905), ("buddha_birthday_date", 1908), ("mid_autumn_date", 1909)}
    n = n_known = 0
    for y in range(1901, 2050):
        for fn, (m, day) in ((cal.lunar_new_year_date, (1, 1)), (cal.mid_autumn_date, (8, 15)),
                             (cal.buddha_birthday_date, (4, 8))):
            got, _ = fn(y)
            mine = table[(y, m, 0)][0] + timedelta(days=day - 1)
            n += 1
            if (fn.__name__, y) in known:
                check(got == mine + timedelta(days=1), f"알려진 차이 {fn.__name__} {y} 가 바뀜: {got} / {mine}")
                n_known += 1
                continue
            check(got == mine, f"python-holidays {fn.__name__} {y}: {got} != {mine}")
    print(f"[python-holidays {holidays.__version__}] 설날·추석·부처님오신날 {n}건 대조 — 일치 {n - n_known}, 알려진 차이(1910년 이전) {n_known}")

    # ③ 파이썬판 korean_lunar_calendar 로 모든 양력 날 대조
    from korean_lunar_calendar import KoreanLunarCalendar
    k = KoreanLunarCalendar()
    first = table[(1900, 1, 0)][0]
    last_y = years[-1]["months"][-1]
    last = iso(last_y[3]) + timedelta(days=last_y[2] - 1)
    # 양력 날짜 → (음력 해, 달, 윤달, 일)
    starts = sorted(((s, key, days) for key, (s, days) in table.items()))
    i = 0
    cur = first
    count = 0
    while cur <= last:
        while i + 1 < len(starts) and starts[i + 1][0] <= cur:
            i += 1
        s, (y, m, l), _ = starts[i]
        lday = (cur - s).days + 1
        k.setSolarDate(cur.year, cur.month, cur.day)
        ok = (k.lunarYear, k.lunarMonth, k.lunarDay, bool(k.isIntercalation)) == (y, m, lday, bool(l))
        check(ok, f"korean_lunar_calendar {cur}: {(k.lunarYear, k.lunarMonth, k.lunarDay, k.isIntercalation)} != {(y, m, lday, l)}")
        if not ok and len(errors) > 20:
            break
        cur += timedelta(days=1)
        count += 1
    print(f"[korean_lunar_calendar 파이썬판] 양력 {first}–{last} {count:,}일 1:1 대조")

    # ④ 중국 기준(lunardate)과 달 시작일 차이 — 참고용
    from lunardate import LunarDate
    diff_months, diff_holidays = 0, []
    for (y, m, l), (s, _) in table.items():
        try:
            cn = LunarDate(y, m, 1, bool(l)).to_solar_date()
        except ValueError:
            diff_months += 1  # 중국 기준에는 그 윤달이 없음
            continue
        if cn != s:
            diff_months += 1
            if not l and m in (1, 8):
                diff_holidays.append(f"{y} {'설날' if m == 1 else '추석'}: 한국 {s + timedelta(days=0 if m == 1 else 14)} / 중국 {cn + timedelta(days=0 if m == 1 else 14)}")
    print(f"[참고: 중국 기준 lunardate] 달 시작일이 다른 달 {diff_months}개, 설날·추석이 다른 해 {len(diff_holidays)}건")
    for line in diff_holidays:
        if int(line[:4]) >= 1990:
            print("   ", line)

    if errors:
        print(f"실패 {len(errors)}건:")
        for e in errors[:30]:
            print(" -", e)
        sys.exit(1)
    print("데이터 검증 통과")


if __name__ == "__main__":
    main()
