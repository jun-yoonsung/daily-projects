"""python-holidays(MIT) 패키지의 공휴일 규칙으로 웹에서 쓰는 data/ 를 만든다.

실행(프로젝트 폴더에서):  pip install --break-system-packages holidays==0.111
                         python3 tools/build_data.py
- 버전을 고정해 같은 결과가 나오게 한다(다른 버전이면 중단).
- 나라 이름(한/영)은 Node 의 Intl.DisplayNames(ICU)로 만든다.
- 결과: data/index.json(나라 목록·주말·건수), data/c/<코드>.json(나라별 공휴일·주말 근무일)
"""
import datetime as dt
import json
import os
import subprocess
import sys

import holidays
from holidays.registry import COUNTRIES

VERSION = "0.111"
YEARS = list(range(2024, 2031))
# 사람이 살지 않거나 상주 인구가 거의 없어 공휴일 규칙이 비어 있는 영토(목록에서 제외)
EXCLUDE = {"BV", "HM", "IO"}
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, "data")


def en_lang(h):
    langs = h.supported_languages or ()
    for pref in ("en_US", "en_GB"):
        if pref in langs:
            return pref
    for lang in langs:
        if lang.startswith("en"):
            return lang
    return None


def build_country(code):
    base = holidays.country_holidays(code, years=YEARS)
    default = base.default_language
    en = en_lang(base)
    has_ko = "ko" in (base.supported_languages or ())
    loc = holidays.country_holidays(code, years=YEARS, language=default) if default else base
    eng = holidays.country_holidays(code, years=YEARS, language=en) if en else None
    kor = holidays.country_holidays(code, years=YEARS, language="ko") if has_ko else None
    no_obs = holidays.country_holidays(code, years=YEARS, observed=False)
    rows = []
    for d in sorted(base.keys()):
        if d.year not in YEARS:
            continue
        local_names = loc.get_list(d)
        en_names = eng.get_list(d) if eng else local_names
        ko_names = kor.get_list(d) if kor else [None] * len(local_names)
        if not (len(local_names) == len(en_names) == len(ko_names)):
            raise SystemExit(f"{code} {d}: 언어별 이름 개수가 다름 {local_names} {en_names}")
        for i, local in enumerate(local_names):
            en_name = en_names[i]
            flags = ""
            if "observed" in en_name.lower() or d not in no_obs:
                flags += "o"
            if "estimated" in en_name.lower():
                flags += "e"
            row = [d.isoformat(), en_name, local]
            if kor:
                row.append(ko_names[i])
            if flags:
                while len(row) < 4:
                    row.append(None)
                row.append(flags)
            rows.append(row)
    # 파이썬 요일(월=0) → JS getUTCDay(일=0)
    weekend = sorted((w + 1) % 7 for w in base.weekend)
    wwd = sorted(d.isoformat() for d in getattr(base, "weekend_workdays", ()) if d.year in YEARS)
    start = max(YEARS[0], getattr(base, "start_year", YEARS[0]) or YEARS[0])
    end = min(YEARS[-1], getattr(base, "end_year", YEARS[-1]) or YEARS[-1])
    return {
        "code": code,
        "coverage": [start, end],
        "weekend": weekend,
        "langs": {"local": default, "en": en, "ko": has_ko},
        "holidays": rows,
        "weekendWorkdays": wwd,
    }


def ko_names(codes):
    script = (
        "const c=JSON.parse(process.argv[1]);"
        "const ko=new Intl.DisplayNames(['ko'],{type:'region',fallback:'none'});"
        "const en=new Intl.DisplayNames(['en'],{type:'region',fallback:'none'});"
        "const o={};for(const x of c){let a,b;try{a=ko.of(x)}catch(e){};try{b=en.of(x)}catch(e){};o[x]=[a||null,b||null]}"
        "console.log(JSON.stringify(o))"
    )
    out = subprocess.run(["node", "-e", script, json.dumps(codes)], capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def main():
    if holidays.__version__ != VERSION:
        raise SystemExit(f"holidays {VERSION} 가 필요합니다(현재 {holidays.__version__})")
    entries = {v[1]: v[0] for v in COUNTRIES.values()}  # 코드 → 클래스 이름
    codes = sorted(entries)
    names = ko_names(codes)
    os.makedirs(os.path.join(OUT, "c"), exist_ok=True)
    index = []
    for code in codes:
        data = build_country(code)
        if code in EXCLUDE:
            if data["holidays"]:
                raise SystemExit(f"{code} 는 공휴일이 생겼으므로 EXCLUDE 에서 빼야 함")
            continue
        with open(os.path.join(OUT, "c", f"{code}.json"), "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        ko, en = names.get(code, [None, None])
        # 클래스 이름(AlandIslands)을 영어 이름 대신 쓸 때 띄어쓰기
        cls = entries[code]
        fallback_en = "".join((" " + ch if ch.isupper() and i else ch) for i, ch in enumerate(cls))
        per_year = {}
        for row in data["holidays"]:
            per_year.setdefault(row[0][:4], set()).add(row[0])
        index.append({
            "code": code,
            "ko": ko or en or fallback_en,
            "en": en or fallback_en,
            "weekend": data["weekend"],
            "coverage": data["coverage"],
            "days": {y: len(s) for y, s in sorted(per_year.items())},
        })
    meta = {
        "source": "python-holidays",
        "version": VERSION,
        "license": "MIT",
        "years": [YEARS[0], YEARS[-1]],
        "built": dt.date.today().isoformat(),
        "countries": len(index),
    }
    with open(os.path.join(OUT, "index.json"), "w", encoding="utf-8") as f:
        json.dump({"meta": meta, "countries": index}, f, ensure_ascii=False, separators=(",", ":"))
    # MIT 조건: 저작권·허가 문구를 데이터와 함께 배포
    from importlib.metadata import distribution
    dist = distribution("holidays")
    lic = next(f for f in dist.files if f.name == "LICENSE")
    with open(os.path.join(OUT, "LICENSE-python-holidays.txt"), "w", encoding="utf-8") as f:
        f.write(lic.read_text(encoding="utf-8"))
    print(f"나라 {len(index)}곳, 연도 {YEARS[0]}–{YEARS[-1]} 생성")


if __name__ == "__main__":
    sys.exit(main())
