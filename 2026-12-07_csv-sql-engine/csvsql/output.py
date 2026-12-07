"""결과 출력: 표 / CSV / JSON."""
import csv
import io
import json
import unicodedata

from .values import is_num, to_text


def display_width(s):
    """터미널 표시 폭: 전각·넓은 문자(한글 등)는 2칸."""
    w = 0
    for ch in s:
        if unicodedata.combining(ch):
            continue
        w += 2 if unicodedata.east_asian_width(ch) in ("W", "F") else 1
    return w


def _pad(s, width, right):
    gap = width - display_width(s)
    return (" " * gap + s) if right else (s + " " * gap)


def cell_text(v):
    return "NULL" if v is None else to_text(v)


def format_table(columns, rows, footer=True):
    texts = [[cell_text(v) for v in row] for row in rows]
    widths = [display_width(c) for c in columns]
    for row in texts:
        for i, t in enumerate(row):
            widths[i] = max(widths[i], display_width(t))
    # 수 컬럼(NULL 제외 값이 모두 수)은 오른쪽 정렬
    numeric = []
    for i in range(len(columns)):
        vals = [row[i] for row in rows if row[i] is not None]
        numeric.append(bool(vals) and all(is_num(v) for v in vals))
    lines = []
    lines.append("  ".join(_pad(c, widths[i], numeric[i]) for i, c in enumerate(columns)).rstrip())
    lines.append("  ".join("-" * w for w in widths))
    for row in texts:
        lines.append("  ".join(_pad(t, widths[i], numeric[i]) for i, t in enumerate(row)).rstrip())
    if footer:
        lines.append(f"({len(rows)}행)")
    return "\n".join(lines)


def format_csv(columns, rows):
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(columns)
    for row in rows:
        w.writerow(["" if v is None else to_text(v) for v in row])
    return buf.getvalue().rstrip("\n")


def format_json(columns, rows):
    objs = [dict(zip(columns, row)) for row in rows]
    return json.dumps(objs, ensure_ascii=False, indent=2)


def render(result, fmt="table"):
    if fmt == "csv":
        return format_csv(result.columns, result.rows)
    if fmt == "json":
        return format_json(result.columns, result.rows)
    return format_table(result.columns, result.rows)
