#!/usr/bin/env python3
"""A매치 맞대결 분석기 — 원본 내려받기 + 정제 (재현 가능).

원본: martj42/international_results (CC0 1.0), 커밋 고정.
한국어 나라 이름: npm i18n-iso-countries (MIT) langs/ko.json + 축구 전용 수동 표.

실행: python3 tools/build_data.py [--cache DIR]
결과: data/meta.json, data/teams.json, data/matches.json, data/scorers.json, data/goals.json
"""
import argparse
import collections
import csv
import datetime as dt
import glob
import hashlib
import json
import os
import subprocess
import sys

COMMIT = "ca84241bb3eed854a1956a2fab442fe4daad40dd"
REPO = "martj42/international_results"
RAW = f"https://raw.githubusercontent.com/{REPO}/{COMMIT}/"
FILES = ["results.csv", "shootouts.csv", "goalscorers.csv", "former_names.csv", "LICENSE"]
I18N_PKG = "i18n-iso-countries@7.14.0"

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "data")

# i18n-iso-countries 영어 이름과 다른 축구 전용 이름 → 한국어
MANUAL_KO = {
    "England": "잉글랜드", "Scotland": "스코틀랜드", "Wales": "웨일스",
    "Northern Ireland": "북아일랜드", "Republic of Ireland": "아일랜드",
    "DR Congo": "콩고민주공화국", "Czechoslovakia": "체코슬로바키아", "Syria": "시리아",
    "Yugoslavia": "유고슬라비아", "Moldova": "몰도바", "German DR": "동독",
    "Tahiti": "타히티", "Laos": "라오스", "Zanzibar": "잔지바르",
    "Vietnam Republic": "남베트남", "Macau": "마카오", "Brunei": "브루나이",
    "British Virgin Islands": "영국령 버진아일랜드", "Réunion": "레위니옹",
    "United States Virgin Islands": "미국령 버진아일랜드",
    "São Tomé and Príncipe": "상투메 프린시페", "Saint Martin": "생마르탱",
    "Sint Maarten": "신트마르턴", "Bonaire": "보네르", "Northern Cyprus": "북키프로스",
    "Falkland Islands": "포클랜드 제도", "Yemen DPR": "남예멘", "North Vietnam": "북베트남",
    "Vatican City": "바티칸", "Micronesia": "미크로네시아", "Saarland": "자를란트",
    "Basque Country": "바스크", "Catalonia": "카탈루냐", "Corsica": "코르시카",
    "Kurdistan": "쿠르디스탄", "Somaliland": "소말릴란드", "Greenland": "그린란드",
    "United Koreans in Japan": "재일본조선인", "Soviet Union": "소련",
    "Serbia and Montenegro": "세르비아 몬테네그로", "FR Yugoslavia": "유고슬라비아 연방",
    "Burma": "버마", "Ceylon": "실론", "Zaïre": "자이르", "Swaziland": "스와질란드",
    "Éire": "아일랜드(Éire)", "Irish Free State": "아일랜드 자유국",
    "United Arab Republic": "아랍 연합 공화국", "Mandatory Palestine": "영국령 팔레스타인",
    "Gold Coast": "골드코스트", "Malaya": "말라야", "Dahomey": "다호메이",
    "Upper Volta": "오트볼타", "Western Samoa": "서사모아", "Yemen AR": "북예멘",
    "Belgian Congo": "벨기에령 콩고", "Congo-Kinshasa": "콩고-킨샤사",
    "Southern Rhodesia": "남로디지아", "Northern Rhodesia": "북로디지아",
    "Tanganyika": "탕가니카", "Nyasaland": "니아살랜드", "British Guiana": "영국령 기아나",
    "Dutch Guyana": "네덜란드령 기아나", "Bohemia": "보헤미아",
    "Bohemia and Moravia": "보헤미아 모라비아", "Manchuria": "만주",
    "New Hebrides": "뉴헤브리디스", "Portuguese Guinea": "포르투갈령 기니",
    "French Somaliland": "프랑스령 소말릴란드",
}
# i18n 이름이 축구 관행과 다를 때 덮어쓰기
OVERRIDE_KO = {"South Korea": "대한민국", "North Korea": "북한", "United States": "미국",
               "Taiwan": "대만", "Ivory Coast": "코트디부아르",
               "Iran": "이란", "Russia": "러시아", "Turkey": "튀르키예",
               "Czech Republic": "체코", "Hong Kong": "홍콩", "Palestine": "팔레스타인",
               "Vietnam": "베트남", "Kosovo": "코소보",
               # i18n-iso-countries 7.14.0 ko.json 의 옛 표기·오타를 국립국어원 표기로
               "Poland": "폴란드", "Portugal": "포르투갈", "Tunisia": "튀니지",
               "United Arab Emirates": "아랍에미리트", "Zimbabwe": "짐바브웨",
               "South Africa": "남아프리카공화국", "Cyprus": "키프로스", "Ethiopia": "에티오피아",
               "Curaçao": "퀴라소", "Georgia": "조지아", "North Macedonia": "북마케도니아",
               "Eswatini": "에스와티니", "Faroe Islands": "페로 제도", "Cape Verde": "카보베르데",
               "Sierra Leone": "시에라리온", "Solomon Islands": "솔로몬 제도",
               "Kyrgyzstan": "키르기스스탄", "Guinea-Bissau": "기니비사우",
               "Turkmenistan": "투르크메니스탄", "Gibraltar": "지브롤터", "San Marino": "산마리노",
               "Saint Lucia": "세인트루시아", "Saint Kitts and Nevis": "세인트키츠 네비스",
               "Antigua and Barbuda": "앤티가 바부다",
               "Saint Vincent and the Grenadines": "세인트빈센트 그레나딘",
               "Papua New Guinea": "파푸아뉴기니", "Central African Republic": "중앙아프리카공화국",
               "Turks and Caicos Islands": "터크스 케이커스 제도", "Bosnia and Herzegovina": "보스니아 헤르체고비나"}

