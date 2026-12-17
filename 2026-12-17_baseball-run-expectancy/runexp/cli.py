"""runexp 명령줄 인터페이스"""
import argparse
import json
import math
import os
import sys
import unicodedata

from . import analysis, data, lineup, markov, report, sim
from .model import BASE_ORDER, EVENT_NAMES, EVENTS, StateError, bases_str, index, parse_state, state_key, state_label


class UserError(Exception):
    """사용자 입력 오류 → 종료 코드 2"""


def _w(s):
    return sum(2 if unicodedata.east_asian_width(c) in ("W", "F") else 1 for c in str(s))


def _pad(s, width, right=True):
    s = str(s)
    gap = " " * max(0, width - _w(s))
    return gap + s if right else s + gap


def _table(headers, rows, left=()):
    widths = [max(_w(h), *(_w(r[i]) for r in rows)) if rows else _w(h) for i, h in enumerate(headers)]
    out = ["  ".join(_pad(h, widths[i], i not in left) for i, h in enumerate(headers))]
    for r in rows:
        out.append("  ".join(_pad(c, widths[i], i not in left) for i, c in enumerate(r)))
    return "\n".join(out)


def _load(path, strict=False):
    if not os.path.isfile(path):
        raise UserError(f"파일을 찾을 수 없습니다: {path}")
    return data.load(path, strict=strict)


def _probs_from(args):
    if getattr(args, "probs", None) and getattr(args, "source", None):
        raise UserError("--probs 와 --from 은 함께 쓸 수 없습니다")
    if getattr(args, "probs", None):
        return markov.parse_probs(args.probs), "직접 지정", None
    if getattr(args, "source", None):
        halves = _load(args.source)
        p, npa = analysis.event_probs(halves)
        return markov.check_probs(p), f"{args.source} 리그 빈도 (타석 {npa:,}개)", halves
    return markov.check_probs(data.BASE_PROBS), "기본 가상 리그 확률", None


def _prob_line(p):
    return " ".join(f"{e} {p[e]:.3f}" for e in EVENTS)


# ------------------------------------------------------------------ commands

def cmd_generate(args):
    if args.games < 1 or args.games > 100000:
        raise UserError("--games 는 1~100000 이어야 합니다")
    rows = data.generate(args.games, args.seed)
    text = data.to_csv(rows)
    if args.output == "-":
        sys.stdout.write(text)
        return 0
    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    with open(args.output, "w", encoding="utf-8", newline="") as f:
        f.write(text)
    halves, errors, _ = data.parse_text(text)
    s = analysis.summary(halves)
    print(f"가상 리그 데이터를 만들었습니다: {args.output}")
    print(f"  팀 {s['teams']}개 · 타자 {s['batters']}명 · 경기 {s['games']:,}개 (시드 {args.seed})")
    print(f"  반이닝 {s['half_innings']:,}개 · 타석 {s['pa']:,}개 · 득점 {s['runs']:,}점")
    print("  (모든 이름과 기록은 가상입니다)")
    return 0


def cmd_validate(args):
    if not os.path.isfile(args.file):
        raise UserError(f"파일을 찾을 수 없습니다: {args.file}")
    with open(args.file, encoding="utf-8-sig", newline="") as f:
        text = f.read()
    halves, errors, nrows = data.parse_text(text, strict=args.strict)
    mode = " (--strict: 진루 규칙까지 검사)" if args.strict else ""
    if errors:
        print(f"오류 {len(errors)}개{mode}:")
        for line, msg in errors[:args.max_errors]:
            print(f"  {line}행: {msg}" if line else f"  {msg}")
        if len(errors) > args.max_errors:
            print(f"  … 외 {len(errors) - args.max_errors}개")
        return 1
    print(f"검사 완료{mode}: {nrows:,}행 · 반이닝 {len(halves):,}개 — 오류 없음")
    return 0


def cmd_matrix(args):
    halves = _load(args.file)
    re, n = analysis.re24_matrix(halves)
    if args.json:
        out = {state_key(m, o): {"re": re[index(m, o)], "n": n[index(m, o)]} for o in range(3) for m in BASE_ORDER}
        print(json.dumps(out, ensure_ascii=False, indent=2))
        return 0
    print("RE24 행렬 (반이닝 종료까지 평균 득점, 괄호는 표본 수)")
    rows = []
    for m in BASE_ORDER:
        row = [bases_str(m)]
        for o in range(3):
            i = index(m, o)
            row.append(f"{re[i]:.3f} ({n[i]:>5})" if re[i] is not None else f"    - ({n[i]:>5})")
        rows.append(row)
    print(_table(["주자", "0아웃", "1아웃", "2아웃"], rows, left=(0,)))
    return 0


