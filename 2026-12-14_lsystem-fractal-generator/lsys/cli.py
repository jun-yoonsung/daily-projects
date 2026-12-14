"""명령줄 인터페이스: list / render / expand / info / gallery"""
from __future__ import annotations

import argparse
import json
import os
import sys

from . import presets
from .ascii_art import rasterize
from .gallery import GRADIENT, build_gallery
from .grammar import DEFAULT_MAX_LEN, LSystem, LSystemError
from .svg import to_svg
from .turtle import interpret


class UsageError(Exception):
    pass


def _add_def_args(p):
    p.add_argument("preset", nargs="?", help="프리셋 이름 (list 로 확인)")
    p.add_argument("--axiom", help="사용자 정의 공리")
    p.add_argument("--rule", action="append", default=[], help="규칙 (여러 번 지정 가능), 예: \"F=F+F-F\"")
    p.add_argument("--angle", type=float, help="회전 각도(도)")
    p.add_argument("--heading", type=float, help="시작 방향(도, 0=오른쪽, 90=위)")
    p.add_argument("--step", type=float, help="전진 거리")
    p.add_argument("--file", help="JSON 정의 파일")
    p.add_argument("-n", "--iterations", type=int, help="반복 수 (기본: 프리셋 권장값)")
    p.add_argument("--seed", type=int, default=1, help="확률 규칙 시드 (기본 1)")
    p.add_argument("--max-len", type=int, default=DEFAULT_MAX_LEN, help="확장 문자열 최대 길이")


def load_def(args) -> LSystem:
    if args.file:
        try:
            with open(args.file, encoding="utf-8") as fh:
                data = json.load(fh)
        except FileNotFoundError:
            raise LSystemError(f"정의 파일을 찾을 수 없습니다: {args.file}") from None
        except json.JSONDecodeError as e:
            raise LSystemError(f"정의 파일 JSON 오류: {e.msg} (줄 {e.lineno}, 열 {e.colno})") from None
        if not isinstance(data, dict):
            raise LSystemError("정의 파일 최상위는 객체여야 합니다")
        for key in ("axiom", "rules"):
            if key not in data:
                raise LSystemError(f"정의 파일에 '{key}' 키가 없습니다")
        if not isinstance(data["rules"], list) or not all(isinstance(r, str) for r in data["rules"]):
            raise LSystemError("정의 파일의 'rules' 는 문자열 목록이어야 합니다")
        try:
            ls = LSystem.from_strings(str(data["axiom"]), data["rules"],
                                      angle=float(data.get("angle", 90)),
                                      heading=float(data.get("heading", 0)),
                                      step=float(data.get("step", 1)),
                                      name=str(data.get("name", os.path.splitext(os.path.basename(args.file))[0])),
                                      iterations=int(data.get("iterations", 3)),
                                      description=str(data.get("description", "")))
        except (TypeError, ValueError) as e:
            raise LSystemError(f"정의 파일 값 오류: {e}") from None
    elif args.axiom is not None:
        if args.preset:
            raise UsageError("프리셋 이름과 --axiom 을 함께 쓸 수 없습니다")
        ls = LSystem.from_strings(args.axiom, args.rule, angle=90.0)
    elif args.preset:
        try:
            ls = presets.get(args.preset)
        except KeyError:
            raise UsageError(f"알 수 없는 프리셋: {args.preset} (python3 -m lsys list 로 목록 확인)") from None
    else:
        raise UsageError("프리셋 이름, --axiom 또는 --file 중 하나가 필요합니다")
    if args.angle is not None:
        ls.angle = args.angle
    if args.heading is not None:
        ls.heading = args.heading
    if args.step is not None:
        ls.step = args.step
    if args.iterations is not None:
        ls.iterations = args.iterations
    return ls


def _size(nbytes: int) -> str:
    return f"{nbytes} B" if nbytes < 1024 else f"{nbytes / 1024:.1f} KB"


def cmd_list(args, out):
    out.write(f"{'이름':<21}{'반복':<6}설명\n")
    for ls in presets.all_presets():
        out.write(f"{ls.name:<22}{ls.iterations:<6}{ls.description} — 공리 {ls.axiom}, "
                  f"{', '.join(ls.rule_text)}, {ls.angle:g}°\n")
    return 0


def _render_result(ls, args):
    s = ls.expand(ls.iterations, seed=args.seed, max_len=args.max_len)
    return s, interpret(s, ls.angle, ls.heading, ls.step)


def cmd_render(args, out):
    ls = load_def(args)
    if not args.output and not args.ascii:
        raise UsageError("-o 출력 파일 또는 --ascii 가 필요합니다")
    s, res = _render_result(ls, args)
    minx, miny, maxx, maxy = res.bbox
    out.write(f"{ls.name} (반복 {ls.iterations}): 문자열 {len(s):,}자, 선분 {len(res.segments):,}개\n")
    out.write(f"경계 상자 {maxx - minx:.3f} × {maxy - miny:.3f}, 최대 스택 깊이 {res.max_stack}\n")
    if args.ascii:
        out.write(rasterize(res, cols=args.cols) + "\n")
    if args.output:
        grad = (args.gradient_from, args.gradient_to) if args.gradient else None
        svg = to_svg(res, width=args.width, stroke=args.stroke, stroke_width=args.stroke_width,
                     bg=args.bg, gradient=grad, title=f"{ls.name} n={ls.iterations}")
        d = os.path.dirname(args.output)
        if d:
            os.makedirs(d, exist_ok=True)
        data = svg.encode("utf-8")
        with open(args.output, "wb") as fh:
            fh.write(data)
        out.write(f"저장: {args.output} ({_size(len(data))})\n")
    return 0