# K(대회 중요도) — World Football Elo 방식
MAJOR_FINALS = {"UEFA Euro", "Copa América", "African Cup of Nations", "AFC Asian Cup",
                "Gold Cup", "CONCACAF Championship", "Oceania Nations Cup",
                "Confederations Cup", "CONMEBOL–UEFA Cup of Champions"}


# 대륙 연맹 추정: 원본에 연맹 열이 없어, 연맹이 주관하는 대회(본선·예선·지역 대회) 참가 기록으로 정한다.
# 팀마다 가장 최근 CONF_WINDOW 경기(연맹 대회만) 중 가장 많은 연맹 → 호주(2006 OFC→AFC)·이스라엘·카자흐스탄 같은 이동을 반영하고,
# 초청 참가(코파 아메리카의 일본·카타르, 골드컵의 대한민국 등)는 다수결에서 밀린다. 기록이 없으면 "".
CONF_TOURNAMENTS = {
    "AFC": ["AFC Asian Cup", "AFC Asian Cup qualification", "AFC Challenge Cup", "AFC Challenge Cup qualification",
            "AFC Solidarity Cup", "AFF Championship", "AFF Championship qualification", "ASEAN Championship",
            "ASEAN Championship qualification", "EAFF Championship", "EAFF Championship qualification", "SAFF Cup",
            "WAFF Championship", "CAFA Nations Cup", "Gulf Cup"],
    "CAF": ["African Cup of Nations", "African Cup of Nations qualification", "COSAFA Cup", "COSAFA Cup qualification", "CECAFA Cup"],
    "UEFA": ["UEFA Euro", "UEFA Euro qualification", "UEFA Nations League"],
    "CONMEBOL": ["Copa América", "Copa América qualification"],
    "CONCACAF": ["Gold Cup", "Gold Cup qualification", "CONCACAF Nations League", "CONCACAF Nations League qualification",
                 "CFU Caribbean Cup", "CFU Caribbean Cup qualification", "UNCAF Cup", "CONCACAF Championship",
                 "CONCACAF Championship qualification"],
    "OFC": ["Oceania Nations Cup", "Oceania Nations Cup qualification"],
}
CONF_WINDOW = 60


