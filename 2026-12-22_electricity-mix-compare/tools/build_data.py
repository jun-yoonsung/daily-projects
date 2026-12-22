"""원본(OWID energy-data) 을 내려받아 웹에서 쓰는 정제 데이터(data/)를 만든다.

실행: python3 tools/build_data.py            (프로젝트 폴더 기준, 표준 라이브러리 + curl/npm 사용)
      python3 tools/build_data.py --offline  (이미 받은 tools/.cache 만 사용)

- 원본: owid/energy-data 저장소의 owid-energy-data.csv (커밋 고정, CC BY 4.0, 전력 지표 원출처 Ember CC BY 4.0)
- 한국어 국가 이름: npm 패키지 i18n-iso-countries(MIT) 의 langs/ko.json
- 결과:
  data/meta.json      데이터 기준·출처·연도 범위·발전원 정의
  data/index.json     국가/지역 목록(검색용, 첫 화면에서 받음)
  data/y/<연도>.json   그 해 국가별 요약(순위·비교용, 연도를 고를 때 받음)
  data/c/<코드>.json  국가별 연도 시계열(선택했을 때만 받음)
큰 원본은 tools/.cache 에만 두고 커밋하지 않는다.
"""
import csv
import json
import os
import subprocess
import sys
import tarfile

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(HERE)
CACHE = os.path.join(HERE, ".cache")
OUT = os.path.join(PROJ, "data")

OWID_COMMIT = "9fb7950cb2a07a07ae5576f19ff075e48471dd69"
CSV_URL = f"https://raw.githubusercontent.com/owid/energy-data/{OWID_COMMIT}/owid-energy-data.csv"
NAMES_PKG = "i18n-iso-countries@7.14.0"
YEAR_MIN = 1985
SUMMARY_MIN = 1990  # 순위·비교용 연도 요약을 만드는 첫 해

# 발전원: (키, 원본 TWh 열, 원본 비중 열, 한국어 이름)
SOURCES = [
    ("coal", "coal_electricity", "coal_share_elec", "석탄"),
    ("gas", "gas_electricity", "gas_share_elec", "가스"),
    ("oil", "oil_electricity", "oil_share_elec", "석유"),
    ("nuclear", "nuclear_electricity", "nuclear_share_elec", "원자력"),
    ("hydro", "hydro_electricity", "hydro_share_elec", "수력"),
    ("wind", "wind_electricity", "wind_share_elec", "풍력"),
    ("solar", "solar_electricity", "solar_share_elec", "태양광"),
    ("bio", "biofuel_electricity", "biofuel_share_elec", "바이오"),
    ("other", "other_renewable_exc_biofuel_electricity", "other_renewables_share_elec_exc_biofuel", "기타 재생"),
]
EXTRA = [
    ("gen", "electricity_generation"),        # 총발전량 TWh
    ("ci", "carbon_intensity_elec"),          # 탄소 집약도 gCO2e/kWh
    ("pc", "per_capita_electricity"),         # 1인당 발전량 kWh
    ("dem", "electricity_demand"),            # 전력 수요 TWh
    ("imp", "net_elec_imports"),              # 순수입 TWh
    ("pop", "population"),
]
# 묶음 발전량: 원본 합계 열을 그대로 쓴다(구성 요소 하나가 비어도 합계는 있는 경우가 많음)
GROUPS = [
    ("fossil", "fossil_electricity", "fossil_share_elec"),
    ("renew", "renewables_electricity", "renewables_share_elec"),
    ("lowc", "low_carbon_electricity", "low_carbon_share_elec"),
]
# 국가가 아닌 행 중 보여 줄 지역(원본 이름 → 코드, 한국어 이름)
REGIONS = {
    "World": ("WLD", "세계"),
    "Asia": ("ASI", "아시아"),
    "Europe": ("EUR", "유럽"),
    "European Union (27)": ("EU27", "유럽연합(27)"),
    "South America": ("SAM", "남아메리카"),
    "Africa": ("AFR", "아프리카"),
    "Oceania": ("OCE", "오세아니아"),
    "OECD (Ember)": ("OECD", "OECD"),
    "High-income countries": ("HIC", "고소득 국가"),
}
# i18n-iso-countries 에 없거나 다듬을 이름
NAME_FIX = {"KOR": "대한민국", "PRK": "북한", "USA": "미국", "GBR": "영국", "XKX": "코소보"}


