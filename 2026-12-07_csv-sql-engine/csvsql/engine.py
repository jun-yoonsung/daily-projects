"""실행기: AST 바인딩(컬럼 → 인덱스), 집계 검사, 실행(필터·그룹·집계·정렬·LIMIT)."""
import math
from dataclasses import dataclass, field, replace

from . import ast as A
from .errors import SqlError
from .parser import parse
from .table import load_csv, resolve_path
from .values import (compare, is_num, like, sort_key, sql_round, to_number, to_text,
                     truthy, type_name)


@dataclass
class ColRef(A.Node):
    """테이블 컬럼에 바인딩된 참조. index 만으로 같음을 판정한다."""
    index: int
    name: str = field(default="", compare=False)
    pos: int = field(default=-1, compare=False)


@dataclass
class Result:
    columns: list
    rows: list


# ---------------------------------------------------------------- 공통 도우미

def map_children(node, f):
    """하위 노드에 f 를 적용한 새 노드를 만든다."""
    if isinstance(node, A.Unary):
        return replace(node, operand=f(node.operand))
    if isinstance(node, A.Binary):
        return replace(node, left=f(node.left), right=f(node.right))
    if isinstance(node, A.Func):
        return replace(node, args=[f(a) for a in node.args])
    if isinstance(node, A.Agg):
        return replace(node, arg=f(node.arg) if node.arg is not None else None)
    if isinstance(node, A.InList):
        return replace(node, expr=f(node.expr), items=[f(x) for x in node.items])
    if isinstance(node, A.Between):
        return replace(node, expr=f(node.expr), low=f(node.low), high=f(node.high))
    if isinstance(node, A.Like):
        return replace(node, expr=f(node.expr), pattern=f(node.pattern))
    if isinstance(node, A.IsNull):
        return replace(node, expr=f(node.expr))
    if isinstance(node, A.Case):
        return replace(node, base=f(node.base) if node.base is not None else None,
                       whens=[(f(c), f(r)) for c, r in node.whens],
                       default=f(node.default) if node.default is not None else None)
    return node


def contains_agg(node):
    return any(isinstance(n, A.Agg) for n in A.walk(node))


def collect_aggs(node, out):
    for n in A.walk(node):
        if isinstance(n, A.Agg):
            out.append(n)


def expr_text(node):
    """explain 용 사람이 읽는 식 표현."""
    if isinstance(node, A.Literal):
        v = node.value
        if v is None:
            return "NULL"
        if isinstance(v, str):
            return "'" + v.replace("'", "''") + "'"
        return to_text(v)
    if isinstance(node, (A.Column, ColRef)):
        return node.name
    if isinstance(node, A.Star):
        return "*"
    if isinstance(node, A.Unary):
        return f"NOT {expr_text(node.operand)}" if node.op == "NOT" else f"{node.op}{expr_text(node.operand)}"
    if isinstance(node, A.Binary):
        op = {"ISNOT": "IS NOT"}.get(node.op, node.op)
        return f"({expr_text(node.left)} {op} {expr_text(node.right)})"
    if isinstance(node, A.Func):
        return f"{node.name}({', '.join(expr_text(a) for a in node.args)})"
    if isinstance(node, A.Agg):
        inner = "*" if node.arg is None else (("DISTINCT " if node.distinct else "") + expr_text(node.arg))
        return f"{node.name}({inner})"
    if isinstance(node, A.InList):
        return f"{expr_text(node.expr)} {'NOT ' if node.negated else ''}IN ({', '.join(expr_text(i) for i in node.items)})"
    if isinstance(node, A.Between):
        return (f"{expr_text(node.expr)} {'NOT ' if node.negated else ''}BETWEEN "
                f"{expr_text(node.low)} AND {expr_text(node.high)}")
    if isinstance(node, A.Like):
        return f"{expr_text(node.expr)} {'NOT ' if node.negated else ''}LIKE {expr_text(node.pattern)}"
    if isinstance(node, A.IsNull):
        return f"{expr_text(node.expr)} IS {'NOT ' if node.negated else ''}NULL"
    if isinstance(node, A.Case):
        parts = ["CASE"]
        if node.base is not None:
            parts.append(expr_text(node.base))
        for c, r in node.whens:
            parts.append(f"WHEN {expr_text(c)} THEN {expr_text(r)}")
        if node.default is not None:
            parts.append(f"ELSE {expr_text(node.default)}")
        parts.append("END")
        return " ".join(parts)
    return "?"


