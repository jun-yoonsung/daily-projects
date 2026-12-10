"""명령줄: prob / live / simulate / players / predict / report / table."""
import argparse
import json
import sys

from .engine import Format, ProbError, summary, match_win, game, set_win, check_p
from .state import ScoreError, from_score, live
from .sim import simulate
from .players import PlayerError, load_players, combine
from .report import match_trace, write_report, top_points

DEFAULT_PLAYERS = "samples/players.csv"


class UsageError(Exception):
    pass


class Parser(argparse.ArgumentParser):
    def error(self, message):
        raise UsageError(message)


def add_fmt(p):
    p.add_argument("--best-of", type=int, default=3, help="세트 수: 1, 3, 5 (기본 3)")
    p.add_argument("--final-set", default="tb", help="마지막 세트 규칙: tb(7점 TB) / super(10점 TB) / adv (기본 tb)")
    p.add_argument("--first", default="A", help="첫 서버 A 또는 B (기본 A)")


def add_p(p, need_pa=True):
    if need_pa:
        p.add_argument("--pa", type=float, required=True, help="A 가 자기 서브에서 포인트를 딸 확률")
    p.add_argument("--pb", type=float, required=True, help="B 가 자기 서브에서 포인트를 딸 확률")


def build():
    ap = Parser(prog="python3 -m tennisprob", description="테니스 승리 확률 계산기 (iid 포인트 모델)")
    sub = ap.add_subparsers(dest="cmd")

    p = sub.add_parser("prob", help="게임·타이브레이크·세트·매치 승리 확률")
    add_p(p); add_fmt(p)
    p.add_argument("--json", action="store_true")

    p = sub.add_parser("live", help="현재 스코어에서 승리 확률과 포인트 중요도")
    add_p(p); add_fmt(p)
    p.add_argument("--sets", default="0-0"); p.add_argument("--games", default="0-0")
    p.add_argument("--points", default="0-0"); p.add_argument("--server", default="A")
    p.add_argument("--json", action="store_true")

    p = sub.add_parser("simulate", help="몬테카를로 시뮬레이션과 정확값 비교")
    add_p(p); add_fmt(p)
    p.add_argument("-n", type=int, default=10000); p.add_argument("--seed", type=int, default=0)
    p.add_argument("--json", action="store_true")

    p = sub.add_parser("players", help="선수 CSV 목록")
    p.add_argument("csv", nargs="?", default=DEFAULT_PLAYERS)

    p = sub.add_parser("predict", help="두 선수 맞대결 예측")
    p.add_argument("a"); p.add_argument("b")
    p.add_argument("--csv", default=DEFAULT_PLAYERS); add_fmt(p)

    p = sub.add_parser("report", help="1경기 시뮬레이션 승리 확률 흐름 HTML")
    add_p(p); add_fmt(p)
    p.add_argument("--seed", type=int, default=0); p.add_argument("-o", "--out", default="out/report.html")

    p = sub.add_parser("table", help="pA 변화에 따른 확률 표")
    add_p(p, need_pa=False); add_fmt(p)
    p.add_argument("--from", dest="lo", type=float, default=0.55)
    p.add_argument("--to", dest="hi", type=float, default=0.75)
    p.add_argument("--step", type=float, default=0.05)
    return ap


def fmt_of(args):
    first = str(args.first).strip().upper()
    if first not in ("A", "B"):
        raise ScoreError(f"첫 서버는 A 또는 B 여야 합니다 (입력: {args.first})")
    return Format(args.best_of, args.final_set), 0 if first == "A" else 1


def dwidth(s):
    import unicodedata
    return sum(2 if unicodedata.east_asian_width(c) in "WF" else 1 for c in s)


def ljust(s, w):
    return s + " " * max(0, w - dwidth(s))


def pct(x):
    return f"{x:.4f}"


def cmd_prob(args, out):
    fmt, first = fmt_of(args)
    s = summary(args.pa, args.pb, fmt, first)
    if args.json:
        out(json.dumps(s, ensure_ascii=False, indent=2)); return
    fs = "AB"[first]
    out(f"형식: {fmt.describe()}, 첫 서버 {fs}")
    out(f"pA={s['pa']:.3f}  pB={s['pb']:.3f}")
    out("")
    rows = [("항목", "A", "B"),
            ("서브 게임 보유율", pct(s["hold_a"]), pct(s["hold_b"])),
            (f"7점 타이브레이크({fs} 먼저 서브)", pct(s["tiebreak"]), pct(1 - s["tiebreak"])),
            (f"세트({fs} 먼저 서브)", pct(s["set"]), pct(1 - s["set"])),
            ("매치 승리 확률", pct(s["match"]), pct(1 - s["match"]))]
    for name, a, b in rows:
        out(f"{ljust(name, 30)}{a:>8}{b:>9}")


