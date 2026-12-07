"""csvsql — CSV 파일에 SQL SELECT 를 실행하는 순수 Python 미니 엔진."""
from .engine import Result, explain, run
from .errors import SqlError
from .parser import parse
from .table import load_csv

__all__ = ["run", "explain", "parse", "load_csv", "Result", "SqlError"]