# ---------------------------------------------------------------- 식 평가

def _cmp_op(op, a, b):
    if a is None or b is None:
        return None
    c = compare(a, b)
    return int({"=": c == 0, "!=": c != 0, "<": c < 0, "<=": c <= 0, ">": c > 0, ">=": c >= 0}[op])


def _and3(l, r):
    if l is False or r is False:
        return 0
    if l is None or r is None:
        return None
    return 1


def _or3(l, r):
    if l is True or r is True:
        return 1
    if l is None or r is None:
        return None
    return 0


def _not3(v):
    return None if v is None else int(not v)


def _arith(op, a, b):
    if a is None or b is None:
        return None
    a, b = to_number(a), to_number(b)
    both_int = isinstance(a, int) and isinstance(b, int)
    if op == "+":
        return a + b if both_int else float(a) + float(b)
    if op == "-":
        return a - b if both_int else float(a) - float(b)
    if op == "*":
        return a * b if both_int else float(a) * float(b)
    if op == "/":
        if b == 0:
            return None
        if both_int:
            q = abs(a) // abs(b)
            return q if (a >= 0) == (b >= 0) else -q
        return float(a) / float(b)
    if op == "%":
        ia, ib = (a, b) if both_int else (int(a), int(b))
        if ib == 0:
            return None
        r = abs(ia) % abs(ib)
        r = r if ia >= 0 else -r
        return r if both_int else float(r)
    raise AssertionError(op)


def _ascii_case(s, upper):
    return "".join((c.upper() if upper else c.lower()) if c.isascii() else c for c in s)


def evaluate(node, row, aggs=None):
    """식을 평가한다. row 는 값 리스트(또는 None), aggs 는 {id(Agg 노드): 값}."""
    t = type(node)
    if t is A.Literal:
        return node.value
    if t is ColRef:
        return None if row is None else row[node.index]
    if t is A.Agg:
        return aggs[id(node)]
    if t is A.Binary:
        op = node.op
        if op == "AND":
            l = truthy(evaluate(node.left, row, aggs))
            if l is False:
                return 0
            return _and3(l, truthy(evaluate(node.right, row, aggs)))
        if op == "OR":
            l = truthy(evaluate(node.left, row, aggs))
            if l is True:
                return 1
            return _or3(l, truthy(evaluate(node.right, row, aggs)))
        a = evaluate(node.left, row, aggs)
        b = evaluate(node.right, row, aggs)
        if op in ("+", "-", "*", "/", "%"):
            return _arith(op, a, b)
        if op == "||":
            if a is None or b is None:
                return None
            return to_text(a) + to_text(b)
        if op in ("IS", "ISNOT"):
            same = (a is None and b is None) or (a is not None and b is not None and compare(a, b) == 0)
            return int(same if op == "IS" else not same)
        return _cmp_op(op, a, b)
    if t is A.Unary:
        v = evaluate(node.operand, row, aggs)
        if node.op == "NOT":
            return _not3(truthy(v))
        if node.op == "-":
            return None if v is None else -to_number(v)
        return v
    if t is A.Func:
        return _call(node, [evaluate(a, row, aggs) for a in node.args])
    if t is A.InList:
        v = evaluate(node.expr, row, aggs)
        if not node.items:
            res = 0
        elif v is None:
            res = None
        else:
            res, has_null = 0, False
            for item in node.items:
                x = evaluate(item, row, aggs)
                if x is None:
                    has_null = True
                elif compare(v, x) == 0:
                    res = 1
                    break
            if res == 0 and has_null:
                res = None
        if node.negated and res is not None:
            res = 1 - res
        return res
    if t is A.Between:
        v = evaluate(node.expr, row, aggs)
        lo = evaluate(node.low, row, aggs)
        hi = evaluate(node.high, row, aggs)
        ge = _cmp_op(">=", v, lo)
        le = _cmp_op("<=", v, hi)
        res = _and3(None if ge is None else bool(ge), None if le is None else bool(le))
        return _not3(None if res is None else bool(res)) if node.negated else res
    if t is A.Like:
        v = evaluate(node.expr, row, aggs)
        p = evaluate(node.pattern, row, aggs)
        if v is None or p is None:
            return None
        res = like(to_text(v), to_text(p))
        return int(not res if node.negated else res)
    if t is A.IsNull:
        v = evaluate(node.expr, row, aggs)
        return int((v is not None) if node.negated else (v is None))
    if t is A.Case:
        if node.base is not None:
            b = evaluate(node.base, row, aggs)
            for cond, res in node.whens:
                c = evaluate(cond, row, aggs)
                if b is not None and c is not None and compare(b, c) == 0:
                    return evaluate(res, row, aggs)
        else:
            for cond, res in node.whens:
                if truthy(evaluate(cond, row, aggs)) is True:
                    return evaluate(res, row, aggs)
        return evaluate(node.default, row, aggs) if node.default is not None else None
    raise SqlError(f"평가할 수 없는 식입니다: {expr_text(node)}", getattr(node, "pos", None))


