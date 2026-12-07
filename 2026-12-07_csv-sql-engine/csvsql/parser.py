"""재귀 하강 파서: 토큰 → Select AST.

연산자 우선순위(낮음 → 높음, SQLite 와 같음):
  OR < AND < NOT < (= == != <> IS IN LIKE BETWEEN) < (< <= > >=) < (+ -) < (* / %) < || < 단항(- +)
"""
from . import ast as A
from .errors import SqlError
from .lexer import tokenize

AGGREGATES = {"COUNT", "SUM", "AVG", "MIN", "MAX"}
# 스칼라 함수: 이름 → (최소 인자 수, 최대 인자 수 또는 None=제한 없음)
SCALAR_FUNCS = {
    "UPPER": (1, 1), "LOWER": (1, 1), "LENGTH": (1, 1), "ABS": (1, 1),
    "ROUND": (1, 2), "COALESCE": (2, None), "IFNULL": (2, 2), "NULLIF": (2, 2),
    "TYPEOF": (1, 1),
}

_EXPR_START_KW = {"NOT", "NULL", "CASE", "TRUE", "FALSE"}


def _describe(tok):
    if tok.kind == "EOF":
        return "입력이 끝났습니다"
    if tok.kind == "STRING":
        return f"'{tok.value}' 문자열 발견"
    return f"'{tok.value}' 발견"


