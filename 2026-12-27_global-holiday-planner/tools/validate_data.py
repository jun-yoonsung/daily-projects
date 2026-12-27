"""data/ 정제 결과 검증. 실행(프로젝트 폴더): python3 tools/validate_data.py
- 형식·범위·정렬·중복·건수 검사, 원본 라이브러리(python-holidays 0.111) 재계산과 대조
- core.js 근무 판정(Node)과 python-holidays is_working_day 전수 대조
- 영업일 계산 표본을 get_nth_working_day 와 대조
- 참고: date-holidays(npm) 가 설치돼 있으면 주요 나라 공휴일 날짜 일치율 출력
"""
import datetime as dt
import json
import os
import re
import subprocess
import sys

import holidays

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = []


def check(cond, msg):
    if not cond:
        fails.append(msg)


def main():
    index = json.load(open(os.path.join(ROOT, "data/index.json"), encoding="utf-8"))
    meta = index["meta"]
    check(meta["version"] == holidays.__version__, f"버전 불일치 {meta['version']} vs {holidays.__version__}")
    y0, y1 = meta["years"]
    years = list(range(y0, y1 + 1))
    files = sorted(f[:-5] for f in os.listdir(os.path.join(ROOT, "data/c")) if f.endswith(".json"))
    codes = [c["code"] for c in index["countries"]]
    check(files == sorted(codes), "나라 파일 목록과 index 불일치")
    check(len(codes) == meta["countries"] == 247, f"나라 수 {len(codes)}")
    total_rows = 0
    for info in index["countries"]:
        code = info["code"]
        d = json.load(open(os.path.join(ROOT, "data/c", f"{code}.json"), encoding="utf-8"))
        check(info["ko"] and info["en"], f"{code} 이름 없음")
        cov = d["coverage"]
        rows = d["holidays"]
        total_rows += len(rows)
        dates = [r[0] for r in rows]
        check(dates == sorted(dates), f"{code} 정렬 안 됨")
        seen = set()
        for r in rows:
            check(re.fullmatch(r"\d{4}-\d{2}-\d{2}", r[0]) is not None, f"{code} 날짜 형식 {r[0]}")
            check(cov[0] <= int(r[0][:4]) <= cov[1], f"{code} 적용 연도 밖 {r[0]}")
            check(bool(r[1]) and bool(r[2]), f"{code} 이름 비어 있음 {r}")
            key = (r[0], r[1])
            check(key not in seen, f"{code} 중복 {key}")
            seen.add(key)
        # 원본 재계산
        lib = holidays.country_holidays(code, years=years)
        lib_rows = sum(len(lib.get_list(day)) for day in lib if day.year in years)
        check(lib_rows == len(rows), f"{code} 행 수 {len(rows)} vs 원본 {lib_rows}")
        per_year = {}
        for x in set(dates):
            per_year[x[:4]] = per_year.get(x[:4], 0) + 1
        check(per_year == info["days"], f"{code} 연도별 건수 불일치")
        check(sorted((w + 1) % 7 for w in lib.weekend) == d["weekend"], f"{code} 주말 불일치")
    print(f"형식·원본 대조: 나라 {len(codes)}곳, 공휴일 행 {total_rows}")

    # 근무 판정 전수 대조
    out = subprocess.run(["node", os.path.join(ROOT, "tools/dump_nonworking.mjs")], capture_output=True, text=True, check=True)
    js = json.loads(out.stdout)
    compared = mism = 0
    for info in index["countries"]:
        code = info["code"]
        lib = holidays.country_holidays(code, years=years)
        cov = info["coverage"]
        off_py = []
        nodata = 0
        day = dt.date(y0, 1, 1)
        while day <= dt.date(y1, 12, 31):
            if cov[0] <= day.year <= cov[1]:
                compared += 1
                if not lib.is_working_day(day):
                    off_py.append(day.isoformat())
            else:
                nodata += 1
            day += dt.timedelta(1)
        if off_py != js[code]["off"] or nodata != js[code]["nodata"]:
            mism += 1
            a, b = set(off_py), set(js[code]["off"])
            fails.append(f"{code} 근무 판정 불일치: 파이썬만 {sorted(a - b)[:3]} JS만 {sorted(b - a)[:3]}")
    print(f"근무 판정 전수 대조: {compared}일 비교, 불일치 나라 {mism}")

    # 영업일 계산 표본 (Node 로 core.addBusinessDays 실행)
    samples = [("CN", "2026-09-25", 10), ("KR", "2026-02-13", 1), ("KR", "2026-09-23", 5), ("SA", "2027-03-01", 20),
               ("US", "2026-12-24", 3), ("JP", "2026-04-28", 7), ("IL", "2026-09-10", 15), ("DE", "2026-12-23", 0),
               ("AE", "2026-03-18", 4), ("VN", "2026-02-10", 10)]
    script = (
        "import {readFileSync} from 'node:fs';import {makeCountry,addBusinessDays} from '" + os.path.join(ROOT, "src/core.js") + "';"
        "const S=JSON.parse(process.argv[1]);const o=[];for(const [c,s,n] of S){"
        "const C=makeCountry(JSON.parse(readFileSync('" + os.path.join(ROOT, "data/c/") + "'+c+'.json','utf8')));"
        "o.push(addBusinessDays([C],s,n,{min:'2024-01-01',max:'2030-12-31'}).result)}console.log(JSON.stringify(o))"
    )
    res = json.loads(subprocess.run(["node", "--input-type=module", "-e", script, json.dumps(samples)], capture_output=True, text=True, check=True).stdout)
    for (code, start, n), got in zip(samples, res):
        lib = holidays.country_holidays(code, years=years)
        exp = lib.get_nth_working_day(start, n).isoformat()
        check(got == exp, f"영업일 {code} {start}+{n}: JS {got} vs 파이썬 {exp}")
    print(f"영업일 계산 표본 {len(samples)}건 대조")

    # 표본 값
    kr = json.load(open(os.path.join(ROOT, "data/c/KR.json"), encoding="utf-8"))
    kr26 = [r for r in kr["holidays"] if r[0].startswith("2026")]
    check(len(kr26) == 22, f"KR 2026 행 수 {len(kr26)}")
    kr26d = {r[0] for r in kr26}
    for x in ["2026-02-16", "2026-02-17", "2026-02-18", "2026-09-24", "2026-09-25", "2026-09-26", "2026-06-03"]:
        check(x in kr26d, f"KR 2026 {x} 없음")
    obs = sorted(r[0] for r in kr26 if len(r) > 4 and "o" in (r[4] or ""))
    check(obs == ["2026-03-02", "2026-05-25", "2026-08-17", "2026-10-05"], f"KR 대체 휴일 {obs}")
    sa = json.load(open(os.path.join(ROOT, "data/c/SA.json"), encoding="utf-8"))
    check(sa["weekend"] == [5, 6], "SA 주말 금·토 아님")
    cn = json.load(open(os.path.join(ROOT, "data/c/CN.json"), encoding="utf-8"))
    check(len([x for x in cn["weekendWorkdays"] if x.startswith("2026")]) == 6, "CN 2026 주말 근무일 6일 아님")
    print("표본 확인: KR 2026 22건·대체 휴일 4일, SA 주말, CN 주말 근무일")

    crosscheck(years)

    if fails:
        print("실패", len(fails))
        for f in fails[:30]:
            print(" -", f)
        return 1
    print("검증 통과")
    return 0


