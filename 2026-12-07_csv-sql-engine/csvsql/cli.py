"""명령행 인터페이스: query / schema / explain / repl."""
import argparse
import os
import sys

from .engine import explain, run
from .errors import SqlError, format_error
from .output import format_table, render
from .table import load_csv, resolve_path
from .values import to_text


def schema_text(path, data_dir="data"):
    table = load_csv(resolve_path(path, data_dir))
    rows = []
    for i, (c, t) in enumerate(zip(table.columns, table.types)):
        vals = [r[i] for r in table.rows]
        nulls = sum(v is None for v in vals)
        example = next((v for v in vals if v is not None), None)
        rows.append([c, t, nulls, "" if example is None else to_text(example)])
    head = f"테이블: {table.name} ({len(table.rows)}행, 파일: {table.path})"
    return head + "\n" + format_table(["컬럼", "타입", "NULL", "예시"], rows, footer=False)


def _fail(err, sql=None):
    print(format_error(err, sql), file=sys.stderr)
    return 2


def cmd_query(args):
    try:
        result = run(args.sql, args.data_dir)
    except SqlError as e:
        return _fail(e, args.sql)
    print(render(result, args.format))
    return 0


def cmd_schema(args):
    try:
        print(schema_text(args.path, args.data_dir))
    except SqlError as e:
        return _fail(e)
    return 0


def cmd_explain(args):
    try:
        print(explain(args.sql, args.data_dir))
    except SqlError as e:
        return _fail(e, args.sql)
    return 0


def cmd_repl(args, stdin=None, stdout=None):
    stdin = stdin or sys.stdin
    out = stdout or sys.stdout
    registry = {}
    if args.path:
        try:
            path = resolve_path(args.path, args.data_dir)
        except SqlError as e:
            return _fail(e)
        stem = os.path.splitext(os.path.basename(path))[0]
        registry = {"t": path, stem.lower(): path}
        print(f"csvsql REPL — 테이블 't' = {os.path.basename(path)} (.schema, .help, .quit)", file=out)
    else:
        print("csvsql REPL — FROM 에 CSV 경로를 쓰세요 (.help, .quit)", file=out)
    interactive = stdin.isatty() if hasattr(stdin, "isatty") else False
    fmt = args.format
    buf = []

    def prompt():
        if interactive:
            out.write("   ...> " if buf else "csvsql> ")
            out.flush()

    def run_sql(sql):
        try:
            res = run(sql, args.data_dir, registry)
            print(render(res, fmt), file=out)
        except SqlError as e:
            print(format_error(e, sql), file=out)

    prompt()
    for line in stdin:
        stripped = line.strip()
        if not buf and stripped.startswith("."):
            cmd = stripped.split()
            if cmd[0] in (".quit", ".exit"):
                return 0
            if cmd[0] == ".schema":
                if not args.path:
                    print("오류: REPL 을 CSV 경로와 함께 시작해야 .schema 를 쓸 수 있습니다", file=out)
                else:
                    try:
                        print(schema_text(registry["t"], args.data_dir), file=out)
                    except SqlError as e:
                        print(format_error(e), file=out)
            elif cmd[0] == ".help":
                print("질의는 ';' 로 끝내세요. 명령: .schema  .format table|csv|json  .quit", file=out)
            elif cmd[0] == ".format" and len(cmd) == 2 and cmd[1] in ("table", "csv", "json"):
                fmt = cmd[1]
            else:
                print(f"오류: 알 수 없는 명령 '{stripped}' (.help 참고)", file=out)
            prompt()
            continue
        if stripped:
            buf.append(line.rstrip("\n"))
        if buf and stripped.endswith(";"):
            run_sql("\n".join(buf))
            buf = []
        prompt()
    if buf and "".join(buf).strip():
        run_sql("\n".join(buf))
    return 0


def build_parser():
    p = argparse.ArgumentParser(prog="csvsql", description="CSV 파일에 SQL SELECT 를 실행하는 미니 엔진")
    p.add_argument("--data-dir", default="data", help="확장자 없는 테이블 이름을 찾을 폴더 (기본: data)")
    sub = p.add_subparsers(dest="command", required=True)

    q = sub.add_parser("query", help="SELECT 질의 실행")
    q.add_argument("sql")
    q.add_argument("--format", "-f", choices=["table", "csv", "json"], default="table")
    q.set_defaults(func=cmd_query)

    s = sub.add_parser("schema", help="CSV 컬럼·추론 타입 보기")
    s.add_argument("path")
    s.set_defaults(func=cmd_schema)

    e = sub.add_parser("explain", help="실행 단계 트리 보기")
    e.add_argument("sql")
    e.set_defaults(func=cmd_explain)

    r = sub.add_parser("repl", help="대화형 모드")
    r.add_argument("path", nargs="?")
    r.add_argument("--format", "-f", choices=["table", "csv", "json"], default="table")
    r.set_defaults(func=cmd_repl)
    return p


def main(argv=None):
    args = build_parser().parse_args(argv)
    return args.func(args)
