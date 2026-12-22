"""정제 데이터(data/)를 원본 CSV 와 대조해 자동 검증한다.

실행: python3 tools/validate_data.py   (먼저 tools/build_data.py 로 캐시와 data/ 를 만든 뒤)
실패하면 종료 코드 1 과 함께 실패 항목을 모두 출력한다.
"""
import csv
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(HERE)
DATA = os.path.join(PROJ, "data")
sys.path.insert(0, HERE)
import build_data as B  # noqa: E402

errors = []


def check(cond, msg):
    if not cond:
        errors.append(msg)


def load(*p):
    with open(os.path.join(DATA, *p), encoding="utf-8") as f:
        return json.load(f)


def main():
    meta = load("meta.json")
    index = load("index.json")
    csv_path = os.path.join(B.CACHE, f"owid-energy-{B.OWID_COMMIT[:7]}.csv")
    with open(csv_path, encoding="utf-8") as f:
        raw = list(csv.DictReader(f))
    by_key = {}
    for r in raw:
        if r["iso_code"] and not r["iso_code"].startswith("OWID"):
            by_key[(r["iso_code"], int(r["year"]))] = r
        elif r["country"] in B.REGIONS:
            by_key[(B.REGIONS[r["country"]][0], int(r["year"]))] = r

    # 1) 목록: 코드 중복 없음, 필수 값, 한국어 이름
    codes = [e["code"] for e in index]
    check(len(codes) == len(set(codes)), "index.json 코드 중복")
    n_country = sum(1 for e in index if e["kind"] == "country")
    check(200 <= n_country <= 230, f"국가 수 이상: {n_country}")
    for e in index:
        check(e["ko"] and e["en"] and e["kind"] in ("country", "region"), f"필수 값 누락: {e['code']}")
    no_ko = [e["code"] for e in index if e["ko"] == e["en"]]
    check(len(no_ko) <= 5, f"한국어 이름 없는 항목이 많음: {no_ko}")
    check(next(e for e in index if e["code"] == "KOR")["ko"] == "대한민국", "대한민국 이름")

    # 2) 원본에서 전력 데이터가 있는 (국가, 연도) 수와 정제 결과 행 수가 같은지
    expected = {(c, y) for (c, y), r in by_key.items() if y >= B.YEAR_MIN and r["electricity_generation"]}
    got = set()
    total_files = 0
    for e in index:
        ser = load("c", e["code"] + ".json")
        total_files += 1
        ys = ser["years"]
        check(ys == sorted(set(ys)), f"{e['code']} 연도 중복/정렬 오류")
        check(ys[0] == e["first"] and ys[-1] == e["last"], f"{e['code']} first/last 불일치")
        for k in ["gen", "ci", "pc"] + [s["key"] for s in meta["sources"]]:
            check(len(ser[k]) == len(ys), f"{e['code']} {k} 길이 불일치")
        for i, y in enumerate(ys):
            got.add((e["code"], y))
            r = by_key[(e["code"], y)]
            gen = ser["gen"][i]
            # 3) 원본 값 그대로인지(반올림 오차 안)
            check(abs(gen - float(r["electricity_generation"])) < 0.001, f"{e['code']} {y} 총발전량 원본 불일치")
            check(gen >= 0, f"{e['code']} {y} 음수 발전량")
            ci = ser["ci"][i]
            if ci is not None:
                check(0 <= ci <= 1500, f"{e['code']} {y} 탄소 집약도 범위 밖: {ci}")
            parts = 0.0
            complete = True
            for s, (key, col, share_col, _) in zip(meta["sources"], B.SOURCES):
                v = ser[key][i]
                if v is None:
                    complete = False
                    continue
                check(v >= -0.001, f"{e['code']} {y} {key} 음수")
                parts += v
                # 4) 화면에서 계산하는 비중 = 원본 비중 열(있을 때) ±0.1%p
                if gen > 0.5 and r[share_col]:
                    share = 100 * v / gen
                    check(abs(share - float(r[share_col])) < 0.1,
                          f"{e['code']} {y} {key} 비중 {share:.2f} vs 원본 {r[share_col]}")
            # 4-1) 묶음(화석·재생·저탄소) 비중도 원본 비중 열과 ±0.1%p
            for key, col, share_col in B.GROUPS:
                v = ser[key][i]
                if v is not None and gen > 0.5 and r[share_col]:
                    check(abs(100 * v / gen - float(r[share_col])) < 0.1, f"{e['code']} {y} {key} 묶음 비중 불일치")
                if r[col]:
                    check(v is not None and abs(v - float(r[col])) < 0.001, f"{e['code']} {y} {key} 묶음 원본 불일치")
            # 4-2) 묶음 = 구성 요소 합 (모두 있을 때)
            comp = {"fossil": ["coal", "gas", "oil"], "renew": ["hydro", "wind", "solar", "bio", "other"]}
            for g, ks in comp.items():
                vs = [ser[k][i] for k in ks]
                if ser[g][i] is not None and None not in vs:
                    check(abs(sum(vs) - ser[g][i]) <= max(0.02 * gen, 0.05), f"{e['code']} {y} {g} 구성 합 불일치")
            # 5) 발전원 합 = 총발전량 (모두 있을 때, 2% 또는 0.05TWh 허용)
            if complete and gen > 0:
                check(abs(parts - gen) <= max(0.02 * gen, 0.05),
                      f"{e['code']} {y} 발전원 합 {parts:.3f} ≠ 총발전량 {gen}")
    check(got == expected, f"행 수 불일치: 정제 {len(got)} vs 원본 {len(expected)}")

    # 6) 연도 요약 파일과 국가 파일 일치, 포함 국가 수 = meta.coverage
    for y_str, cov in meta["coverage"].items():
        ys = load("y", y_str + ".json")
        check(sum(1 for c in ys if next(e for e in index if e["code"] == c)["kind"] == "country") == cov,
              f"{y_str} 포함 국가 수 불일치")
        for c, s in ys.items():
            ser = load("c", c + ".json")
            i = ser["years"].index(int(y_str))
            check(abs(s["gen"] - ser["gen"][i]) < 0.01, f"{y_str} {c} 요약 총발전량 불일치")
            shares = [s[k["key"]] for k in meta["sources"] if s[k["key"]] is not None]
            if len(shares) == len(meta["sources"]) and s["gen"] > 0.5:
                check(abs(sum(shares) - 100) < 2.5, f"{y_str} {c} 비중 합 {sum(shares):.2f}")

    # 7) 대표 표본(직접 손으로 원본과 맞춘 값)
    kor = load("c", "KOR.json")
    i = kor["years"].index(2024)
    check(kor["gen"][i] == 625.38, "대한민국 2024 총발전량 625.38 TWh")
    check(kor["ci"][i] == 415.5, "대한민국 2024 탄소 집약도 415.5")
    check(kor["lowc"][i] == 249.47, "대한민국 2024 저탄소 249.47 TWh")
    check(kor["other"][i] == 0.0, "대한민국 2024 기타 재생 = 기타(바이오 포함) − 바이오 = 0")

    # 8) 용량: 웹 데이터 합계 10MB 이하, 첫 화면 파일 작게
    size = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(DATA) for f in fs)
    check(size <= 10 * 1024 * 1024, f"웹 데이터 합계 {size} 바이트 > 10MB")
    check(os.path.getsize(os.path.join(DATA, "index.json")) < 60_000, "index.json 이 너무 큼")

    print(f"검사: 국가·지역 {len(index)}개, (국가,연도) 행 {len(got)}개, 연도 요약 {len(meta['coverage'])}개, "
          f"웹 데이터 {size/1024:.0f}KB")
    if errors:
        print(f"실패 {len(errors)}건:")
        for m in errors[:60]:
            print(" -", m)
        sys.exit(1)
    print("데이터 검증 통과")


if __name__ == "__main__":
    main()