def crosscheck(years):
    """참고용: date-holidays(npm) 공휴일 날짜와 일치율. 설치돼 있지 않으면 건너뜀."""
    dh = os.environ.get("DATE_HOLIDAYS_DIR", "/tmp/dh")
    if not os.path.isdir(os.path.join(dh, "node_modules/date-holidays")):
        print("교차 확인 건너뜀(date-holidays 없음: DATE_HOLIDAYS_DIR 에 npm i date-holidays)")
        return
    codes = ["KR", "US", "JP", "CN", "DE", "GB", "FR", "VN", "IN", "SA", "AE", "SG", "AU", "TW"]
    script = (
        "const H=require('date-holidays');const o={};for(const c of JSON.parse(process.argv[1])){const h=new H(c);const s=new Set();"
        "for(const y of [2026]){for(const x of h.getHolidays(y)){if(x.type!=='public')continue;"
        "const n=Math.max(1,Math.round((x.end-x.start)/864e5));const b=new Date(x.date.slice(0,10)+'T00:00:00Z');"
        "for(let i=0;i<n;i++)s.add(new Date(b.getTime()+i*864e5).toISOString().slice(0,10))}}o[c]=[...s]}"
        "console.log(JSON.stringify(o))"
    )
    env = dict(os.environ, TZ="UTC")
    r = subprocess.run(["node", "-e", script, json.dumps(codes)], capture_output=True, text=True, cwd=dh, env=env)
    if r.returncode:
        print("교차 확인 실패(참고용):", r.stderr[:200])
        return
    other = json.loads(r.stdout)
    parts = []
    for c in codes:
        d = json.load(open(os.path.join(ROOT, "data/c", f"{c}.json"), encoding="utf-8"))
        mine = {x[0] for x in d["holidays"] if x[0].startswith("2026")}
        theirs = {x for x in other[c] if x.startswith("2026")}
        if not mine:
            continue
        parts.append(f"{c} {len(mine & theirs)}/{len(mine)}")
    print("참고 — date-holidays 2026 날짜 일치(우리 날짜 중 상대에도 있는 수):", ", ".join(parts))


if __name__ == "__main__":
    sys.exit(main())
