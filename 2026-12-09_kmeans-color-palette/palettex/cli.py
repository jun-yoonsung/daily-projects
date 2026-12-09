"""palettex 명령줄 인터페이스."""
import argparse
import json
import os
import sys

from . import cluster
from .cluster import MAX_K
from .imageio import ImageError, read_image, write_png
from .report import build_report
from .sample import make_sunset


class UsageError(Exception):
    pass


class KoreanParser(argparse.ArgumentParser):
    def error(self, message):
        raise UsageError(f"인수 오류: {message}\n도움말: python3 -m palettex {self.prog.split()[-1] if ' ' in self.prog else ''} -h".rstrip())


def _k(value):
    try:
        k = int(value)
    except ValueError:
        raise UsageError(f"k 는 정수여야 합니다 (입력: {value})")
    if not 1 <= k <= MAX_K:
        raise UsageError(f"k 는 1 이상 {MAX_K} 이하여야 합니다 (입력: {k})")
    return k


def _common(p, with_k=True):
    p.add_argument("image", help="PNG 또는 PPM 파일")
    if with_k:
        p.add_argument("-k", default="5", help=f"대표색 개수 (1~{MAX_K}, 기본 5)")
    p.add_argument("--seed", type=int, default=0, help="난수 시드 (기본 0)")
    p.add_argument("--max-pixels", type=int, default=20000, help="군집화에 쓸 최대 샘플 픽셀 수 (기본 20000)")
    p.add_argument("--max-iter", type=int, default=100, help="K-means 최대 반복 (기본 100)")
    p.add_argument("--alpha-threshold", type=int, default=1,
                   help="알파가 이 값 미만인 픽셀은 팔레트 계산에서 제외 (기본 1 = 완전 투명만 제외, 0 = 모두 포함)")


def build_parser():
    ap = KoreanParser(prog="palettex", description="순수 Python K-means 색상 팔레트 추출기")
    sub = ap.add_subparsers(dest="cmd", parser_class=KoreanParser)

    p = sub.add_parser("extract", help="대표색 추출")
    _common(p)
    p.add_argument("--algo", default="kmeans", choices=["kmeans", "mediancut"])
    p.add_argument("--format", default="table", choices=["table", "json", "css", "gpl"])
    p.add_argument("--no-color", action="store_true", help="ANSI 색 견본 끄기")

    p = sub.add_parser("quantize", help="팔레트로 양자화한 PNG 저장")
    _common(p)
    p.add_argument("--algo", default="kmeans", choices=["kmeans", "mediancut"])
    p.add_argument("-o", "--output", required=True)

    p = sub.add_parser("elbow", help="k 별 오차 곡선")
    _common(p, with_k=False)
    p.add_argument("--max-k", default="8", help="최대 k (기본 8)")

    p = sub.add_parser("report", help="HTML 리포트 생성")
    _common(p)
    p.add_argument("--max-k", default="8", help="엘보 곡선 최대 k (기본 8)")
    p.add_argument("-o", "--output", required=True)

    p = sub.add_parser("sample", help="가상 예제 이미지(노을) 생성")
    p.add_argument("output")
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--width", type=int, default=160)
    p.add_argument("--height", type=int, default=100)
    return ap


def _ensure_dir(path):
    d = os.path.dirname(path)
    if d:
        os.makedirs(d, exist_ok=True)


def _extract(args, img, k, algo=None):
    if args.max_pixels < 1:
        raise UsageError("--max-pixels 는 1 이상이어야 합니다")
    if args.max_iter < 1:
        raise UsageError("--max-iter 는 1 이상이어야 합니다")
    res = cluster.extract(img, k, algo or args.algo, args.seed, args.max_pixels,
                          args.max_iter, args.alpha_threshold)
    if res.warning:
        print(res.warning, file=sys.stderr)
    return res


def _block(rgb, color):
    if not color:
        return "    "
    return "\x1b[48;2;%d;%d;%dm    \x1b[0m" % rgb


def table_header(res, seed):
    if res.algo == "kmeans":
        head = (f"알고리즘: kmeans (k-means++, 시드 {seed}) · 반복 {res.iterations}회 · "
                f"샘플 {res.sampled:,} / 전체 {res.total:,} 픽셀")
    else:
        head = f"알고리즘: mediancut · 상자 {res.k}개 · 샘플 {res.sampled:,} / 전체 {res.total:,} 픽셀"
    return head