def confederations(rows):
    """rows: 날짜순 (date, i, r). 반환: {팀: 연맹 코드}"""
    t2c = {t: c for c, ts in CONF_TOURNAMENTS.items() for t in ts}
    per = collections.defaultdict(list)
    for d, _, r in rows:
        c = t2c.get(r["tournament"])
        if c:
            per[r["home_team"]].append(c)
            per[r["away_team"]].append(c)
    out = {}
    for team, cs in per.items():
        recent = cs[-CONF_WINDOW:]
        cnt = collections.Counter(recent)
        best = max(cnt.values())
        # 동률이면 가장 최근 경기의 연맹
        out[team] = next(c for c in reversed(recent) if cnt[c] == best)
    return out


def k_class(name):
    """0=친선(20) 1=기타 대회(30) 2=예선·네이션스리그(40) 3=대륙 본선(50) 4=월드컵 본선(60)"""
    if name == "FIFA World Cup":
        return 4
    if name in MAJOR_FINALS:
        return 3
    if "qualification" in name or "Nations League" in name:
        return 2
    if name == "Friendly":
        return 0
    return 1


def fetch(cache):
    os.makedirs(cache, exist_ok=True)
    for f in FILES:
        p = os.path.join(cache, f)
        if not os.path.exists(p):
            subprocess.run(["curl", "-sSfL", "-o", p, RAW + f], check=True)
    pkg = os.path.join(cache, "i18n")
    if not os.path.exists(os.path.join(pkg, "package", "langs", "ko.json")):
        os.makedirs(pkg, exist_ok=True)
        subprocess.run(["npm", "pack", I18N_PKG, "--silent"], cwd=pkg, check=True,
                       stdout=subprocess.DEVNULL)
        tgz = glob.glob(os.path.join(pkg, "*.tgz"))[0]
        subprocess.run(["tar", "xzf", tgz], cwd=pkg, check=True)
    return pkg