def cmd_live(args, out):
    fmt, _ = fmt_of(args)
    st = from_score(fmt, args.sets, args.games, args.points, args.server)
    r = live(args.pa, args.pb, st)
    if args.json:
        out(json.dumps(r, ensure_ascii=False, indent=2)); return
    out(f"형식: {fmt.describe()}  pA={check_p('pA', args.pa):.3f}  pB={check_p('pB', args.pb):.3f}")
    if r["finished"]:
        out(f"경기가 이미 끝났습니다: {r['score']}")
        out(f"A 매치 승리 확률    {r['win_prob']:.4f}")
        return
    sit = f", {r['situation']}" if r["situation"] else ""
    out(f"스코어(A-B): {r['score']} ({r['server']} 서브{sit})")
    out(f"이번 포인트를 A 가 딸 확률 {r['p_point_a']:.3f}")
    out(f"A 매치 승리 확률    {r['win_prob']:.4f}")
    out(f" ├ A 가 이 포인트를 따면 {r['if_a']:.4f}")
    out(f" └ B 가 이 포인트를 따면 {r['if_b']:.4f}")
    out(f"포인트 중요도       {r['importance']:.4f}")


def cmd_simulate(args, out):
    fmt, first = fmt_of(args)
    r = simulate(args.pa, args.pb, fmt, args.n, args.seed, first)
    if args.json:
        out(json.dumps(r, ensure_ascii=False, indent=2)); return
    out(f"형식: {fmt.describe()}  pA={args.pa:.3f}  pB={args.pb:.3f}")
    out(f"시뮬레이션 {r['n']:,}경기 (시드 {r['seed']})")
    out(f"A 승률(시뮬레이션) {r['win_rate']:.4f}  95% CI [{r['ci95'][0]:.4f}, {r['ci95'][1]:.4f}]")
    mark = "CI 안 ✔" if r["in_ci"] else "CI 밖 (z={:.2f})".format(r["z"])
    out(f"A 승률(정확 계산)  {r['exact']:.4f}  → {mark}")
    out(f"평균: 세트 {r['avg_sets']:.2f} · 게임 {r['avg_games']:.1f} · 포인트 {r['avg_points']:.1f}")
    out("세트 스코어(A-B) " + "  ".join(f"{k} {v * 100:.1f}%" for k, v in r["set_scores"].items()))


def cmd_players(args, out):
    pl = load_players(args.csv)
    out(f"{ljust('이름', 14)}{ljust('서브 획득', 11)}{ljust('리턴 획득', 11)}메모")
    for p in pl.values():
        out(f"{ljust(p['name'], 14)}{ljust(format(p['serve_won'], '.2f'), 11)}{ljust(format(p['return_won'], '.2f'), 11)}{p['note']}")
    out(f"({len(pl)}명, 가상 데이터)")


def cmd_predict(args, out):
    fmt, first = fmt_of(args)
    pl = load_players(args.csv)
    pa, pb, f_av, g_av = combine(pl, args.a, args.b)
    m = match_win(pa, pb, fmt, first)
    out(f"형식: {fmt.describe()}")
    out(f"평균 서브 획득 {f_av:.4f} · 평균 리턴 획득 {g_av:.4f} ({len(pl)}명)")
    out(f"추정 pA({args.a} 서브)  {pa:.4f}")
    out(f"추정 pB({args.b} 서브)  {pb:.4f}")
    out(f"서브 게임 보유율  {args.a} {game(pa):.4f} · {args.b} {game(pb):.4f}")
    out(f"세트 승리 확률({args.a})  {set_win(pa, pb):.4f}")
    out(f"{args.a} 매치 승리 확률  {m:.4f}   ({args.b} {1 - m:.4f})")


def cmd_report(args, out):
    fmt, first = fmt_of(args)
    tr = match_trace(args.pa, args.pb, fmt, args.seed, first)
    write_report(args.out, tr)
    out(f"경기 결과: {tr['winner']} 승, {tr['scoreline']} ({tr['n_points']}포인트)")
    out("가장 중요한 포인트:")
    for p in top_points(tr, 3):
        out(f"  #{p['index']:<4} {p['score']:<22} 중요도 {p['importance']:.3f}")
    out(f"리포트 저장: {args.out}")


def cmd_table(args, out):
    fmt, first = fmt_of(args)
    pb = check_p("pB", args.pb)
    if args.step <= 0 or args.lo > args.hi:
        raise ProbError("--from ≤ --to, --step > 0 이어야 합니다")
    out(f"형식: {fmt.describe()}  pB={pb:.3f}")
    out(f"{'pA':>6}{'보유율A':>10}{'세트':>10}{'매치':>10}")
    k = 0
    while True:
        pa = round(args.lo + k * args.step, 10)
        if pa > args.hi + 1e-9:
            break
        pa = check_p("pA", pa)
        out(f"{pa:>6.3f}{game(pa):>10.4f}{set_win(pa, pb, first):>10.4f}{match_win(pa, pb, fmt, first):>10.4f}")
        k += 1


COMMANDS = {"prob": cmd_prob, "live": cmd_live, "simulate": cmd_simulate, "players": cmd_players,
            "predict": cmd_predict, "report": cmd_report, "table": cmd_table}


def main(argv=None, out=print, err=None):
    err = err or (lambda m: print(m, file=sys.stderr))
    try:
        args = build().parse_args(argv)
        if not args.cmd:
            build().print_help()
            return 2
        COMMANDS[args.cmd](args, out)
        return 0
    except UsageError as e:
        err(f"오류: 명령 인자가 올바르지 않습니다 — {e}")
    except (ProbError, ScoreError, PlayerError, ValueError) as e:
        err(f"오류: {e}")
    return 2
