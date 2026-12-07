"""CSV 로드와 컬럼 타입 추론."""
import csv
import os
import re
from dataclasses import dataclass

from .errors import SqlError

_INT = re.compile(r"[+-]?\d+")
_REAL = re.compile(r"[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?")


@dataclass
class Table:
    name: str
    path: str
    columns: list
    types: list      # "INTEGER" / "REAL" / "TEXT"
    rows: list       # 각 행은 값 리스트 (None/int/float/str)


def infer_type(values):
    """빈 칸을 뺀 값이 모두 정수면 INTEGER, 모두 수면 REAL, 아니면 TEXT. 값이 하나도 없으면 TEXT."""
    present = [v.strip() for v in values if v.strip() != ""]
    if not present:
        return "TEXT"
    if all(_INT.fullmatch(v) for v in present):
        return "INTEGER"
    if all(_REAL.fullmatch(v) for v in present):
        return "REAL"
    return "TEXT"


def convert(raw, typ):
    if raw.strip() == "":
        return None
    if typ == "INTEGER":
        return int(raw.strip())
    if typ == "REAL":
        return float(raw.strip())
    return raw


def load_csv(path, name=None):
    if not os.path.isfile(path):
        raise SqlError(f"CSV 파일을 찾을 수 없습니다: {path}")
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.reader(f)
        try:
            header = next(reader)
        except StopIteration:
            raise SqlError(f"빈 CSV 파일입니다 (헤더가 없습니다): {path}")
        raw_rows = []
        for lineno, row in enumerate(reader, start=2):
            if not row:
                continue  # 빈 줄 무시
            if len(row) != len(header):
                raise SqlError(f"{path} {lineno}번째 줄의 칸 수({len(row)})가 헤더({len(header)})와 다릅니다")
            raw_rows.append(row)
    header = [h.strip() for h in header]
    seen = set()
    for h in header:
        if h == "":
            raise SqlError(f"{path} 헤더에 빈 컬럼 이름이 있습니다")
        if h.lower() in seen:
            raise SqlError(f"{path} 헤더에 중복된 컬럼 이름 '{h}' 이(가) 있습니다")
        seen.add(h.lower())
    types = [infer_type([r[i] for r in raw_rows]) for i in range(len(header))]
    rows = [[convert(r[i], types[i]) for i in range(len(header))] for r in raw_rows]
    if name is None:
        name = os.path.splitext(os.path.basename(path))[0]
    return Table(name, path, header, types, rows)


def resolve_path(name, data_dir="data", registry=None):
    """FROM 에 쓴 이름을 실제 파일 경로로 바꾼다.
    순서: 등록된 이름(registry) → 그대로의 경로 → data_dir/이름 → 각각에 .csv 붙이기."""
    if registry and name.lower() in registry:
        return registry[name.lower()]
    candidates = [name, os.path.join(data_dir, name)]
    if not name.lower().endswith(".csv"):
        candidates += [name + ".csv", os.path.join(data_dir, name + ".csv")]
    for c in candidates:
        if os.path.isfile(c):
            return c
    raise SqlError(f"테이블 '{name}' 에 해당하는 CSV 파일을 찾을 수 없습니다 (찾아본 경로: {', '.join(candidates)})")