class Parser:
    def __init__(self, sql):
        self.sql = sql
        self.toks = tokenize(sql)
        self.i = 0
        self.last_end = 0

    # ---- 토큰 도우미 ----
    @property
    def tok(self):
        return self.toks[self.i]

    def peek(self, k=1):
        return self.toks[min(self.i + k, len(self.toks) - 1)]

    def advance(self):
        t = self.toks[self.i]
        if t.kind != "EOF":
            self.i += 1
            self.last_end = t.end
        return t

    def accept_kw(self, *names):
        if self.tok.is_kw(*names):
            return self.advance()
        return None

    def accept_op(self, *ops):
        if self.tok.is_op(*ops):
            return self.advance()
        return None

    def expect_kw(self, name, ctx):
        if not self.tok.is_kw(name):
            raise SqlError(f"{ctx} '{name}' 가 필요합니다 ({_describe(self.tok)})", self.tok.pos)
        return self.advance()

    def expect_op(self, op, ctx):
        if not self.tok.is_op(op):
            raise SqlError(f"{ctx} '{op}' 가 필요합니다 ({_describe(self.tok)})", self.tok.pos)
        return self.advance()

    def can_start_expr(self):
        t = self.tok
        if t.kind in ("NUMBER", "STRING", "IDENT"):
            return True
        if t.kind == "KEYWORD":
            return t.value in _EXPR_START_KW
        return t.is_op("(", "-", "+")

    def expr(self, ctx):
        if not self.can_start_expr():
            raise SqlError(f"{ctx}에 식이 필요합니다 ({_describe(self.tok)})", self.tok.pos)
        return self.parse_or()

    # ---- 문장 ----
    def parse_select(self):
        if not self.tok.is_kw("SELECT"):
            raise SqlError(f"질의는 SELECT 로 시작해야 합니다 ({_describe(self.tok)})", self.tok.pos)
        self.advance()
        q = A.Select(columns=[])
        if self.accept_kw("DISTINCT"):
            q.distinct = True
        else:
            self.accept_kw("ALL")
        q.columns.append(self.result_column(first=True))
        while self.accept_op(","):
            q.columns.append(self.result_column(first=False))
        if self.accept_kw("FROM"):
            q.table = self.table_ref()
        if self.accept_kw("WHERE"):
            q.where = self.expr("WHERE 뒤")
        if self.accept_kw("GROUP"):
            self.expect_kw("BY", "GROUP 뒤에")
            q.group_by.append(self.expr("GROUP BY 뒤"))
            while self.accept_op(","):
                q.group_by.append(self.expr("GROUP BY 의 ',' 뒤"))
        if self.accept_kw("HAVING"):
            q.having = self.expr("HAVING 뒤")
        if self.accept_kw("ORDER"):
            self.expect_kw("BY", "ORDER 뒤에")
            q.order_by.append(self.order_item("ORDER BY 뒤"))
            while self.accept_op(","):
                q.order_by.append(self.order_item("ORDER BY 의 ',' 뒤"))
        if self.accept_kw("LIMIT"):
            first = self.int_literal("LIMIT")
            if self.accept_op(","):
                q.offset, q.limit = first, self.int_literal("LIMIT 의 ',' 뒤")
            else:
                q.limit = first
                if self.accept_kw("OFFSET"):
                    q.offset = self.int_literal("OFFSET")
        self.accept_op(";")
        if self.tok.kind != "EOF":
            raise SqlError(f"질의가 끝나야 할 자리에 {_describe(self.tok)}", self.tok.pos)
        return q

    def result_column(self, first):
        ctx = "SELECT 뒤" if first else "SELECT 목록의 ',' 뒤"
        start = self.tok.pos
        if self.tok.is_op("*"):
            t = self.advance()
            return A.ResultColumn(A.Star(pos=t.pos), None, "*")
        if not self.can_start_expr():
            raise SqlError(f"{ctx}에 컬럼 또는 식이 필요합니다 ({_describe(self.tok)})", self.tok.pos)
        e = self.parse_or()
        text = self.sql[start:self.last_end]
        alias = None
        if self.accept_kw("AS"):
            if self.tok.kind in ("IDENT", "STRING"):
                alias = self.advance().value
            else:
                raise SqlError(f"AS 뒤에 별칭이 필요합니다 ({_describe(self.tok)})", self.tok.pos)
        elif self.tok.kind == "IDENT":
            alias = self.advance().value
        return A.ResultColumn(e, alias, text)

    def table_ref(self):
        t = self.tok
        if t.kind == "STRING":
            self.advance()
            name = t.value
        elif t.kind == "IDENT":
            # data/employees.csv 처럼 공백 없이 붙어 있는 토큰은 하나의 경로로 합친다.
            self.advance()
            parts, end = [t.value if not t.quoted else t.value], t.end
            while (self.tok.pos == end and
                   (self.tok.kind in ("IDENT", "NUMBER") or self.tok.is_op(".", "/", "-"))):
                nt = self.advance()
                parts.append(self.sql[nt.pos:nt.end])
                end = nt.end
            name = "".join(parts)
        else:
            raise SqlError(f"FROM 뒤에 테이블(CSV 파일) 이름이 필요합니다 ({_describe(t)})", t.pos)
        alias = None
        if self.accept_kw("AS"):
            if self.tok.kind != "IDENT":
                raise SqlError(f"AS 뒤에 테이블 별칭이 필요합니다 ({_describe(self.tok)})", self.tok.pos)
            alias = self.advance().value
        elif self.tok.kind == "IDENT":
            alias = self.advance().value
        return A.TableRef(name, alias, t.pos)

    def order_item(self, ctx):
        e = self.expr(ctx)
        desc = False
        if self.accept_kw("DESC"):
            desc = True
        else:
            self.accept_kw("ASC")
        return A.OrderItem(e, desc)

    def int_literal(self, ctx):
        t = self.tok
        if t.kind == "NUMBER" and isinstance(t.value, int):
            self.advance()
            return t.value
        raise SqlError(f"{ctx} 뒤에는 0 이상의 정수가 필요합니다 ({_describe(t)})", t.pos)

    # ---- 식 ----
    def parse_or(self):
        left = self.parse_and()
        while self.tok.is_kw("OR"):
            t = self.advance()
            left = A.Binary("OR", left, self.operand("OR 뒤", self.parse_and), t.pos)
        return left

    def parse_and(self):
        left = self.parse_not()
        while self.tok.is_kw("AND"):
            t = self.advance()
            left = A.Binary("AND", left, self.operand("AND 뒤", self.parse_not), t.pos)
        return left

    def parse_not(self):
        if self.tok.is_kw("NOT"):
            t = self.advance()
            return A.Unary("NOT", self.operand("NOT 뒤", self.parse_not), t.pos)
        return self.parse_equality()

    def operand(self, ctx, fn):
        if not self.can_start_expr():
            raise SqlError(f"{ctx}에 식이 필요합니다 ({_describe(self.tok)})", self.tok.pos)
        return fn()

    def parse_equality(self):
        left = self.parse_comparison()
        while True:
            t = self.tok
            if t.is_op("=", "==", "!=", "<>"):
                self.advance()
                op = "=" if t.value in ("=", "==") else "!="
                left = A.Binary(op, left, self.operand(f"'{t.value}' 뒤", self.parse_comparison), t.pos)
                continue
            if t.is_kw("IS"):
                self.advance()
                neg = bool(self.accept_kw("NOT"))
                if self.accept_kw("NULL"):
                    left = A.IsNull(left, neg, t.pos)
                else:
                    right = self.operand("IS 뒤", self.parse_comparison)
                    left = A.Binary("ISNOT" if neg else "IS", left, right, t.pos)
                continue
            neg = False
            if t.is_kw("NOT") and self.peek().is_kw("IN", "LIKE", "BETWEEN"):
                self.advance()
                neg = True
                t = self.tok
            if t.is_kw("IN"):
                self.advance()
                self.expect_op("(", "IN 뒤에")
                items = []
                if not self.tok.is_op(")"):
                    items.append(self.expr("IN 목록"))
                    while self.accept_op(","):
                        items.append(self.expr("IN 목록의 ',' 뒤"))
                self.expect_op(")", "IN 목록 끝에")
                left = A.InList(left, items, neg, t.pos)
                continue
            if t.is_kw("LIKE"):
                self.advance()
                left = A.Like(left, self.operand("LIKE 뒤", self.parse_comparison), neg, t.pos)
                continue
            if t.is_kw("BETWEEN"):
                self.advance()
                low = self.operand("BETWEEN 뒤", self.parse_comparison)
                self.expect_kw("AND", "BETWEEN 의 하한 뒤에")
                high = self.operand("BETWEEN ... AND 뒤", self.parse_comparison)
                left = A.Between(left, low, high, neg, t.pos)
                continue
            return left

    def parse_comparison(self):
        left = self.parse_additive()
        while self.tok.is_op("<", "<=", ">", ">="):
            t = self.advance()
            left = A.Binary(t.value, left, self.operand(f"'{t.value}' 뒤", self.parse_additive), t.pos)
        return left

    def parse_additive(self):
        left = self.parse_multiplicative()
        while self.tok.is_op("+", "-"):
            t = self.advance()
            left = A.Binary(t.value, left, self.operand(f"'{t.value}' 뒤", self.parse_multiplicative), t.pos)
        return left

    def parse_multiplicative(self):
        left = self.parse_concat()
        while self.tok.is_op("*", "/", "%"):
            t = self.advance()
            left = A.Binary(t.value, left, self.operand(f"'{t.value}' 뒤", self.parse_concat), t.pos)
        return left

    def parse_concat(self):
        left = self.parse_unary()
        while self.tok.is_op("||"):
            t = self.advance()
            left = A.Binary("||", left, self.operand("'||' 뒤", self.parse_unary), t.pos)
        return left

    def parse_unary(self):
        if self.tok.is_op("-", "+"):
            t = self.advance()
            operand = self.operand(f"단항 '{t.value}' 뒤", self.parse_unary)
            if t.value == "-" and isinstance(operand, A.Literal) and isinstance(operand.value, (int, float)) \
                    and not isinstance(operand.value, bool):
                return A.Literal(-operand.value, t.pos)
            return A.Unary(t.value, operand, t.pos)
        return self.parse_primary()

    def parse_primary(self):
        t = self.tok
        if t.kind == "NUMBER" or t.kind == "STRING":
            self.advance()
            return A.Literal(t.value, t.pos)
        if t.is_kw("NULL"):
            self.advance()
            return A.Literal(None, t.pos)
        if t.is_kw("TRUE", "FALSE"):
            self.advance()
            return A.Literal(1 if t.value == "TRUE" else 0, t.pos)
        if t.is_op("("):
            self.advance()
            e = self.expr("'(' 뒤")
            self.expect_op(")", "식 끝에 닫는 괄호")
            return e
        if t.is_kw("CASE"):
            return self.parse_case()
        if t.kind == "IDENT":
            self.advance()
            if self.tok.is_op("(") and not t.quoted:
                return self.parse_call(t)
            if self.tok.is_op("."):
                self.advance()
                if self.tok.kind != "IDENT":
                    raise SqlError(f"'.' 뒤에 컬럼 이름이 필요합니다 ({_describe(self.tok)})", self.tok.pos)
                c = self.advance()
                return A.Column(c.value, t.value, t.pos)
            return A.Column(t.value, None, t.pos)
        raise SqlError(f"식이 필요합니다 ({_describe(t)})", t.pos)

    def parse_case(self):
        t = self.advance()
        base = None
        if not self.tok.is_kw("WHEN"):
            base = self.expr("CASE 뒤")
        whens = []
        while self.accept_kw("WHEN"):
            cond = self.expr("WHEN 뒤")
            self.expect_kw("THEN", "WHEN 조건 뒤에")
            whens.append((cond, self.expr("THEN 뒤")))
        if not whens:
            raise SqlError(f"CASE 에는 WHEN 이 하나 이상 필요합니다 ({_describe(self.tok)})", self.tok.pos)
        default = None
        if self.accept_kw("ELSE"):
            default = self.expr("ELSE 뒤")
        self.expect_kw("END", "CASE 끝에")
        return A.Case(base, whens, default, t.pos)

    def parse_call(self, name_tok):
        name = name_tok.value.upper()
        self.advance()  # '('
        if name in AGGREGATES:
            distinct = bool(self.accept_kw("DISTINCT"))
            if not distinct:
                self.accept_kw("ALL")
            if name == "COUNT" and not distinct and self.tok.is_op("*"):
                self.advance()
                self.expect_op(")", "COUNT(* 뒤에")
                return A.Agg("COUNT", None, False, name_tok.pos)
            args = [self.expr(f"{name}( 안")]
            while self.accept_op(","):
                args.append(self.expr(f"{name} 인자의 ',' 뒤"))
            self.expect_op(")", f"{name} 인자 끝에")
            if len(args) == 1:
                return A.Agg(name, args[0], distinct, name_tok.pos)
            if name in ("MIN", "MAX") and not distinct:
                return A.Func(name, args, name_tok.pos)  # 스칼라 MIN/MAX(a, b, ...)
            raise SqlError(f"집계 함수 {name} 은(는) 인자를 하나만 받습니다", name_tok.pos)
        if name not in SCALAR_FUNCS:
            known = ", ".join(sorted(AGGREGATES | set(SCALAR_FUNCS)))
            raise SqlError(f"알 수 없는 함수 '{name_tok.value}' 입니다 (사용 가능: {known})", name_tok.pos)
        args = []
        if not self.tok.is_op(")"):
            args.append(self.expr(f"{name}( 안"))
            while self.accept_op(","):
                args.append(self.expr(f"{name} 인자의 ',' 뒤"))
        self.expect_op(")", f"{name} 인자 끝에")
        lo, hi = SCALAR_FUNCS[name]
        if len(args) < lo or (hi is not None and len(args) > hi):
            want = f"{lo}개" if lo == hi else (f"{lo}~{hi}개" if hi else f"{lo}개 이상")
            raise SqlError(f"함수 {name} 의 인자 수가 맞지 않습니다 ({want} 필요, {len(args)}개 받음)", name_tok.pos)
        return A.Func(name, args, name_tok.pos)


def parse(sql):
    return Parser(sql).parse_select()