def read_csv(path):
    with open(path, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def korean_names(pkg):
    langs = os.path.join(pkg, "package", "langs")
    en = json.load(open(os.path.join(langs, "en.json"), encoding="utf-8"))["countries"]
    ko = json.load(open(os.path.join(langs, "ko.json"), encoding="utf-8"))["countries"]
    m = {}
    for code, v in en.items():
        kv = ko.get(code)
        kv = kv[0] if isinstance(kv, list) else kv
        for n in (v if isinstance(v, list) else [v]):
            if kv:
                m.setdefault(n, kv)
    m.update(MANUAL_KO)
    m.update(OVERRIDE_KO)
    return m


def to_int(s, what, row):
    try:
        v = int(s)
    except ValueError:
        sys.exit(f"정수가 아닌 {what}: {s!r} ({row})")
    return v


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=os.path.join(HERE, "_raw"))
    a = ap.parse_args()
    pkg = fetch(a.cache)
    ko_map = korean_names(pkg)

    results = read_csv(os.path.join(a.cache, "results.csv"))
    shoot = read_csv(os.path.join(a.cache, "shootouts.csv"))
    goals = read_csv(os.path.join(a.cache, "goalscorers.csv"))

    # 정렬: 날짜 → 원본 순서 (안정 정렬)
    rows = []
    skipped = collections.Counter()
    for i, r in enumerate(results):
        if r["home_score"] in ("", "NA") or r["away_score"] in ("", "NA"):
            skipped["점수 없음(예정 경기)"] += 1
            continue
        if r["home_team"] == r["away_team"]:
            skipped["같은 팀끼리"] += 1
            continue
        d = dt.date.fromisoformat(r["date"])
        rows.append((d, i, r))
    rows.sort(key=lambda t: (t[0], t[1]))

    teams = sorted({r["home_team"] for _, _, r in rows} | {r["away_team"] for _, _, r in rows})
    tidx = {t: i for i, t in enumerate(teams)}
    tours = sorted({r["tournament"] for _, _, r in rows})
    tour_idx = {t: i for i, t in enumerate(tours)}
    places = sorted({r["country"] for _, _, r in rows})
    place_idx = {t: i for i, t in enumerate(places)}
    cities = sorted({r["city"] for _, _, r in rows})
    city_idx = {t: i for i, t in enumerate(cities)}

    # 승부차기: (날짜, 홈, 원정) → 승자
    key_to_row = {}
    dup_keys = 0
    for n, (d, _, r) in enumerate(rows):
        k = (r["date"], r["home_team"], r["away_team"])
        if k in key_to_row:
            dup_keys += 1
        key_to_row[k] = n
    so = {}
    so_unmatched = []
    so_aggregate = 0
    for s in shoot:
        k = (s["date"], s["home_team"], s["away_team"])
        n = key_to_row.get(k)
        if n is None:
            so_unmatched.append(k)
            continue
        r = rows[n][2]
        if r["home_score"] != r["away_score"]:
            so_aggregate += 1  # 두 경기 합산 동점 후 승부차기 (이 경기 점수는 비기지 않음)
        so[n] = 1 if s["winner"] == r["home_team"] else 2 if s["winner"] == r["away_team"] else 0
        if so[n] == 0:
            so_unmatched.append(k + ("승자 이름 불일치",))
            del so[n]

    flat = []
    prev = None
    base = rows[0][0]
    stats = collections.defaultdict(lambda: {"n": 0, "first": None, "last": None, "goals": 0})
    for n, (d, _, r) in enumerate(rows):
        delta = (d - (prev or base)).days
        prev = d
        hs = to_int(r["home_score"], "홈 점수", r)
        as_ = to_int(r["away_score"], "원정 점수", r)
        if not (0 <= hs <= 40 and 0 <= as_ <= 40):
            sys.exit(f"점수 범위 밖: {r}")
        neutral = {"TRUE": 1, "FALSE": 0}.get(r["neutral"])
        if neutral is None:
            sys.exit(f"neutral 값 이상: {r}")
        flat += [delta, tidx[r["home_team"]], tidx[r["away_team"]], hs, as_,
                 tour_idx[r["tournament"]], place_idx[r["country"]], city_idx[r["city"]],
                 neutral + 2 * so.get(n, 0)]
        stats[r["home_team"]]["goals"] += hs
        stats[r["away_team"]]["goals"] += as_
        for t in (r["home_team"], r["away_team"]):
            s = stats[t]
            s["n"] += 1
            s["first"] = s["first"] or r["date"]
            s["last"] = r["date"]

    # 득점자: 팀별 상위 10명 (자책골 제외)
    sc = collections.defaultdict(lambda: collections.defaultdict(lambda: [0, 0, None, None]))
    own_goals = 0
    covered = collections.Counter()  # 팀별 득점 기록 수(자책골 포함, 득점한 팀 기준)
    for g in goals:
        if g["team"] in tidx:
            covered[g["team"]] += 1
        if g["scorer"] in ("", "NA"):
            continue
        if g["own_goal"] == "TRUE":
            own_goals += 1
            continue
        if g["team"] not in tidx:
            continue
        e = sc[g["team"]][g["scorer"]]
        e[0] += 1
        e[1] += g["penalty"] == "TRUE"
        y = int(g["date"][:4])
        e[2] = y if e[2] is None else min(e[2], y)
        e[3] = y if e[3] is None else max(e[3], y)
    scorers = {}
    for t, d in sc.items():
        top = sorted(d.items(), key=lambda kv: (-kv[1][0], kv[0]))[:10]
        scorers[tidx[t]] = {"top": [[name, v[0], v[1], v[2], v[3]] for name, v in top],
                            "cov": [covered[t], stats[t]["goals"]]}

    # 경기별 득점 기록(맞대결 득점자용): 평탄 배열 [경기 번호, 선수 번호, 득점 팀(0 홈/1 원정), 분(없으면 -1), 플래그(1 PK, 2 자책골)]
    g_names, g_name_idx, g_rows, g_unmatched = [], {}, [], 0
    for g in goals:
        n = key_to_row.get((g["date"], g["home_team"], g["away_team"]))
        if n is None or g["scorer"] in ("", "NA"):
            g_unmatched += n is None
            continue
        r = rows[n][2]
        side = 0 if g["team"] == r["home_team"] else 1 if g["team"] == r["away_team"] else -1
        if side < 0:
            g_unmatched += 1
            continue
        if g["scorer"] not in g_name_idx:
            g_name_idx[g["scorer"]] = len(g_names); g_names.append(g["scorer"])
        try:
            minute = int(float(g["minute"]))
        except ValueError:
            minute = -1
        g_rows += [n, g_name_idx[g["scorer"]], side, minute, (g["penalty"] == "TRUE") + 2 * (g["own_goal"] == "TRUE")]
    goals_out = {"stride": 5, "names": g_names, "rows": g_rows,
                 "columns": ["match", "scorer", "side(0 home,1 away)", "minute(-1 unknown)", "flags(1 penalty, 2 own goal)"]}

    os.makedirs(OUT, exist_ok=True)
    conf = confederations(rows)
    team_out = [{"en": t, "ko": ko_map.get(t, t), "n": stats[t]["n"],
                 "first": stats[t]["first"], "last": stats[t]["last"], "c": conf.get(t, "")} for t in teams]
    meta = {
        "source": {"name": "International football results from 1872 to 2026",
                   "repo": f"https://github.com/{REPO}", "commit": COMMIT,
                   "license": "CC0 1.0 Universal (퍼블릭 도메인)",
                   "fetched": dt.date.today().isoformat()},
        "names": {"package": I18N_PKG, "license": "MIT"},
        "count": len(rows), "teams": len(teams), "shootouts": len(so),
        "first": rows[0][0].isoformat(), "last": rows[-1][0].isoformat(),
        "skipped": dict(skipped), "shootoutsUnmatched": len(so_unmatched), "shootoutsAggregate": so_aggregate,
        "duplicateKeys": dup_keys, "confCounts": dict(sorted(collections.Counter(conf.values()).items())), "ownGoalsExcluded": own_goals, "goalRows": len(g_rows) // 5, "goalsUnmatched": g_unmatched,
        "kNames": ["친선", "기타 대회", "예선·네이션스리그", "대륙 선수권 본선", "월드컵 본선"],
        "kValues": [20, 30, 40, 50, 60],
        "tournaments": [[t, k_class(t)] for t in tours],
        "places": [[p, ko_map.get(p, p)] for p in places],
        "cities": cities,
        "columns": ["dayDelta", "home", "away", "homeScore", "awayScore", "tournament",
                    "place", "city", "flags(neutral + 2*shootoutWinner)"],
    }
    matches = {"base": base.isoformat(), "stride": 9, "rows": flat}

    def dump(name, obj):
        p = os.path.join(OUT, name)
        with open(p, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        return os.path.getsize(p)

    sizes = {n: dump(n, o) for n, o in [("meta.json", meta), ("teams.json", team_out),
                                        ("matches.json", matches), ("scorers.json", scorers),
                                        ("goals.json", goals_out)]}
    h = hashlib.sha256(open(os.path.join(a.cache, "results.csv"), "rb").read()).hexdigest()[:16]
    print(f"경기 {len(rows)} · 팀 {len(teams)} · 대회 {len(tours)} · 승부차기 {len(so)}"
          f" (합산 동점 {so_aggregate}, 짝 없음 {len(so_unmatched)}) · 제외 {dict(skipped)} · results.csv sha256 {h}")
    if so_unmatched:
        print("승부차기 짝 없음 예:", so_unmatched[:5])
    print("한국어 이름 없음:", sum(1 for t in team_out if t["ko"] == t["en"]), "팀")
    print("크기:", {k: f"{v/1024:.0f}KB" for k, v in sizes.items()})


if __name__ == "__main__":
    main()
