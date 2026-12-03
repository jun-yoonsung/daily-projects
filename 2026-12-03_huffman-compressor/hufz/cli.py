"""명령행 인터페이스: compress / decompress / analyze / roundtrip / tree / bench."""
import argparse
import json
import os
import sys
import time
import zlib

from .analyze import analyze_bytes
from .container import compress_bytes, decompress_bytes
from .errors import HufError
from .textfmt import ljust, rjust
from .treeview import render_tree


class _Parser(argparse.ArgumentParser):
    def error(self, message):  # 사용법 오류는 종료 코드 1
        self.print_usage(sys.stderr)
        sys.stderr.write("오류: {}\n".format(message))
        sys.exit(1)


def _read(path: str) -> bytes:
    if not os.path.isfile(path):
        raise HufError("파일을 찾을 수 없습니다: {}".format(path))
    with open(path, "rb") as f:
        return f.read()


def _write(path: str, data: bytes, force: bool) -> None:
    if os.path.exists(path) and not force:
        raise HufError("출력 파일이 이미 있습니다: {} (덮어쓰려면 --force)".format(path))
    tmp = path + ".tmp-hufz"
    with open(tmp, "wb") as f:
        f.write(data)
    os.replace(tmp, path)


def _pct(a, b):
    return "-" if not b else "{:.2f} %".format(a / b * 100)


def cmd_compress(args):
    data = _read(args.input)
    out = args.output or args.input + ".huf"
    blob = compress_bytes(data)
    _write(out, blob, args.force)
    print("압축 완료: {} → {}".format(args.input, out))
    if data:
        print("원본 {:,} 바이트 → {:,} 바이트 ({}, {:.2f} % 절약)".format(
            len(data), len(blob), _pct(len(blob), len(data)), 100 - len(blob) / len(data) * 100))
    else:
        print("원본 0 바이트 → {:,} 바이트 (헤더만)".format(len(blob)))
    return 0


def _default_decompress_name(path: str, force: bool) -> str:
    if path.endswith(".huf") and len(path) > 4:
        cand = path[:-4]
        if not os.path.exists(cand) or force:
            return cand
        return cand + ".out"
    return path + ".out"


def cmd_decompress(args):
    blob = _read(args.input)
    data = decompress_bytes(blob)  # 실패하면 여기서 예외 → 파일을 만들지 않음
    out = args.output or _default_decompress_name(args.input, args.force)
    _write(out, data, args.force)
    print("해제 완료: {} → {} ({:,} 바이트, CRC32 확인 {:08x})".format(
        args.input, out, len(data), zlib.crc32(data) & 0xFFFFFFFF))
    return 0


def cmd_analyze(args):
    data = _read(args.input)
    r = analyze_bytes(data)
    if args.json:
        r = dict(r, file=args.input, symbols=r["symbols"][: args.top] if args.top else r["symbols"])
        print(json.dumps(r, ensure_ascii=False, indent=2))
        return 0
    print("파일: {} ({:,} 바이트, 서로 다른 바이트 {}종)".format(args.input, r["size"], r["distinct"]))
    if not r["size"]:
        print("빈 파일입니다: 압축 결과는 헤더 {} 바이트뿐입니다.".format(r["predicted_size"]))
        return 0
    print("엔트로피        : {:.3f} 비트/바이트".format(r["entropy"]))
    print("평균 코드 길이  : {:.3f} 비트/바이트 (최대 코드 길이 {})".format(r["avg_code_length"], r["max_code_length"]))
    print("효율            : {:.2f} %".format(r["efficiency"] * 100))
    print("예상 압축 크기  : {:,} 바이트 (헤더 {:,} + 비트열 {:,}) → {}".format(
        r["predicted_size"], r["header_bytes"], r["payload_bytes"], _pct(r["predicted_size"], r["size"])))
    print()
    print(ljust("순위", 6) + ljust("바이트", 8) + ljust("표시", 8) + rjust("빈도", 9) + rjust("비율", 11) + "  " + ljust("길이", 6) + "코드")
    for i, row in enumerate(r["symbols"][: args.top], 1):
        print("{:<6}0x{:02X}    {:<8}{:>9,}{:>9.2f} %  {:<6}{}".format(
            i, row["byte"], row["label"], row["count"], row["share"] * 100, row["length"], row["code"]))
    return 0


