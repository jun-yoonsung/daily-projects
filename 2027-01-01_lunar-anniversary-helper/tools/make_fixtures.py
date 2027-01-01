#!/usr/bin/env python3
"""테스트 기준값 만들기: 파이썬판 korean_lunar_calendar 0.4.0 으로 고정 난수(씨앗 20270101) 양력 날짜 300개의
음력 변환·연/일 간지를 뽑아 tests/fixtures/samples.json 에 적는다. JS 로직 테스트와 화면 확인(e2e)이 이 값과 비교한다.

사용법: python3 tools/make_fixtures.py   (pip install korean_lunar_calendar==0.4.0)
"""
import json
import os
import random
from datetime import date, timedelta

from korean_lunar_calendar import KoreanLunarCalendar

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "tests", "fixtures", "samples.json")
FIRST, LAST = date(1900, 1, 31), date(2050, 1, 22)

rng = random.Random(20270101)
days = sorted(rng.sample(range((LAST - FIRST).days + 1), 300))
k = KoreanLunarCalendar()
rows = []
for n in [0, (LAST - FIRST).days] + days:
    d = FIRST + timedelta(days=n)
    k.setSolarDate(d.year, d.month, d.day)
    parts = k.getGapJaString().split(" ")  # 윤달이면 끝에 "(윤월)"이 붙는다
    y, dd = parts[0], next(p for p in parts if p.endswith("일"))
    rows.append({"solar": d.isoformat(), "lunar": [k.lunarYear, k.lunarMonth, k.lunarDay, bool(k.isIntercalation)],
                 "yearGapja": y, "dayGapja": dd})
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump({"source": "korean_lunar_calendar 0.4.0 (Python)", "rows": rows}, open(OUT, "w", encoding="utf-8"),
          ensure_ascii=False, indent=0)
print(f"완료: {OUT} {len(rows)}개")

# 설날·추석과 그 전날·다음날, 부처님오신날: python-holidays 0.111 한국 공휴일 이름(2000–2049)
import holidays  # noqa: E402
WANT = {"설날 전날", "설날", "설날 다음날", "추석 전날", "추석", "추석 다음날", "부처님오신날"}
feasts = {}
for y in range(2000, 2050):
    for d, name in holidays.KR(years=y, language="ko").items():
        for part in name.split("; "):
            part = "부처님오신날" if part == "석가탄신일" else part  # 2017년까지의 이름
            if part in WANT:
                feasts[d.isoformat()] = part
OUT2 = os.path.join(HERE, "..", "tests", "fixtures", "kr_feasts.json")
json.dump({"source": f"python-holidays {holidays.__version__} KR (ko)", "days": dict(sorted(feasts.items()))},
          open(OUT2, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print(f"완료: {OUT2} {len(feasts)}일")