def cmd_players(args):
    halves = _load(args.file)
    re, _ = analysis.re24_matrix(halves)
    pl = list(analysis.player_re24(halves, re).values())
    total = sum(p["re24"] for p in pl)
    shown = [p for p in pl if p["pa"] >= args.min_pa]
    if args.team:
        shown = [p for p in shown if p["team"] == args.team]
        if not shown:
            raise UserError(f"팀 '{args.team}' 의 타자가 없습니다")
    shown.sort(key=lambda p: (-p["re24"], p["batter"]))
    shown = shown[:args.top]
    if args.json:
        print(json.dumps({"total": total, "runs": analysis.summary(halves)["runs"],
                          "half_innings": len(halves), "re_start": re[index(0, 0)], "players": [
            {"rank": i + 1, "batter": p["batter"], "team": p["team"], "pa": p["pa"],
             "re24": p["re24"], "re24_per_pa": p["re24"] / p["pa"]} for i, p in enumerate(shown)]},
            ensure_ascii=False, indent=2))
        return 0
    print("타자 RE24 순위 (RE24 = Σ[RE(후) − RE(전) + 득점])")
    rows = [[i + 1, p["batter"], p["team"], p["pa"], f"{p['re24']:+.2f}", f"{p['re24'] / p['pa']:+.4f}"]
            for i, p in enumerate(shown)]
    print(_table(["순위", "타자", "팀", "타석", "RE24", "RE24/PA"], rows, left=(1, 2)))
    s = analysis.summary(halves)
    expect = s["runs"] - s["half_innings"] * re[index(0, 0)]
    print(f"리그 전체 합계: {total:+.3f} = 총 득점 {s['runs']:,} − 반이닝 {s['half_innings']:,} × RE(___,0) "
          f"{re[index(0, 0)]:.4f} ({'✓' if abs(total - expect) < 1e-6 else '✗'})")
    return 0


def cmd_markov(args):
    p, label, halves = _probs_from(args)
    exact = markov.expected_runs(p)
    zero = markov.prob_scoreless(p)
    mask, outs = parse_state(args.state)
    dist = markov.run_distribution(p, mask, outs)
    re = n = None
    if halves is not None:
        re, n = analysis.re24_matrix(halves)
    if args.json:
        out = {"source": label, "probs": p, "states": {}, "distribution_state": state_key(mask, outs),
               "distribution": dist}
        for o in range(3):
            for m in BASE_ORDER:
                i = index(m, o)
                d = {"exact": exact[i], "p_score": 1 - zero[i]}
                if re is not None:
                    d["data_re"] = re[i]
                    d["n"] = n[i]
                out["states"][state_key(m, o)] = d
        print(json.dumps(out, ensure_ascii=False, indent=2))
        return 0
    print(f"이벤트 확률 ({label}):")
    print("  " + _prob_line(p))
    headers = ["상태", "정확 E[득점]", "P(득점≥1)"] + (["데이터 RE24", "차이", "표본"] if re is not None else [])
    rows = []
    for o in range(3):
        for m in BASE_ORDER:
            i = index(m, o)
            row = [state_key(m, o), f"{exact[i]:.4f}", f"{1 - zero[i]:.4f}"]
            if re is not None:
                row += (["-", "-"] if re[i] is None else [f"{re[i]:.4f}", f"{re[i] - exact[i]:+.4f}"]) + [n[i]]
            rows.append(row)
    print(_table(headers, rows, left=(0,)))
    print(f"{state_label(mask, outs)} 이닝 득점 분포: " + _dist_text(dist))
    return 0


def _dist_text(dist, upto=4):
    parts = [f"{k}점 {dist[k] * 100:.1f}%" for k in range(min(upto, len(dist)))]
    if len(dist) > upto:
        parts.append(f"{upto}점+ {sum(dist[upto:]) * 100:.1f}%")
    return " · ".join(parts)


