"""명령행 인터페이스: diff · simplify · eval · check · taylor."""
from __future__ import annotations

import argparse
import json
import sys

from .diff import derivative, taylor
from .expr import SymError, evaluate, fmt_number, to_latex, to_str
from .numeric import check
from .parser import parse
from .simplify import simplify


def parse_assignments(text: str | None) -> dict[str, float]:
    """'x=2,y=-1.5' → {'x': 2.0, 'y': -1.5}"""
    env: dict[str, float] = {}
    if not text:
        return env
    for part in text.split(","):
        part = part.strip()
        if not part:
            continue
        if "=" not in part:
            raise SymError(f"--at 형식이 잘못되었습니다: '{part}' (예: --at x=2,y=1)")
        name, _, value = part.partition("=")
        name = name.strip()
        if not name.isidentifier():
            raise SymError(f"--at 의 변수 이름이 잘못되었습니다: '{name}'")
        try:
            env[name] = float(parse_value(value))
        except SymError:
            raise SymError(f"--at 의 값이 잘못되었습니다: '{value.strip()}'") from None
    return env


def parse_value(text: str) -> float:
    """--at 값으로 pi/2 같은 상수식도 허용한다."""
    return evaluate(simplify(parse(text)), {})


def _sup(n: int) -> str:
    return "" if n == 1 else f"^{n}"


def _build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="python3 -m symdiff",
        description="순수 Python 기호 미분기 — 수식을 파싱해 도함수를 구하고 간소화·평가·수치 검증합니다.",
        epilog="식이 '-' 로 시작하면 옵션으로 오인되지 않게 '--' 뒤에 쓰세요: python3 -m symdiff diff -- \"-x^2\"",
    )
    sub = p.add_subparsers(dest="cmd", required=True, metavar="명령")

    d = sub.add_parser("diff", help="도함수 구하기")
    d.add_argument("expr")
    d.add_argument("-x", "--var", default="x", help="미분 변수 (기본 x)")
    d.add_argument("-n", "--order", type=int, default=1, help="미분 차수 (기본 1)")
    d.add_argument("--at", help="값 계산 지점, 예: x=1,y=2")
    d.add_argument("--json", action="store_true")
    d.add_argument("--latex", action="store_true", help="LaTeX 형식으로 출력")

    s = sub.add_parser("simplify", help="식 간소화")
    s.add_argument("expr")
    s.add_argument("--json", action="store_true")
    s.add_argument("--latex", action="store_true")

    ev = sub.add_parser("eval", help="식 값 계산")
    ev.add_argument("expr")
    ev.add_argument("--at", default="", help="변수 값, 예: x=3,y=1")
    ev.add_argument("--json", action="store_true")

    c = sub.add_parser("check", help="기호 도함수를 중앙 차분과 비교")
    c.add_argument("expr")
    c.add_argument("-x", "--var", default="x")
    c.add_argument("--points", type=int, default=7, help="검사 점 개수 (기본 7)")
    c.add_argument("--at", help="다른 변수 고정값")
    c.add_argument("--tol", type=float, default=1e-5, help="허용 상대 오차 (기본 1e-5)")
    c.add_argument("--json", action="store_true")

    t = sub.add_parser("taylor", help="테일러 전개 (선택 기능)")
    t.add_argument("expr")
    t.add_argument("-x", "--var", default="x")
    t.add_argument("-n", "--order", type=int, default=4)
    t.add_argument("-a", "--point", default="0", help="전개 중심 (기본 0, pi/2 같은 식 가능)")
    t.add_argument("--at", help="다른 변수 고정값")
    t.add_argument("--json", action="store_true")
    return p


def _show(e, latex: bool) -> str:
    return to_latex(e) if latex else to_str(e)


