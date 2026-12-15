"""명령행 인터페이스: python3 -m mdconv 입력.md [-o 출력.html] [--standalone] [--toc] ..."""
import argparse
import os
import sys

from .render import ast_text, convert_full, standalone

ORDER = ["heading", "paragraph", "list", "item", "code", "blockquote", "table", "hr"]


class KoreanParser(argparse.ArgumentParser):
    def error(self, message):
        self.print_usage(sys.stderr)
        print(f"오류: 인자가 올바르지 않습니다 — {message}", file=sys.stderr)
        sys.exit(2)


def build_parser():
    p = KoreanParser(prog="python3 -m mdconv", description="마크다운을 HTML 로 변환합니다 (외부 의존성 없음).")
    p.add_argument("input", help="입력 마크다운 파일 경로 ('-' 이면 표준 입력)")
    p.add_argument("-o", "--output", help="출력 HTML 파일 경로 (없으면 표준 출력)")
    p.add_argument("--standalone", action="store_true", help="제목·내장 CSS 가 든 완전한 HTML 문서로 출력")
    p.add_argument("--title", help="--standalone 문서 제목 (기본: 첫 제목)")
    p.add_argument("--toc", action="store_true", help="제목 목차(nav.toc) 포함")
    p.add_argument("--stats", action="store_true", help="HTML 대신 통계를 출력")
    p.add_argument("--ast", action="store_true", help="HTML 대신 블록 트리를 출력")
    return p


def format_stats(info):
    blocks = info["blocks"]
    keys = sorted(blocks, key=lambda k: (ORDER.index(k) if k in ORDER else 99, k))
    parts = ", ".join(f"{k} {blocks[k]}" for k in keys) or "(없음)"
    return (
        f"블록: {parts}\n"
        f"제목 {info['headings']}개 · 링크 {info['links']}개 · 이미지 {info['images']}개 · 단어 {info['words']}개"
    )


def main(argv=None):
    args = build_parser().parse_args(argv)
    try:
        if args.input == "-":
            text = sys.stdin.read()
        else:
            with open(args.input, encoding="utf-8") as f:
                text = f.read()
    except FileNotFoundError:
        print(f"오류: 파일을 찾을 수 없습니다: {args.input}", file=sys.stderr)
        return 1
    except IsADirectoryError:
        print(f"오류: 파일이 아니라 폴더입니다: {args.input}", file=sys.stderr)
        return 1
    except UnicodeDecodeError:
        print(f"오류: UTF-8 텍스트 파일이 아닙니다: {args.input}", file=sys.stderr)
        return 1

    if args.standalone:
        html, info = standalone(text, title=args.title, toc=args.toc)
    else:
        html, info = convert_full(text, toc=args.toc)

    if args.ast:
        print(ast_text(info["doc"]))
        return 0
    if args.stats:
        print(format_stats(info))
        return 0

    if args.output:
        try:
            d = os.path.dirname(args.output)
            if d:
                os.makedirs(d, exist_ok=True)
            with open(args.output, "w", encoding="utf-8") as f:
                f.write(html)
        except OSError as e:
            print(f"오류: 파일을 쓸 수 없습니다: {args.output} ({e.strerror})", file=sys.stderr)
            return 1
        total = sum(v for k, v in info["blocks"].items() if k != "item")
        size = len(html.encode("utf-8"))
        print(f"저장: {args.output} (블록 {total}개, 제목 {info['headings']}개, {size:,} 바이트)")
    else:
        sys.stdout.write(html)
    return 0