def cmd_simulate(args):
    if args.n < 2 or args.n > 10_000_000:
        raise UserError("-n 은 2~10000000 이어야 합니다")
    p, label, _ = _probs_from(args)
    mask, outs = parse_state(args.state)
    res = sim.simulate(p, mask, outs, args.n, args.seed)
    exact = markov.expected_runs(p)[index(mask, outs)]
    p_exact = 1 - markov.prob_scoreless(p)[index(mask, outs)]
    lo, hi = res["ci"]
    inside = lo <= exact <= hi
    if args.json:
        print(json.dumps({"state": state_key(mask, outs), "source": label, "n": args.n, "seed": args.seed,
                          "mean": res["mean"], "se": res["se"], "ci95": [lo, hi], "exact": exact,
                          "exact_in_ci": inside, "p_score": res["p_score"], "p_score_exact": p_exact,
                          "distribution": res["dist"]}, ensure_ascii=False, indent=2))
        return 0
    print(f"시작 상태: {state_label(mask, outs)} · 이닝 {args.n:,}개 (시드 {args.seed}) · 확률: {label}")
    print(f"평균 득점   시뮬레이션 {res['mean']:.4f}  95% CI [{lo:.4f}, {hi:.4f}]")
    print(f"            정확값     {exact:.4f}  → {'CI 안 ✓' if inside else 'CI 밖 ✗'}")
    z = abs(res["p_score"] - p_exact) / res["p_score_se"] if res["p_score_se"] > 0 else 0.0
    print(f"P(득점≥1)   시뮬레이션 {res['p_score']:.4f}  정확값 {p_exact:.4f}  (|z| = {z:.2f})")
    print(f"득점 분포   {_dist_text(res['dist'])}")
    return 0


def _parse_order(text):
    try:
        order = [int(x) for x in text.split(",")]
    except ValueError:
        raise UserError(f"--order '{text}' 는 1~9 숫자를 쉼표로 나열해야 합니다") from None
    if sorted(order) != list(range(1, 10)):
        raise UserError("--order 는 1~9 를 한 번씩 모두 포함해야 합니다 (예: 3,4,1,2,5,6,7,8,9)")
    return [x - 1 for x in order]


def cmd_lineup(args):
    if not args.source:
        raise UserError("lineup 에는 --from 데이터 파일이 필요합니다")
    halves = _load(args.source)
    teams = sorted({r["team"] for h in halves for r in h})
    if args.team not in teams:
        raise UserError(f"팀 '{args.team}' 이 데이터에 없습니다 (가능: {', '.join(teams)})")
    base = analysis.team_order(halves, args.team)
    if len(base) < 9:
        raise UserError(f"팀 '{args.team}' 의 서로 다른 타자가 9명 미만입니다")
    order = _parse_order(args.order) if args.order else list(range(9))
    names = [base[i] for i in order]
    probs, npa = [], []
    for nm in names:
        pr, k = analysis.event_probs(halves, nm)
        probs.append(markov.check_probs(pr, label=f"타자 '{nm}'"))
        npa.append(k)
    total, per = lineup.game_expected_runs(probs)
    base_total = total if not args.order else lineup.game_expected_runs(
        [markov.check_probs(analysis.event_probs(halves, nm)[0]) for nm in base])[0]
    out = {"team": args.team, "order": names, "expected_runs": total, "per_inning": per}
    if args.order:
        out["default_expected_runs"] = base_total
    if args.sim:
        samples = sim.simulate_game(probs, args.sim, args.seed)
        mean, se = sim.stats(samples)
        out["sim"] = {"n": args.sim, "seed": args.seed, "mean": mean, "se": se,
                      "z": (mean - total) / se if se > 0 else 0.0}
    if args.json:
        print(json.dumps(out, ensure_ascii=False, indent=2))
        return 0
    print(f"{args.team} 타순 9이닝 기대 득점 (정확): {total:.4f}")
    rows = []
    for k, nm in enumerate(names):
        pr = probs[k]
        obp = 1 - sum(pr[e] for e in ("K", "GO", "FO"))
        rows.append([k + 1, nm, npa[k], f"{obp:.3f}", f"{pr['HR']:.3f}", f"{pr['K']:.3f}"])
    print(_table(["타순", "타자", "타석", "출루율*", "HR%", "K%"], rows, left=(1,)))
    print("  * 이 모델의 출루율 = 1 − (K + GO + FO)")
    print("  이닝별 기대 득점: " + " ".join(f"{v:.3f}" for v in per))
    if args.order:
        print(f"기본 타순 대비: {total - base_total:+.4f} (기본 {base_total:.4f})")
    if args.sim:
        s = out["sim"]
        ok = abs(s["z"]) <= 4
        print(f"시뮬레이션 {args.sim:,}경기 평균: {s['mean']:.4f} ± {1.96 * s['se']:.4f} (|z| = {abs(s['z']):.2f}) "
              f"{'✓' if ok else '✗'}")
    return 0