def cmd_expand(args, out):
    ls = load_def(args)
    s = ls.expand(ls.iterations, seed=args.seed, max_len=args.max_len)
    if args.limit is not None and len(s) > args.limit:
        out.write(f"{s[:args.limit]}… (총 {len(s):,}자)\n")
    else:
        out.write(s + "\n")
    return 0


def cmd_info(args, out):
    ls = load_def(args)
    lengths = []
    s = ls.axiom
    for i, s in enumerate(ls.expand_iter(ls.iterations, seed=args.seed, max_len=args.max_len)):
        lengths.append({"n": i, "length": len(s)})
    res = interpret(s, ls.angle, ls.heading, ls.step)
    bbox = [round(v, 6) + 0.0 for v in res.bbox]
    if args.json:
        json.dump({"name": ls.name, "axiom": ls.axiom, "rules": ls.rule_text, "angle": ls.angle,
                   "iterations": lengths, "segments": len(res.segments), "bbox": bbox,
                   "max_stack": res.max_stack, "seed": args.seed}, out, ensure_ascii=False)
        out.write("\n")
        return 0
    out.write(f"{ls.name}: 공리 {ls.axiom}, 규칙 {', '.join(ls.rule_text)}, 각도 {ls.angle:g}°\n")
    out.write(f"{'반복':<6}{'길이':>12}\n")
    for row in lengths:
        out.write(f"{row['n']:<6}{row['length']:>12,}\n")
    out.write(f"선분 {len(res.segments):,}개 · 경계 상자 [{bbox[0]:g}, {bbox[1]:g}, {bbox[2]:g}, {bbox[3]:g}]"
              f" · 최대 스택 깊이 {res.max_stack}\n")
    return 0


def cmd_gallery(args, out):
    page = build_gallery(seeds=args.seeds)
    d = os.path.dirname(args.output)
    if d:
        os.makedirs(d, exist_ok=True)
    data = page.encode("utf-8")
    with open(args.output, "wb") as fh:
        fh.write(data)
    out.write(f"저장: {args.output} (프리셋 {len(presets.names())}종, {_size(len(data))})\n")
    return 0


def build_parser():
    p = argparse.ArgumentParser(prog="lsys", description="L-시스템 프랙탈 생성기")
    sub = p.add_subparsers(dest="cmd", required=True)
    sp = sub.add_parser("list", help="프리셋 목록")
    sp.set_defaults(func=cmd_list)

    sp = sub.add_parser("render", help="SVG 로 그리기")
    _add_def_args(sp)
    sp.add_argument("-o", "--output", help="출력 SVG 파일")
    sp.add_argument("--width", type=int, default=600)
    sp.add_argument("--stroke", default="#2f7d4f")
    sp.add_argument("--stroke-width", type=float, default=1.0)
    sp.add_argument("--bg", default=None, help="배경색 (기본 투명)")
    sp.add_argument("--gradient", action="store_true", help="가지 깊이별 색 그라데이션")
    sp.add_argument("--gradient-from", default=GRADIENT[0])
    sp.add_argument("--gradient-to", default=GRADIENT[1])
    sp.add_argument("--ascii", action="store_true", help="터미널 ASCII 미리보기")
    sp.add_argument("--cols", type=int, default=60, help="ASCII 열 수")
    sp.set_defaults(func=cmd_render)

    sp = sub.add_parser("expand", help="확장 문자열 출력")
    _add_def_args(sp)
    sp.add_argument("--limit", type=int, help="앞 N 글자만 출력")
    sp.set_defaults(func=cmd_expand)

    sp = sub.add_parser("info", help="반복별 통계")
    _add_def_args(sp)
    sp.add_argument("--json", action="store_true")
    sp.set_defaults(func=cmd_info)

    sp = sub.add_parser("gallery", help="모든 프리셋 HTML 갤러리")
    sp.add_argument("-o", "--output", default="gallery.html")
    sp.add_argument("--seeds", type=int, default=0, help="확률적 프리셋의 시드 비교 그림 수")
    sp.set_defaults(func=cmd_gallery)
    return p


def main(argv=None, out=None, err=None) -> int:
    out = out or sys.stdout
    err = err or sys.stderr
    parser = build_parser()
    try:
        args = parser.parse_args(argv)
    except SystemExit as e:
        return int(e.code or 0)
    try:
        return args.func(args, out)
    except UsageError as e:
        err.write(f"사용법 오류: {e}\n")
        return 2
    except LSystemError as e:
        err.write(f"오류: {e}\n")
        return 1
    except OSError as e:
        err.write(f"오류: 파일을 쓸 수 없습니다: {e}\n")
        return 1