def cmd_extract(args):
    img = read_image(args.image)
    res = _extract(args, img, _k(args.k))
    out = sys.stdout
    if args.format == "json":
        d = res.to_dict()
        d["image"] = {"path": args.image, "width": img.width, "height": img.height}
        d["seed"] = args.seed
        json.dump(d, out, ensure_ascii=False, indent=2)
        out.write("\n")
        return 0
    if args.format == "css":
        out.write(":root {\n")
        for i, s in enumerate(res.palette, 1):
            out.write(f"  --color-{i}: {s.hex}; /* {s.ratio * 100:.1f}% */\n")
        out.write("}\n")
        return 0
    if args.format == "gpl":
        out.write(f"GIMP Palette\nName: {os.path.basename(args.image)} k={res.k}\nColumns: {res.k}\n#\n")
        for i, s in enumerate(res.palette, 1):
            r, g, b = s.rgb
            out.write(f"{r:3d} {g:3d} {b:3d}\tcolor-{i} {s.hex} {s.ratio * 100:.1f}%\n")
        return 0
    color = (not args.no_color) and out.isatty()
    out.write(table_header(res, args.seed) + "\n")
    out.write(" #  견본  HEX      RGB              비율\n")
    for i, s in enumerate(res.palette, 1):
        r, g, b = s.rgb
        out.write(f"{i:2d}  {_block(s.rgb, color)}  {s.hex}  ({r:3d}, {g:3d}, {b:3d})  {s.ratio * 100:5.1f}%\n")
    out.write(f"MSE: {res.mse:.1f}\n")
    return 0


def cmd_quantize(args):
    img = read_image(args.image)
    res = _extract(args, img, _k(args.k))
    q, mse = cluster.quantize(img, [s.rgb for s in res.palette])
    _ensure_dir(args.output)
    write_png(args.output, q)
    print(f"양자화 이미지 저장: {args.output} ({img.width}x{img.height}, {res.k}색, MSE {mse:.1f})")
    return 0


def _elbow_rows(args, img, max_k):
    return cluster.elbow(img, max_k, args.seed, args.max_pixels, args.max_iter, args.alpha_threshold)


def cmd_elbow(args):
    img = read_image(args.image)
    max_k = _k(args.max_k)
    rows = _elbow_rows(args, img, max_k)
    width = 30
    top = max(r[2] for r in rows) or 1
    sse_w = max(len(f"{r[2]:,}") for r in rows)
    print(f" k  {'SSE':>{sse_w}}      MSE")
    for k, k_eff, sse, mse in rows:
        units = sse / top * width
        full = int(units)
        frac = units - full
        bar = "█" * full + (" ▏▎▍▌▋▊▉"[int(frac * 8)] if full < width and int(frac * 8) else "")
        print(f"{k:2d}  {sse:>{sse_w},}  {mse:7.1f}  {bar}")
    if rows[-1][1] < rows[-1][0]:
        print(f"(고유 색이 {rows[-1][1]}개라 k={rows[-1][0]} 에서 멈춤)")
    return 0


def cmd_report(args):
    img = read_image(args.image)
    k = _k(args.k)
    max_k = _k(args.max_k)
    results = {"kmeans": _extract(args, img, k, "kmeans"),
               "mediancut": _extract(args, img, k, "mediancut")}
    q, _ = cluster.quantize(img, [s.rgb for s in results["kmeans"].palette])
    rows = _elbow_rows(args, img, max_k)
    page = build_report(args.image, img, q, results, rows, k, args.seed)
    _ensure_dir(args.output)
    try:
        with open(args.output, "w", encoding="utf-8") as f:
            f.write(page)
    except OSError as e:
        raise ImageError(f"파일을 쓸 수 없습니다: {args.output} ({e.strerror})")
    print(f"리포트 저장: {args.output}")
    return 0


def cmd_sample(args):
    if not (8 <= args.width <= 2000 and 8 <= args.height <= 2000):
        raise UsageError("--width/--height 는 8 이상 2000 이하여야 합니다")
    img = make_sunset(args.width, args.height, args.seed)
    _ensure_dir(args.output)
    write_png(args.output, img)
    print(f"예제 이미지 저장: {args.output} ({img.width}x{img.height}, 고유 색 {img.unique_colors():,}개)")
    return 0


COMMANDS = {"extract": cmd_extract, "quantize": cmd_quantize, "elbow": cmd_elbow,
            "report": cmd_report, "sample": cmd_sample}


def main(argv=None):
    try:
        ap = build_parser()
        args = ap.parse_args(argv)
        if not args.cmd:
            ap.print_help()
            return 2
        return COMMANDS[args.cmd](args)
    except (UsageError, ImageError, ValueError) as e:
        print(f"오류: {e}", file=sys.stderr)
        return 2
    except BrokenPipeError:
        return 0