def _call(node, args):
    name = node.name
    if name in ("UPPER", "LOWER"):
        v = args[0]
        return None if v is None else _ascii_case(to_text(v), name == "UPPER")
    if name == "LENGTH":
        v = args[0]
        return None if v is None else len(to_text(v))
    if name == "ABS":
        v = args[0]
        if v is None:
            return None
        n = abs(to_number(v))
        return float(n) if isinstance(v, str) else n
    if name == "ROUND":
        return sql_round(args[0], args[1] if len(args) > 1 else 0)
    if name in ("COALESCE", "IFNULL"):
        for v in args:
            if v is not None:
                return v
        return None
    if name == "NULLIF":
        a, b = args
        if a is not None and b is not None and compare(a, b) == 0:
            return None
        return a
    if name == "TYPEOF":
        return type_name(args[0])
    if name in ("MIN", "MAX"):
        if any(v is None for v in args):
            return None
        return (min if name == "MIN" else max)(args, key=sort_key)
    raise SqlError(f"알 수 없는 함수 '{name}' 입니다", node.pos)


def compute_agg(node, rows):
    if node.arg is None:  # COUNT(*)
        return len(rows)
    vals = [evaluate(node.arg, r) for r in rows]
    vals = [v for v in vals if v is not None]
    if node.distinct:
        seen, uniq = set(), []
        for v in vals:
            k = sort_key(v)
            if k not in seen:
                seen.add(k)
                uniq.append(v)
        vals = uniq
    name = node.name
    if name == "COUNT":
        return len(vals)
    if name in ("MIN", "MAX"):
        if not vals:
            return None
        return (min if name == "MIN" else max)(vals, key=sort_key)
    nums = [to_number(v) for v in vals]
    if name == "SUM":
        if not nums:
            return None
        if all(isinstance(v, int) for v in nums) and not any(isinstance(v, str) for v in vals):
            return sum(nums)
        return math.fsum(float(v) for v in nums)
    if name == "AVG":
        if not nums:
            return None
        return math.fsum(float(v) for v in nums) / len(nums)
    raise AssertionError(name)


# ---------------------------------------------------------------- 질의 준비(바인딩)