def cmd_report(args):
    halves = _load(args.file)
    re, n = analysis.re24_matrix(halves)
    p, _ = analysis.event_probs(halves)
    p = markov.check_probs(p)
    exact = markov.expected_runs(p)
    zero = markov.prob_scoreless(p)
    dist = markov.run_distribution(p, 0, 0)
    pl = [x for x in analysis.player_re24(halves, re).values()]
    html = report.build(analysis.summary(halves), re, n, exact, zero, p, pl, dist,
                        title=f"RE24 리포트 — {os.path.basename(args.file)}")
    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    with open(args.output, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"리포트를 저장했습니다: {args.output} (외부 요청 없음)")
    return 0


# ------------------------------------------------------------------ parser

class _Parser(argparse.ArgumentParser):
    def error(self, message):
        self.print_usage(sys.stderr)
        print(f"오류: 명령줄 인자가 올바르지 않습니다 — {message}", file=sys.stderr)
        sys.exit(2)


def build_parser():
    ap = _Parser(prog="runexp", description="야구 득점 기대값(RE24) · 마르코프 체인 분석기 (가상 데이터)")
    sub = ap.add_subparsers(dest="cmd", parser_class=_Parser)

    g = sub.add_parser("generate", help="가상 리그 플레이 기록 CSV 생성")
    g.add_argument("--games", type=int, default=300)
    g.add_argument("--seed", type=int, default=7)
    g.add_argument("-o", "--output", default="data/league.csv")
    g.set_defaults(func=cmd_generate)

    v = sub.add_parser("validate", help="CSV 검증")
    v.add_argument("file")
    v.add_argument("--strict", action="store_true", help="진루 규칙 일치까지 검사")
    v.add_argument("--max-errors", type=int, default=50)
    v.set_defaults(func=cmd_validate)

    m = sub.add_parser("matrix", help="데이터 RE24 행렬")
    m.add_argument("file")
    m.add_argument("--json", action="store_true")
    m.set_defaults(func=cmd_matrix)

    p = sub.add_parser("players", help="타자 RE24 순위")
    p.add_argument("file")
    p.add_argument("--top", type=int, default=10)
    p.add_argument("--min-pa", type=int, default=0)
    p.add_argument("--team")
    p.add_argument("--json", action="store_true")
    p.set_defaults(func=cmd_players)

    def prob_args(sp):
        sp.add_argument("--probs", help='예: "1B=.15,2B=.045,3B=.005,HR=.025,BB=.09,K=.2,GO=.245,FO=.24"')
        sp.add_argument("--from", dest="source", help="데이터 CSV (리그 이벤트 빈도 사용)")

    k = sub.add_parser("markov", help="마르코프 체인 정확 기대 득점")
    prob_args(k)
    k.add_argument("--state", default="___,0", help="득점 분포를 볼 상태 (기본 \"___,0\")")
    k.add_argument("--json", action="store_true")
    k.set_defaults(func=cmd_markov)

    s = sub.add_parser("simulate", help="몬테카를로 이닝 시뮬레이션")
    prob_args(s)
    s.add_argument("--state", default="___,0")
    s.add_argument("-n", type=int, default=20000)
    s.add_argument("--seed", type=int, default=1)
    s.add_argument("--json", action="store_true")
    s.set_defaults(func=cmd_simulate)

    lu = sub.add_parser("lineup", help="(선택) 타순 9이닝 기대 득점")
    lu.add_argument("--from", dest="source")
    lu.add_argument("--team", required=True)
    lu.add_argument("--order", help="기본 타순 번호를 새 순서로 (예: 3,4,1,2,5,6,7,8,9)")
    lu.add_argument("--sim", type=int, default=0, help="시뮬레이션 경기 수")
    lu.add_argument("--seed", type=int, default=1)
    lu.add_argument("--json", action="store_true")
    lu.set_defaults(func=cmd_lineup)

    r = sub.add_parser("report", help="(선택) 단일 HTML 리포트")
    r.add_argument("file")
    r.add_argument("-o", "--output", default="out/report.html")
    r.set_defaults(func=cmd_report)
    return ap


def main(argv=None):
    ap = build_parser()
    args = ap.parse_args(argv)
    if not getattr(args, "func", None):
        ap.print_help()
        return 2
    try:
        return args.func(args)
    except (UserError, markov.ProbError, StateError) as ex:
        print(f"오류: {ex}", file=sys.stderr)
        return 2
    except data.DataError as ex:
        print(f"데이터 오류 {len(ex.errors)}개 (자세한 내용은 validate 명령):", file=sys.stderr)
        for line, msg in ex.errors[:10]:
            print(f"  {line}행: {msg}" if line else f"  {msg}", file=sys.stderr)
        return 1
    except BrokenPipeError:
        return 0


if __name__ == "__main__":
    sys.exit(main())
