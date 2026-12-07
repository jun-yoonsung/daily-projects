"""토크나이저: SQL 문자열을 토큰 목록으로 나눈다."""
from dataclasses import dataclass

from .errors import SqlError

KEYWORDS = {
    "SELECT", "DISTINCT", "ALL", "FROM", "WHERE", "GROUP", "BY", "HAVING", "ORDER",
    "ASC", "DESC", "LIMIT", "OFFSET", "AS", "AND", "OR", "NOT", "IS", "NULL", "IN",
    "BETWEEN", "LIKE", "CASE", "WHEN", "THEN", "ELSE", "END", "TRUE", "FALSE",
}

# 긴 연산자부터 검사해야 '<=' 가 '<' '=' 로 쪼개지지 않는다.
OPERATORS = ["||", "<=", ">=", "==", "!=", "<>", "<", ">", "=", "+", "-", "*", "/", "%",
             "(", ")", ",", ".", ";"]


@dataclass
class Token:
    kind: str      # NUMBER, STRING, IDENT, KEYWORD, OP, EOF
    value: object  # NUMBER: int/float, STRING/IDENT: str, KEYWORD: 대문자 str, OP: str
    pos: int       # 시작 위치(0부터)
    end: int       # 끝 위치(다음 문자 인덱스)
    quoted: bool = False  # 따옴표로 감싼 식별자인지

    def is_kw(self, *names):
        return self.kind == "KEYWORD" and self.value in names

    def is_op(self, *ops):
        return self.kind == "OP" and self.value in ops


def _is_ident_start(ch):
    return ch.isalpha() or ch == "_"


def _is_ident_char(ch):
    return ch.isalnum() or ch == "_"


def tokenize(sql):
    tokens = []
    i, n = 0, len(sql)
    while i < n:
        ch = sql[i]
        if ch.isspace():
            i += 1
            continue
        # 주석
        if sql.startswith("--", i):
            j = sql.find("\n", i)
            i = n if j < 0 else j + 1
            continue
        if sql.startswith("/*", i):
            j = sql.find("*/", i + 2)
            if j < 0:
                raise SqlError("닫히지 않은 주석입니다 ('*/' 가 없습니다)", i)
            i = j + 2
            continue
        # 수
        if ch.isdigit() or (ch == "." and i + 1 < n and sql[i + 1].isdigit()):
            j = i
            while j < n and sql[j].isdigit():
                j += 1
            is_float = False
            if j < n and sql[j] == ".":
                is_float = True
                j += 1
                while j < n and sql[j].isdigit():
                    j += 1
            if j < n and sql[j] in "eE":
                k = j + 1
                if k < n and sql[k] in "+-":
                    k += 1
                if k < n and sql[k].isdigit():
                    is_float = True
                    j = k
                    while j < n and sql[j].isdigit():
                        j += 1
            if j < n and _is_ident_start(sql[j]):
                raise SqlError(f"잘못된 수 표기입니다: '{sql[i:j + 1]}'", i)
            text = sql[i:j]
            tokens.append(Token("NUMBER", float(text) if is_float else int(text), i, j))
            i = j
            continue
        # 문자열 '...' ('' 는 따옴표 하나)
        if ch == "'":
            buf, j = [], i + 1
            while True:
                if j >= n:
                    raise SqlError("닫히지 않은 문자열입니다 (작은따옴표 ' 가 없습니다)", i)
                if sql[j] == "'":
                    if j + 1 < n and sql[j + 1] == "'":
                        buf.append("'")
                        j += 2
                        continue
                    break
                buf.append(sql[j])
                j += 1
            tokens.append(Token("STRING", "".join(buf), i, j + 1))
            i = j + 1
            continue
        # 따옴표 식별자 "..." 또는 `...`
        if ch in "\"`":
            quote, buf, j = ch, [], i + 1
            while True:
                if j >= n:
                    raise SqlError(f"닫히지 않은 식별자입니다 ({quote} 가 없습니다)", i)
                if sql[j] == quote:
                    if j + 1 < n and sql[j + 1] == quote:
                        buf.append(quote)
                        j += 2
                        continue
                    break
                buf.append(sql[j])
                j += 1
            if not buf:
                raise SqlError("빈 식별자는 쓸 수 없습니다", i)
            tokens.append(Token("IDENT", "".join(buf), i, j + 1, quoted=True))
            i = j + 1
            continue
        # 식별자 / 키워드
        if _is_ident_start(ch):
            j = i
            while j < n and _is_ident_char(sql[j]):
                j += 1
            word = sql[i:j]
            if word.upper() in KEYWORDS:
                tokens.append(Token("KEYWORD", word.upper(), i, j))
            else:
                tokens.append(Token("IDENT", word, i, j))
            i = j
            continue
        # 연산자
        for op in OPERATORS:
            if sql.startswith(op, i):
                tokens.append(Token("OP", op, i, i + len(op)))
                i += len(op)
                break
        else:
            raise SqlError(f"알 수 없는 문자 '{ch}' 입니다", i)
    tokens.append(Token("EOF", None, n, n))
    return tokens