class Prepared:
    """바인딩·검사를 마친 질의."""

    def __init__(self, q, table):
        self.q = q
        self.table = table
        cols = table.columns if table else []
        self.col_index = {c.lower(): i for i, c in enumerate(cols)}
        self.table_names = set()
        if table:
            self.table_names.add(table.name.lower())
            if q.table.alias:
                self.table_names.add(q.table.alias.lower())

        # SELECT 목록: * 펼치기 + 바인딩
        self.out_names, self.out_exprs = [], []
        for rc in q.columns:
            if isinstance(rc.expr, A.Star):
                if not table:
                    raise SqlError("FROM 없이 '*' 를 쓸 수 없습니다", rc.expr.pos)
                for i, c in enumerate(cols):
                    self.out_names.append(c)
                    self.out_exprs.append(ColRef(i, c))
            else:
                self.out_names.append(rc.alias if rc.alias is not None else rc.text)
                self.out_exprs.append(self.bind(rc.expr, None))
        # 별칭 → 바인딩된 식 (WHERE/GROUP BY/HAVING/ORDER BY 에서 사용)
        self.aliases = {}
        idx = 0
        for rc in q.columns:
            if isinstance(rc.expr, A.Star):
                idx += len(cols)
                continue
            if rc.alias is not None and rc.alias.lower() not in self.aliases:
                self.aliases[rc.alias.lower()] = (idx, self.out_exprs[idx])
            idx += 1

        self.where = self.bind(q.where, self.aliases) if q.where is not None else None
        if self.where is not None and contains_agg(self.where):
            raise SqlError("WHERE 절에는 집계 함수를 쓸 수 없습니다 (그룹 조건은 HAVING 에 쓰세요)", q.where.pos)
        self.group_by = [self.bind(g, self.aliases) for g in q.group_by]
        for g, raw in zip(self.group_by, q.group_by):
            if contains_agg(g):
                raise SqlError("GROUP BY 에는 집계 함수를 쓸 수 없습니다", raw.pos)
        self.having = self.bind(q.having, self.aliases) if q.having is not None else None

        # ORDER BY: 위치 번호 / 별칭 / 식
        self.order = []
        for item in q.order_by:
            e = item.expr
            if isinstance(e, A.Literal) and isinstance(e.value, int):
                if not 1 <= e.value <= len(self.out_exprs):
                    raise SqlError(f"ORDER BY 위치 번호 {e.value} 가 범위(1~{len(self.out_exprs)})를 벗어났습니다", e.pos)
                self.order.append(("pos", e.value - 1, item.desc))
            elif isinstance(e, A.Column) and e.table is None and e.name.lower() in self.aliases:
                self.order.append(("pos", self.aliases[e.name.lower()][0], item.desc))
            else:
                self.order.append(("expr", self.bind(e, self.aliases), item.desc))

        # 집계 질의 판정과 검사
        order_exprs = [x[1] for x in self.order if x[0] == "expr"]
        self.is_agg = bool(self.group_by) or self.having is not None or any(
            contains_agg(e) for e in self.out_exprs + order_exprs)
        for e in self.out_exprs + ([self.having] if self.having is not None else []) + order_exprs:
            self._check_nested(e)
            if self.is_agg:
                self._check_grouped(e)
        self.aggs = []
        for e in self.out_exprs + ([self.having] if self.having is not None else []) + order_exprs:
            collect_aggs(e, self.aggs)

    def bind(self, node, aliases):
        def f(n):
            if isinstance(n, A.Column):
                return self.bind_column(n, aliases)
            if isinstance(n, A.Star):
                raise SqlError("'*' 는 SELECT 목록이나 COUNT(*) 에만 쓸 수 있습니다", n.pos)
            return map_children(n, f)
        return f(node)

    def bind_column(self, col, aliases):
        if col.table is not None and col.table.lower() not in self.table_names:
            known = ", ".join(sorted(self.table_names)) or "(없음)"
            raise SqlError(f"알 수 없는 테이블 접두어 '{col.table}' (사용 가능: {known})", col.pos)
        i = self.col_index.get(col.name.lower())
        if i is not None:
            return ColRef(i, self.table.columns[i], col.pos)
        if col.table is None and aliases and col.name.lower() in aliases:
            return aliases[col.name.lower()][1]
        avail = ", ".join(self.table.columns) if self.table else "(FROM 이 없어 컬럼이 없습니다)"
        raise SqlError(f"알 수 없는 컬럼 '{col.name}' (사용 가능: {avail})", col.pos)

    def _check_nested(self, node):
        for n in A.walk(node):
            if isinstance(n, A.Agg) and n.arg is not None and contains_agg(n.arg):
                raise SqlError("집계 함수 안에 집계 함수를 쓸 수 없습니다", n.pos)

    def _check_grouped(self, node):
        if any(node == g for g in self.group_by):
            return
        if isinstance(node, A.Agg):
            return
        if isinstance(node, ColRef):
            hint = "GROUP BY 에 넣거나 집계 함수로 감싸세요"
            raise SqlError(f"컬럼 '{node.name}' 은(는) 집계 질의에서 바로 쓸 수 없습니다 ({hint})", node.pos)
        for c in A.children(node):
            self._check_grouped(c)


