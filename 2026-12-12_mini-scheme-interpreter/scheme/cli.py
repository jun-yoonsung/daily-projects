"""명령줄 진입점: REPL / 파일 실행 / -e 식 실행."""
import argparse
import sys
import threading
import time

from .datatypes import NIL, UNSPECIFIED, Pair, ReadError, SchemeError
from .evaluator import S_DEFINE, Interpreter
from .printer import to_write
from .reader import is_complete, read_all


class TrackingOut:
    """출력 스트림 래퍼: 마지막 글자가 줄바꿈인지 기억한다(REPL 의 => 줄 정리용)."""

    def __init__(self, stream):
        self.stream = stream
        self.at_line_start = True

    def write(self, text):
        if text:
            self.stream.write(text)
            self.at_line_start = text.endswith("\n")

    def fresh_line(self):
        if not self.at_line_start:
            self.write("\n")

    def flush(self):
        self.stream.flush()


def _defined_name(expr):
    if type(expr) is Pair and expr.car is S_DEFINE and type(expr.cdr) is Pair:
        target = expr.cdr.car
        if type(target) is Pair:
            target = target.car
        return getattr(target, "name", None)
    return None


def _report(err, out_stream):
    out_stream.write(err.format() + "\n")


def run_source(it, text, out, print_values=False):
    """텍스트 실행. 성공하면 0, 오류면 1. print_values 면 마지막 값(미지정 아님)을 출력."""
    try:
        exprs = read_all(text)
    except ReadError as e:
        out.fresh_line()
        _report(e, sys.stderr)
        return 1
    try:
        value = UNSPECIFIED
        for x in exprs:
            value = it.eval_top(x)
        if print_values and value is not UNSPECIFIED:
            out.fresh_line()
            out.write(to_write(value) + "\n")
        return 0
    except SchemeError as e:
        out.fresh_line()
        out.flush()
        _report(e, sys.stderr)
        return 1


def repl(it, out, stdin):
    interactive = stdin.isatty()
    if interactive:
        out.write("minischeme — ,quit 으로 종료\n")
    buf = ""
    while True:
        if interactive:
            out.write("scm> " if not buf else "...    ")
            out.flush()
        line = stdin.readline()
        if not line:
            out.fresh_line()
            return 0
        if not buf and line.strip() in (",quit", ",q", ",exit"):
            return 0
        buf += line
        if not buf.strip():
            buf = ""
            continue
        try:
            if not is_complete(buf):
                continue
            exprs = read_all(buf)
        except ReadError as e:
            out.fresh_line()
            _report(e, out)
            buf = ""
            continue
        buf = ""
        for x in exprs:
            it.steps = 0
            try:
                value = it.eval_top(x)
            except SchemeError as e:
                out.fresh_line()
                _report(e, out)
                break
            name = _defined_name(x)
            out.fresh_line()
            if name is not None:
                out.write("=> %s\n" % name)
            elif value is not UNSPECIFIED:
                out.write("=> %s\n" % to_write(value))
        out.flush()


def build_parser():
    p = argparse.ArgumentParser(
        prog="python3 -m scheme",
        description="미니 Scheme 인터프리터 — 파일 실행, -e 식 실행, 인자가 없으면 REPL")
    p.add_argument("file", nargs="?", help="실행할 .scm 파일")
    p.add_argument("-e", "--eval", dest="exprs", action="append", default=[],
                   help="식을 평가하고 마지막 값을 출력(여러 번 사용 가능)")
    p.add_argument("--max-steps", type=int, default=None, help="평가 단계 상한(무한 루프 방지)")
    p.add_argument("--max-depth", type=int, default=10000, help="비꼬리 재귀 깊이 상한(기본 10000)")
    p.add_argument("--trace", action="store_true", help="사용자 정의 프로시저 호출/반환 추적(이때는 TCO 꺼짐)")
    p.add_argument("--stats", action="store_true", help="실행 후 통계를 stderr 로 출력")
    return p


def _main(argv, result):
    parser = build_parser()
    try:
        args = parser.parse_args(argv)
    except SystemExit as e:
        result.append(e.code if isinstance(e.code, int) else 2)
        return
    if args.max_steps is not None and args.max_steps <= 0:
        sys.stderr.write("오류: --max-steps 는 양의 정수여야 합니다\n")
        result.append(2)
        return
    if args.file and args.exprs:
        sys.stderr.write("오류: 파일과 -e 는 함께 쓸 수 없습니다\n")
        result.append(2)
        return
    out = TrackingOut(sys.stdout)
    it = Interpreter(out=out, max_steps=args.max_steps, max_depth=args.max_depth, trace=args.trace)
    start_pairs = Pair.count
    t0 = time.perf_counter()
    if args.exprs:
        code = 0
        for e in args.exprs:
            code = run_source(it, e, out, print_values=True)
            if code:
                break
    elif args.file:
        try:
            with open(args.file, encoding="utf-8") as f:
                text = f.read()
        except OSError as e:
            sys.stderr.write("오류: 파일을 열 수 없습니다: %s (%s)\n" % (args.file, e.strerror))
            result.append(2)
            return
        code = run_source(it, text, out)
    else:
        code = repl(it, out, sys.stdin)
    out.fresh_line()
    out.flush()
    if args.stats:
        sys.stderr.write("[통계] 평가 단계 {:,} · 최대 재귀 깊이 {:,} · 생성한 쌍 {:,} · {:.2f}초\n".format(
            it.steps, it.peak_depth, Pair.count - start_pairs, time.perf_counter() - t0))
    result.append(code)


def main(argv=None):
    if argv is None:
        argv = sys.argv[1:]
    result = []
    threading.stack_size(512 * 1024 * 1024)
    t = threading.Thread(target=_main, args=(argv, result))
    t.start()
    t.join()
    return result[0] if result else 1


if __name__ == "__main__":
    sys.exit(main())
