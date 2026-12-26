#!/usr/bin/env python3
"""정제 결과 자동 검증: 원본(results.csv 등)과 data/*.json 대조.

실행: python3 tools/validate_data.py [--cache DIR]   (build_data.py 를 먼저 실행해 원본 캐시가 있어야 함)
- 행 수·필수 값·범위·정렬·중복, 팀별 경기 수·전체 득점 합계 원본 대조
- 표본 맞대결(한국–일본 등) 원본 재계산 대조
- 파이썬으로 따로 구현한 Elo 와 src/core.js(Node) 결과 대조
- 웹 데이터 크기 10MB 이하
"""
import argparse
import collections
import csv
import datetime as dt
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA = os.path.join(ROOT, "data")
fails = []


def check(name, cond, extra=""):
    print(("통과" if cond else "실패"), name, extra)
    if not cond:
        fails.append(name)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=os.path.join(HERE, "_raw"))
    a = ap.parse_args()
    raw = list(csv.DictReader(open(os.path.join(a.cache, "results.csv"), encoding="utf-8", newline="")))
    shoot = list(csv.DictReader(open(os.path.join(a.cache, "shootouts.csv"), encoding="utf-8", newline="")))
    load = lambda f: json.load(open(os.path.join(DATA, f), encoding="utf-8"))
    meta, teams, mj, scorers = load("meta.json"), load("teams.json"), load("matches.json"), load("scorers.json")
    model = load("model.json") if os.path.exists(os.path.join(DATA, "model.json")) else None

    # 디코드
    rows = mj["rows"]
    st = mj["stride"]
    base = dt.date.fromisoformat(mj["base"])
    day = 0
    ms = []
    for i in range(0, len(rows), st):
        day += rows[i]
        ms.append({"date": (base + dt.timedelta(days=day)).isoformat(), "h": teams[rows[i + 1]]["en"],
                   "a": teams[rows[i + 2]]["en"], "hs": rows[i + 3], "as": rows[i + 4],
                   "t": meta["tournaments"][rows[i + 5]][0], "k": meta["tournaments"][rows[i + 5]][1],
                   "country": meta["places"][rows[i + 6]][0], "city": meta["cities"][rows[i + 7]],
                   "neutral": rows[i + 8] & 1, "so": rows[i + 8] >> 1})

    check("행 수 = 원본", len(ms) == len(raw) == meta["count"], f"{len(ms)} / 원본 {len(raw)}")
    check("팀 수", len(teams) == meta["teams"] == len({r["home_team"] for r in raw} | {r["away_team"] for r in raw}), str(len(teams)))
    check("날짜 정렬·기간", all(ms[i]["date"] <= ms[i + 1]["date"] for i in range(len(ms) - 1))
          and ms[0]["date"] == meta["first"] == min(r["date"] for r in raw)
          and ms[-1]["date"] == meta["last"] == max(r["date"] for r in raw), f'{meta["first"]} ~ {meta["last"]}')
    check("필수 값·범위", all(0 <= m["hs"] <= 40 and 0 <= m["as"] <= 40 and m["h"] != m["a"] and m["t"] and m["so"] in (0, 1, 2) for m in ms))
    check("K 등급 0–4", all(0 <= t[1] <= 4 for t in meta["tournaments"]))

    # 다중집합 대조 (날짜·팀·점수·대회·장소·중립이 원본과 1:1)
    key = lambda d, h, aw, hs, as_, t, c, ci, n: (d, h, aw, int(hs), int(as_), t, c, ci, int(n))
    src = collections.Counter(key(r["date"], r["home_team"], r["away_team"], r["home_score"], r["away_score"],
                                  r["tournament"], r["country"], r["city"], r["neutral"] == "TRUE") for r in raw)
    out = collections.Counter(key(m["date"], m["h"], m["a"], m["hs"], m["as"], m["t"], m["country"], m["city"], m["neutral"]) for m in ms)
    check("모든 경기 원본과 1:1 일치", src == out)
    dups = sum(c - 1 for c in collections.Counter((m["date"], m["h"], m["a"]) for m in ms).values() if c > 1)
    check("같은 날 같은 대진 중복 = 원본과 같음", dups == meta["duplicateKeys"], f"{dups}건")

    check("전체 득점 합계", sum(m["hs"] + m["as"] for m in ms) == sum(int(r["home_score"]) + int(r["away_score"]) for r in raw),
          str(sum(m["hs"] + m["as"] for m in ms)))
    cnt = collections.Counter([r["home_team"] for r in raw] + [r["away_team"] for r in raw])
    check("팀별 경기 수", all(t["n"] == cnt[t["en"]] for t in teams))
    check("승부차기 수", sum(1 for m in ms if m["so"]) == meta["shootouts"] == len(shoot) - meta["shootoutsUnmatched"],
          f'{meta["shootouts"]} (원본 {len(shoot)}, 짝 없음 {meta["shootoutsUnmatched"]})')
    so_ok = True
    sidx = {(m["date"], m["h"], m["a"]): m for m in ms}
    for s in shoot:
        m = sidx.get((s["date"], s["home_team"], s["away_team"]))
        if m and m["so"] and (m["h"] if m["so"] == 1 else m["a"]) != s["winner"]:
            so_ok = False
    check("승부차기 승자 원본 대조", so_ok)

    # 표본 맞대결 원본 재계산
    def h2h(A, B):
        w = d = l = gf = ga = 0
        for r in raw:
            if {r["home_team"], r["away_team"]} != {A, B}:
                continue
            x, y = (int(r["home_score"]), int(r["away_score"])) if r["home_team"] == A else (int(r["away_score"]), int(r["home_score"]))
            gf += x; ga += y
            w += x > y; d += x == y; l += x < y
        return w, d, l, gf, ga
    # 고정 시드로 고른 무작위 40쌍(실제로 맞붙은 쌍) + 아래 대표 4쌍
    import random
    pairs_all = sorted({tuple(sorted((r["home_team"], r["away_team"]))) for r in raw})
    rnd_pairs = random.Random(20261225).sample(pairs_all, 40)
    sample = {("South Korea", "Japan"): h2h("South Korea", "Japan"), ("South Korea", "Iran"): h2h("South Korea", "Iran"),
              ("England", "Scotland"): h2h("England", "Scotland"), ("Brazil", "Argentina"): h2h("Brazil", "Argentina")}
    # 표본 대회별 성적 원본 재계산 (월드컵·대륙 본선·월드컵 예선)
    MAJOR = {t[0] for t in meta["tournaments"] if t[1] >= 3} | {"FIFA World Cup qualification"}
    def tours(A):
        out = {}
        for r in raw:
            if A not in (r["home_team"], r["away_team"]) or r["tournament"] not in MAJOR:
                continue
            x, y = (int(r["home_score"]), int(r["away_score"])) if r["home_team"] == A else (int(r["away_score"]), int(r["home_score"]))
            o = out.setdefault(r["tournament"], [0, 0, 0, 0, 0, 0, set()])
            o[0] += 1; o[1] += x > y; o[2] += x == y; o[3] += x < y; o[4] += x; o[5] += y; o[6].add(r["date"][:4])
        return {k: v[:6] + [len(v[6])] for k, v in out.items()}
    tour_teams = ["South Korea", "Brazil", "Germany", "Japan"]
    def opps(A):
        out = collections.Counter()
        for r in raw:
            if r["home_team"] == A: out[r["away_team"]] += 1
            elif r["away_team"] == A: out[r["home_team"]] += 1
        return dict(out)
    opp_raw = {t: opps(t) for t in tour_teams}
    tour_raw = {t: tours(t) for t in tour_teams}
    print("  표본 대회 성적(원본 재계산, 대한민국 월드컵 [경기,승,무,패,득,실,출전]):", tour_raw["South Korea"].get("FIFA World Cup"))
    for a_, b_ in rnd_pairs:
        sample[(a_, b_)] = h2h(a_, b_)
    # 맞대결 득점자 원본 재계산 (자책골 제외, 팀별 선수 골 수)
    goals_raw = list(csv.DictReader(open(os.path.join(a.cache, "goalscorers.csv"), encoding="utf-8", newline="")))
    def h2h_sc(A, B):
        t = {A: collections.Counter(), B: collections.Counter()}; og = 0
        for r in goals_raw:
            if {r["home_team"], r["away_team"]} != {A, B} or r["scorer"] in ("", "NA"):
                continue
            if r["own_goal"] == "TRUE":
                og += 1; continue
            t[r["team"]][r["scorer"]] += 1
        return [dict(t[A]), dict(t[B]), og]
    sc_raw = {f"{x}|{y}": h2h_sc(x, y) for (x, y) in sample}
    print("  표본 맞대결(원본 재계산, 대표 4쌍 + 무작위 40쌍):", {f"{a}-{b}": v for (a, b), v in list(sample.items())[:4]})

    # 파이썬 독립 Elo
    KV = meta["kValues"]
    rating = collections.defaultdict(lambda: 1500.0)
    for m in ms:
        rh, ra = rating[m["h"]], rating[m["a"]]
        dr = rh - ra + (0 if m["neutral"] else 100)
        we = 1 / (1 + 10 ** (-dr / 400))
        w = 1 if m["hs"] > m["as"] else 0 if m["hs"] < m["as"] else 0.5
        n = abs(m["hs"] - m["as"])
        g = 1 if n <= 1 else 1.5 if n == 2 else (11 + n) / 8
        delta = KV[m["k"]] * g * (w - we)
        rating[m["h"]] = rh + delta
        rating[m["a"]] = ra - delta

    js = r"""
import('./src/core.js').then((c) => {
  const fs = require('fs'); const L = (f) => JSON.parse(fs.readFileSync('data/' + f));
  const meta = L('meta.json'), teams = L('teams.json');
  const ms = c.decodeMatches(L('matches.json'), meta.tournaments.map((t) => t[1]));
  const elo = c.computeElo(ms, teams.length);
  const out = {}; teams.forEach((t, i) => { out[t.en] = elo.rating[i]; });
  const pairs = %s; const h = {};
  for (const [a, b] of pairs) {
    const A = teams.findIndex((t) => t.en === a), B = teams.findIndex((t) => t.en === b);
    const r = c.headToHead(ms, A, B); h[a + '|' + b] = [r.w, r.d, r.l, r.gf, r.ga];
  }
  const major = meta.tournaments.map((t, i) => (t[1] >= 3 || t[0] === 'FIFA World Cup qualification' ? i : -1)).filter((i) => i >= 0);
  const tr = {};
  for (const name of %s) {
    const A = teams.findIndex((t) => t.en === name);
    tr[name] = Object.fromEntries(c.tournamentRecord(ms, A, major).map((r) => [meta.tournaments[r.t][0], [r.n, r.w, r.d, r.l, r.gf, r.ga, r.editions]]));
  }
  const gi = c.indexGoals(L('goals.json')); const hs = {};
  for (const [a, b] of pairs) {
    const A = teams.findIndex((t) => t.en === a), B = teams.findIndex((t) => t.en === b);
    const r = c.h2hScorers(gi, c.headToHead(ms, A, B).list, 1e9);
    const d = (xs) => Object.fromEntries(xs.map((x) => [x.name, x.goals]));
    hs[a + '|' + b] = [d(r.a), d(r.b), r.ownGoals];
  }
  const op = {};
  for (const name of %s) {
    const A = teams.findIndex((t) => t.en === name);
    op[name] = Object.fromEntries(c.opponentSummary(ms, A).map((r) => [teams[r.opp].en, r.n]));
  }
  const active = c.ranking(elo, teams, { minMatches: 30, activeSince: `${+meta.last.slice(0, 4) - 2}${meta.last.slice(4)}` });
  const cr = {};
  for (const cf of Object.keys(c.CONFS)) cr[cf] = c.ranking(elo, teams, { minMatches: 30, activeSince: `${+meta.last.slice(0, 4) - 2}${meta.last.slice(4)}`, conf: cf }).map((r) => teams[r.team].en);
  const kor = teams.findIndex((t) => t.en === 'South Korea');
  console.log(JSON.stringify({ elo: out, h2h: h, tours: tr, opps: op, h2hsc: hs, conf: cr, korConf: c.confRank(active, teams, kor) }));
});
""" % (json.dumps([list(k) for k in sample]), json.dumps(tour_teams), json.dumps(tour_teams))
    res = subprocess.run(["node", "-e", js], cwd=ROOT, capture_output=True, text=True)
    if res.returncode:
        check("Node 실행", False, res.stderr[:300])
    else:
        o = json.loads(res.stdout)
        diff = max(abs(o["elo"][t] - rating[t]) for t in rating)
        check("Elo: 파이썬 독립 구현 = core.js (전체 팀)", diff < 1e-6, f"최대 차이 {diff:.2e}")
        check(f"표본 맞대결 {len(sample)}쌍: core.js = 원본 재계산",
              all(tuple(o["h2h"][f"{a}|{b}"]) == v for (a, b), v in sample.items()))
        check("표본 대회별 성적: core.js = 원본 재계산 (4팀)", o["tours"] == tour_raw)
        check(f"맞대결 득점자 {len(sc_raw)}쌍: core.js = 원본 재계산(팀별 선수 골 수·자책골)", o["h2hsc"] == sc_raw)
        check("goals.json 행 수 = 원본 득점자 기록 수(이름 있는 행)", meta.get("goalRows") == sum(1 for r in goals_raw if r["scorer"] not in ("", "NA")), str(meta.get("goalRows")))
        check("표본 상대별 경기 수: core.js = 원본 재계산 (4팀, 모든 상대)", o["opps"] == opp_raw)
        # 연맹별 순위(활동 2년·30경기 이상)를 파이썬으로 따로 계산해 core.js 와 대조
        played = collections.Counter()
        for m in ms:
            played[m["h"]] += 1
            played[m["a"]] += 1
        since = f'{int(meta["last"][:4]) - 2}{meta["last"][4:]}'
        tinfo = {t["en"]: t for t in teams}
        conf_py = {}
        for cf in o["conf"]:
            el = [t for t in tinfo if tinfo[t].get("c") == cf and played[t] >= 30 and tinfo[t]["last"] >= since]
            conf_py[cf] = sorted(el, key=lambda t: -rating[t])
        check("연맹별 Elo 순위(활동 2년·30경기 이상): core.js = 파이썬 재계산 (6개 연맹)", o["conf"] == conf_py,
              ", ".join(f"{cf} {len(v)}팀" for cf, v in conf_py.items()))
        kc = o["korConf"]
        check("대한민국 연맹 안 등수: core.js = 파이썬", kc and kc["conf"] == "AFC" and conf_py["AFC"].index("South Korea") + 1 == kc["rank"] and kc["of"] == len(conf_py["AFC"]),
              f'AFC {kc and kc["rank"]}위 / {kc and kc["of"]}')
        top = sorted(rating.items(), key=lambda kv: -kv[1])[:5]
        print("  Elo 상위 5(전체 팀):", ", ".join(f"{t} {r:.0f}" for t, r in top))

    # 득점자
    goals = list(csv.DictReader(open(os.path.join(a.cache, "goalscorers.csv"), encoding="utf-8", newline="")))
    kor = collections.Counter(g["scorer"] for g in goals if g["team"] == "South Korea" and g["own_goal"] != "TRUE" and g["scorer"] not in ("", "NA"))
    ki = next(i for i, t in enumerate(teams) if t["en"] == "South Korea")
    top_out = scorers[str(ki)]["top"]
    check("대한민국 최다 득점자 원본 대조", [x[1] for x in top_out] == sorted(kor.values(), reverse=True)[:10]
          and kor[top_out[0][0]] == top_out[0][1], f"{top_out[0][0]} {top_out[0][1]}골")
    check("득점자 표 팀 10명 이하·득점 내림차순", all(len(v["top"]) <= 10 and all(v["top"][i][1] >= v["top"][i + 1][1] for i in range(len(v["top"]) - 1))
                                                         and v["cov"][0] <= v["cov"][1] for v in scorers.values()))
    kg = sum(m["hs"] if m["h"] == "South Korea" else m["as"] for m in ms if "South Korea" in (m["h"], m["a"]))
    check("대한민국 득점 기록 범위(기록 수/전체 득점) 원본 대조", scorers[str(ki)]["cov"] == [sum(1 for g in goals if g["team"] == "South Korea"), kg],
          str(scorers[str(ki)]["cov"]))

    if model:
        check("모델 검증 구간이 학습 구간 뒤(시간 순 분할)", model["train"]["to"] < model["test"]["from"])
        check("모델 Elo 가 기준 모델보다 나음(검증 로그 손실)", model["test"]["logLoss"] < model["baseline"]["test"]["logLoss"],
              f'{model["test"]["logLoss"]} < {model["baseline"]["test"]["logLoss"]}')

    # 대륙 연맹(원본에 없는 추정값): 대회 이름 오타 없음, 연맹별 팀 수가 실제 회원 수와 맞음(해체·통합된 옛 팀 포함), 표본 팀
    sys.path.insert(0, HERE)
    from build_data import CONF_TOURNAMENTS
    raw_tours = {r["tournament"] for r in raw}
    missing = [t for ts in CONF_TOURNAMENTS.values() for t in ts if t not in raw_tours]
    check("연맹 대회 이름이 원본에 있음", not missing, ", ".join(missing))
    by_c = collections.Counter(t.get("c", "") for t in teams)
    # 회원 수(2026): AFC 47·CAF 54·UEFA 55·CONMEBOL 10·CONCACAF 41·OFC 11. 옛 팀: AFC 2(Vietnam Republic, Yemen DPR)·UEFA 3(Czechoslovakia, German DR, Yugoslavia), CAF +Zanzibar(준회원)
    expect = {"AFC": 49, "CAF": 55, "UEFA": 58, "CONMEBOL": 10, "CONCACAF": 41, "OFC": 11}
    check("연맹별 팀 수 = 회원 수(+옛 팀)", all(by_c[c] == n for c, n in expect.items()), dict((c, by_c[c]) for c in expect))
    cmap = {t["en"]: t.get("c", "") for t in teams}
    sample = {"South Korea": "AFC", "Japan": "AFC", "Australia": "AFC", "Qatar": "AFC", "Israel": "UEFA", "Kazakhstan": "UEFA",
              "Turkey": "UEFA", "Mexico": "CONCACAF", "Suriname": "CONCACAF", "Guyana": "CONCACAF", "Brazil": "CONMEBOL",
              "New Zealand": "OFC", "Egypt": "CAF", "Morocco": "CAF", "Catalonia": ""}
    bad = {k: cmap.get(k) for k, v in sample.items() if cmap.get(k) != v}
    check("표본 팀 연맹(호주 AFC·이스라엘 UEFA 등)", not bad, str(bad) if bad else f"{len(sample)}팀")

    total = sum(os.path.getsize(os.path.join(DATA, f)) for f in os.listdir(DATA))
    check("웹 데이터 10MB 이하", total < 10 * 1024 * 1024, f"{total / 1024:.0f}KB")
    print(f"\n{'모두 통과' if not fails else '실패 ' + str(len(fails)) + '건: ' + ', '.join(fails)}")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