def prepare(sql, data_dir="data", registry=None):
    q = parse(sql)
    table = None
    if q.table is not None:
        path = resolve_path(q.table.name, data_dir, registry)
        table = load_csv(path)
        if q.table.alias is None and registry and q.table.name.lower() in registry:
            table.name = q.table.name  # REPL 에서 등록한 이름('t')도 접두어로 쓸 수 있게
    return Prepared(q, table)


# ---------------------------------------------------------------- 실행

def execute(prep):
    q = prep.q
    rows = prep.table.rows if prep.table else [[]]
    if prep.where is not None:
        rows = [r for r in rows if truthy(evaluate(prep.where, r)) is True]

    if prep.is_agg:
        if prep.group_by:
            groups = {}
            for r in rows:
                key = tuple(evaluate(g, r) for g in prep.group_by)
                groups.setdefault(key, []).append(r)
            ordered = sorted(groups.items(), key=lambda kv: tuple(sort_key(v) for v in kv[0]))
            group_rows = [g for _, g in ordered]
        else:
            group_rows = [rows]
        contexts = []
        for g in group_rows:
            aggs = {id(a): compute_agg(a, g) for a in prep.aggs}
            contexts.append((g[0] if g else None, aggs))
        if prep.having is not None:
            contexts = [c for c in contexts if truthy(evaluate(prep.having, c[0], c[1])) is True]
    else:
        contexts = [(r, None) for r in rows]

    out = [(tuple(evaluate(e, ctx[0], ctx[1]) for e in prep.out_exprs), ctx) for ctx in contexts]

    if q.distinct:
        seen, uniq = set(), []
        for vals, ctx in out:
            k = tuple(sort_key(v) for v in vals)
            if k not in seen:
                seen.add(k)
                uniq.append((vals, ctx))
        out = uniq

    if prep.order:
        def key_fn(kind, ref):
            if kind == "pos":
                return lambda item: sort_key(item[0][ref])
            return lambda item: sort_key(evaluate(ref, item[1][0], item[1][1]))
        # 마지막 키부터 안정 정렬을 반복하면 여러 키 정렬이 된다.
        for kind, ref, desc in reversed(prep.order):
            out.sort(key=key_fn(kind, ref), reverse=desc)

    start = q.offset or 0
    end = None if q.limit is None else start + q.limit
    out = out[start:end]
    return Result(list(prep.out_names), [list(vals) for vals, _ in out])


def run(sql, data_dir="data", registry=None):
    """질의 문자열을 실행해 Result 를 돌려준다."""
    return execute(prepare(sql, data_dir, registry))


# ---------------------------------------------------------------- explain

def explain(sql, data_dir="data", registry=None):
    prep = prepare(sql, data_dir, registry)
    q = prep.q
    steps = []  # 바깥(마지막 단계) → 안쪽(스캔)
    if q.limit is not None or q.offset:
        s = "LIMIT " + ("전부" if q.limit is None else str(q.limit))
        if q.offset:
            s += f" OFFSET {q.offset}"
        steps.append(s)
    if prep.order:
        parts = []
        for kind, ref, desc in prep.order:
            name = f"{ref + 1}({prep.out_names[ref]})" if kind == "pos" else expr_text(ref)
            parts.append(f"{name} {'DESC' if desc else 'ASC'}")
        steps.append("정렬: " + ", ".join(parts))
    if q.distinct:
        steps.append("중복 제거 (DISTINCT)")
    steps.append("투영: " + ", ".join(prep.out_names))
    if prep.having is not None:
        steps.append("HAVING: " + expr_text(prep.having))
    if prep.is_agg:
        uniq = []
        for a in prep.aggs:
            t = expr_text(a)
            if t not in uniq:
                uniq.append(t)
        keys = ", ".join(expr_text(g) for g in prep.group_by) or "(전체를 한 그룹으로)"
        steps.append(f"그룹: {keys} / 집계: {', '.join(uniq) or '없음'}")
    if prep.where is not None:
        steps.append("필터: " + expr_text(prep.where))
    if prep.table is not None:
        import os
        steps.append(f"스캔: {os.path.basename(prep.table.path)} ({len(prep.table.rows)}행)")
    else:
        steps.append("스캔: (FROM 없음, 빈 행 1개)")
    lines = []
    for depth, s in enumerate(steps):
        if depth == 0:
            lines.append(s)
        else:
            lines.append("   " * (depth - 1) + "└─ " + s)
    return "\n".join(lines)