def run(cmd, cwd=None):
    subprocess.run(cmd, cwd=cwd, check=True)


def fetch(offline):
    os.makedirs(CACHE, exist_ok=True)
    csv_path = os.path.join(CACHE, f"owid-energy-{OWID_COMMIT[:7]}.csv")
    pkg_dir = os.path.join(CACHE, "i18n-iso-countries")
    if not os.path.exists(csv_path):
        if offline:
            sys.exit("오프라인 모드인데 원본 CSV 가 캐시에 없습니다: " + csv_path)
        run(["curl", "-sSfL", "--max-time", "120", "-o", csv_path, CSV_URL])
    if not os.path.exists(pkg_dir):
        if offline:
            sys.exit("오프라인 모드인데 이름 패키지가 캐시에 없습니다: " + pkg_dir)
        out = subprocess.run(["npm", "pack", NAMES_PKG, "--silent"], cwd=CACHE, check=True,
                             capture_output=True, text=True).stdout.strip().splitlines()[-1]
        with tarfile.open(os.path.join(CACHE, out)) as tf:
            tf.extractall(os.path.join(CACHE, "_pkg"), filter="data")
        os.rename(os.path.join(CACHE, "_pkg", "package"), pkg_dir)
        os.remove(os.path.join(CACHE, out))
    return csv_path, pkg_dir


def korean_names(pkg_dir):
    with open(os.path.join(pkg_dir, "codes.json"), encoding="utf-8") as f:
        codes = json.load(f)  # [[alpha2, alpha3, numeric], ...]
    with open(os.path.join(pkg_dir, "langs", "ko.json"), encoding="utf-8") as f:
        ko = json.load(f)["countries"]
    names = {}
    for c in codes:
        a2, a3 = c[0], c[1]
        v = ko.get(a2)
        if isinstance(v, list):
            v = v[0]
        if v:
            names[a3] = v
    names.update(NAME_FIX)
    return names


def num(s):
    if s is None or s == "":
        return None
    v = float(s)
    return v


def rnd(v, d):
    return None if v is None else round(v, d)


