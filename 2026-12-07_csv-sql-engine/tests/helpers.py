"""테스트 공통 도우미."""
import math
import os
import sqlite3
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from csvsql.table import load_csv  # noqa: E402
from csvsql.values import sort_key  # noqa: E402

DATA = os.path.join(ROOT, "data")
EMP = os.path.join(DATA, "employees.csv")


def sqlite_conn(*paths):
    """CSV 들을 추론한 타입 그대로 sqlite 메모리 DB 에 적재한다."""
    conn = sqlite3.connect(":memory:")
    for p in paths:
        t = load_csv(p)
        cols = ", ".join(f'"{c}" {ty}' for c, ty in zip(t.columns, t.types))
        conn.execute(f'CREATE TABLE "{t.name}" ({cols})')
        ph = ", ".join("?" for _ in t.columns)
        conn.executemany(f'INSERT INTO "{t.name}" VALUES ({ph})', t.rows)
    return conn


def values_equal(a, b):
    if a is None or b is None:
        return a is None and b is None
    if isinstance(a, float) or isinstance(b, float):
        if type(a) is not type(b):
            return False
        return math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-9)
    return type(a) is type(b) and a == b


def rows_equal(r1, r2, ordered):
    if len(r1) != len(r2):
        return False
    if not ordered:
        k = lambda row: tuple(sort_key(v) for v in row)  # noqa: E731
        r1, r2 = sorted(r1, key=k), sorted(r2, key=k)
    for x, y in zip(r1, r2):
        if len(x) != len(y) or not all(values_equal(a, b) for a, b in zip(x, y)):
            return False
    return True