def cmd_roundtrip(args):
    ok_all = True
    print(ljust("파일", 32) + rjust("원본", 12) + rjust("압축", 12) + rjust("비율", 12) + "  결과")
    for path in args.inputs:
        data = _read(path)
        blob = compress_bytes(data)
        try:
            ok = decompress_bytes(blob) == data
        except HufError:
            ok = False
        ok_all &= ok
        print(ljust(path, 32) + rjust("{:,}".format(len(data)), 12) + rjust("{:,}".format(len(blob)), 12)
              + rjust(_pct(len(blob), len(data)), 12) + "  " + ("OK" if ok else "불일치"))
    print("전체 {}개 파일 {}".format(len(args.inputs), "모두 일치" if ok_all else "중 불일치 있음"))
    return 0 if ok_all else 2


def cmd_tree(args):
    data = args.text.encode("utf-8")
    if len(data) > 200:
        raise HufError("tree 는 200바이트 이하의 짧은 텍스트만 지원합니다 (입력 {} 바이트).".format(len(data)))
    print(render_tree(data))
    return 0


def cmd_bench(args):
    print(ljust("파일", 28) + rjust("원본", 10) + rjust("hufz", 11) + rjust("비율", 10) + rjust("시간", 10)
          + rjust("zlib", 11) + rjust("비율", 10) + rjust("시간", 10))
    for path in args.inputs:
        data = _read(path)
        t0 = time.perf_counter()
        blob = compress_bytes(data)
        t1 = time.perf_counter()
        z = zlib.compress(data, 9)
        t2 = time.perf_counter()
        print(ljust(path, 28) + "{:>10,}{:>11,}{:>10}{:>8.1f}ms{:>11,}{:>10}{:>8.1f}ms".format(
             len(data), len(blob), _pct(len(blob), len(data)), (t1 - t0) * 1000,
            len(z), _pct(len(z), len(data)), (t2 - t1) * 1000))
    return 0


def build_parser():
    p = _Parser(prog="python -m hufz", description="순수 Python 허프만 압축기")
    sub = p.add_subparsers(dest="cmd", parser_class=_Parser)
    sub.required = True

    c = sub.add_parser("compress", help="파일을 .huf 로 압축")
    c.add_argument("input")
    c.add_argument("-o", "--output")
    c.add_argument("-f", "--force", action="store_true", help="출력 파일 덮어쓰기")
    c.set_defaults(func=cmd_compress)

    d = sub.add_parser("decompress", help=".huf 파일 해제")
    d.add_argument("input")
    d.add_argument("-o", "--output")
    d.add_argument("-f", "--force", action="store_true")
    d.set_defaults(func=cmd_decompress)

    a = sub.add_parser("analyze", help="엔트로피·코드 표 분석")
    a.add_argument("input")
    a.add_argument("--top", type=int, default=10, help="표시할 상위 바이트 수 (0=전부)")
    a.add_argument("--json", action="store_true")
    a.set_defaults(func=cmd_analyze)

    r = sub.add_parser("roundtrip", help="압축→해제→비교 (파일을 남기지 않음)")
    r.add_argument("inputs", nargs="+")
    r.set_defaults(func=cmd_roundtrip)

    t = sub.add_parser("tree", help="짧은 텍스트의 허프만 트리 출력")
    t.add_argument("text")
    t.set_defaults(func=cmd_tree)

    b = sub.add_parser("bench", help="hufz vs zlib 비교")
    b.add_argument("inputs", nargs="+")
    b.set_defaults(func=cmd_bench)
    return p


def main(argv=None):
    args = build_parser().parse_args(argv)
    try:
        return args.func(args)
    except HufError as e:
        print("오류: {}".format(e), file=sys.stderr)
        return 2
    except OSError as e:
        print("오류: 파일 입출력 실패: {}".format(e), file=sys.stderr)
        return 2