def build(csv_path, pkg_dir):
    names = korean_names(pkg_dir)
    entities = {}  # code -> dict
    with open(csv_path, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            country, iso = r["country"], r["iso_code"]
            if iso and not iso.startswith("OWID"):
                code, ko, kind = iso, names.get(iso), "country"
            elif country in REGIONS:
                code, ko = REGIONS[country]
                kind = "region"
            else:
                continue
            year = int(r["year"])
            if year < YEAR_MIN:
                continue
            gen = num(r["electricity_generation"])
            if gen is None:
                continue  # 전력 데이터가 없는 해는 버린다
            e = entities.setdefault(code, {"code": code, "en": country, "ko": ko or country,
                                           "kind": kind, "rows": []})
            row = {"y": year}
            for key, col in EXTRA:
                row[key] = num(r[col])
            for key, col, share_col, _ in SOURCES:
                row[key] = num(r[col])
            # 기타 재생(바이오 제외)이 비어 있으면 '기타 재생(바이오 포함) − 바이오' 로 채운다
            if row["other"] is None:
                o, b = num(r["other_renewable_electricity"]), num(r["biofuel_electricity"])
                if o is not None and b is not None:
                    row["other"] = max(0.0, o - b)
            for key, col, _ in GROUPS:
                row[key] = num(r[col])
            e["rows"].append(row)
    return entities


def to_series(e):
    """국가 파일: 열 지향(연도 배열 + 지표별 배열)으로 작게 만든다."""
    rows = sorted(e["rows"], key=lambda r: r["y"])
    out = {"code": e["code"], "ko": e["ko"], "en": e["en"], "kind": e["kind"],
           "years": [r["y"] for r in rows]}
    for key, _ in EXTRA:
        d = 0 if key == "pop" else (1 if key in ("pc", "ci") else 3)
        out[key] = [rnd(r[key], d) for r in rows]
    for key, *_ in SOURCES:
        out[key] = [rnd(r[key], 3) for r in rows]
    for key, *_ in GROUPS:
        out[key] = [rnd(r[key], 3) for r in rows]
    return out


def summary(row):
    """순위·목록용 한 해 요약: 총발전량, 탄소 집약도, 1인당, 발전원별 비중(%)."""
    gen = row["gen"]
    s = {"gen": rnd(gen, 2), "ci": rnd(row["ci"], 1), "pc": rnd(row["pc"], 0)}
    for key, *_ in SOURCES + GROUPS:
        v = row[key]
        s[key] = None if v is None or not gen else round(100 * v / gen, 2)
    return s


def main():
    offline = "--offline" in sys.argv
    csv_path, pkg_dir = fetch(offline)
    entities = build(csv_path, pkg_dir)
    for sub in ("c", "y"):
        os.makedirs(os.path.join(OUT, sub), exist_ok=True)
        for name in os.listdir(os.path.join(OUT, sub)):
            os.remove(os.path.join(OUT, sub, name))

    index = []
    years_all = set()
    by_year = {}
    for code in sorted(entities):
        e = entities[code]
        ser = to_series(e)
        with open(os.path.join(OUT, "c", code + ".json"), "w", encoding="utf-8") as f:
            json.dump(ser, f, ensure_ascii=False, separators=(",", ":"))
        for r in e["rows"]:
            if r["y"] >= SUMMARY_MIN:
                by_year.setdefault(r["y"], {})[code] = summary(r)
            years_all.add(r["y"])
        index.append({"code": code, "ko": e["ko"], "en": e["en"], "kind": e["kind"],
                      "first": ser["years"][0], "last": ser["years"][-1]})
    with open(os.path.join(OUT, "index.json"), "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, separators=(",", ":"))
    kinds = {e["code"]: e["kind"] for e in index}
    coverage = {}
    for y in sorted(by_year):
        with open(os.path.join(OUT, "y", f"{y}.json"), "w", encoding="utf-8") as f:
            json.dump(by_year[y], f, ensure_ascii=False, separators=(",", ":"))
        coverage[str(y)] = sum(1 for c in by_year[y] if kinds[c] == "country")
    meta = {
        "dataset": "Our World in Data — Energy dataset (legacy, owid/energy-data)",
        "commit": OWID_COMMIT,
        "csv": CSV_URL,
        "dataUpdated": "2026-04-27",
        "retrieved": __import__("datetime").date.today().isoformat(),
        "license": "CC BY 4.0 (Our World in Data); 전력 지표 원출처 Ember Yearly Electricity Data CC BY 4.0, "
                   "이전 연도 일부 Energy Institute Statistical Review",
        "citation": "Ember (2026); Energy Institute – Statistical Review of World Energy — "
                    "with major processing by Our World in Data",
        "yearMin": YEAR_MIN,
        "yearMax": max(years_all),
        "summaryYearMin": SUMMARY_MIN,
        "coverage": coverage,
        "sources": [{"key": k, "ko": ko} for k, _, _, ko in SOURCES],
        "units": {"gen": "TWh", "ci": "gCO₂e/kWh", "pc": "kWh/명", "dem": "TWh", "imp": "TWh"},
    }
    with open(os.path.join(OUT, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    n_c = sum(1 for e in index if e["kind"] == "country")
    print(f"완료: 국가 {n_c}개, 지역 {len(index) - n_c}개, 연도 {YEAR_MIN}–{meta['yearMax']}")


if __name__ == "__main__":
    main()