def run(args: argparse.Namespace, out) -> int:
    expr = parse(args.expr)

    if args.cmd == "diff":
        de = derivative(expr, args.var, args.order)
        env = parse_assignments(args.at) if args.at else None
        value = evaluate(de, env) if env is not None else None
        if args.json:
            data = {"input": to_str(expr), "variable": args.var, "order": args.order,
                    "derivative": to_str(de)}
            if args.latex:
                data["latex"] = to_latex(de)
            if env is not None:
                data["at"] = env
                data["value"] = value
            print(json.dumps(data, ensure_ascii=False), file=out)
        else:
            if args.latex:
                print(rf"\frac{{d{_sup(args.order)}}}{{d{args.var}{_sup(args.order)}}}\left[{to_latex(expr)}\right]",
                      file=out)
                print(f"= {to_latex(de)}", file=out)
            else:
                print(f"d{_sup(args.order)}/d{args.var}{_sup(args.order)} [{to_str(expr)}]", file=out)
                print(f"= {to_str(de)}", file=out)
            if env is not None:
                where = ",".join(f"{k}={fmt_number(v)}" for k, v in env.items())
                print(f"{where} 에서 값: {fmt_number(value)}", file=out)
        return 0

    if args.cmd == "simplify":
        s = simplify(expr)
        if args.json:
            print(json.dumps({"input": to_str(expr), "simplified": to_str(s)}, ensure_ascii=False), file=out)
        else:
            if args.latex:
                print(to_latex(expr), file=out)
                print(f"= {to_latex(s)}", file=out)
            else:
                print(to_str(s), file=out)
        return 0

    if args.cmd == "eval":
        env = parse_assignments(args.at)
        value = evaluate(expr, env)
        if args.json:
            print(json.dumps({"input": to_str(expr), "at": env, "value": value}, ensure_ascii=False), file=out)
        else:
            print(fmt_number(value), file=out)
        return 0

    if args.cmd == "check":
        de = derivative(expr, args.var, 1)
        fixed = parse_assignments(args.at) if args.at else None
        res = check(expr, de, args.var, points=max(1, args.points), fixed=fixed, tol=args.tol)
        verdict = "통과" if res.passed else "실패"
        if args.json:
            print(json.dumps({
                "input": to_str(expr), "derivative": to_str(de), "passed": res.passed,
                "skipped": res.skipped, "tol": res.tol,
                "rows": [{"point": r.point, "symbolic": r.symbolic, "numeric": r.numeric, "error": r.error}
                         for r in res.rows]}, ensure_ascii=False), file=out)
        else:
            print(f"도함수: {to_str(de)}", file=out)
            # 한글은 터미널에서 2칸을 차지하므로 글자 수만큼 폭을 줄여 정렬한다
            print(f"{args.var:>9}  {'기호값':>14}  {'수치값':>14}  {'상대오차':>8}", file=out)
            for r in res.rows:
                print(f"{r.point[args.var]:>9.4f}  {r.symbolic:>17.9g}  {r.numeric:>17.9g}  {r.error:>12.1e}",
                      file=out)
            ok = sum(1 for r in res.rows if r.error <= res.tol)
            note = f", 정의역 밖 {res.skipped}개 건너뜀" if res.skipped else ""
            if not res.rows:
                note += " — 검사할 수 있는 점이 없습니다"
            print(f"{verdict} ({ok}/{len(res.rows)} 점, 허용 오차 {res.tol:g}{note})", file=out)
        return 0 if res.passed else 1

    if args.cmd == "taylor":
        a = parse_value(args.point)
        fixed = parse_assignments(args.at) if args.at else None
        coeffs, poly = taylor(expr, args.var, args.order, a, fixed)
        if args.json:
            print(json.dumps({"input": to_str(expr), "point": a, "order": args.order,
                              "coefficients": coeffs, "polynomial": to_str(poly)}, ensure_ascii=False), file=out)
        else:
            print(f"{to_str(expr)} ≈ {to_str(poly)}  ({args.var}={fmt_number(a)} 주변 {args.order}차)", file=out)
        return 0
    return 2  # pragma: no cover


def main(argv: list[str] | None = None, out=None, err=None) -> int:
    out = out or sys.stdout
    err = err or sys.stderr
    args = _build_parser().parse_args(argv)
    try:
        return run(args, out)
    except SymError as ex:
        print(f"오류: {ex.message}" + (f" (위치 {ex.pos})" if ex.pos is not None else ""), file=err)
        if ex.pos is not None:
            print(f"  {args.expr}", file=err)
            print("  " + " " * ex.pos + "^", file=err)
        return 2
    except RecursionError:
        print("오류: 식이 너무 깊게 중첩되어 있습니다", file=err)
        return 2
