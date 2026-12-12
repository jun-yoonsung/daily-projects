"""리더: 소스 텍스트 → S-식(Pair/Symbol/숫자/문자열/불리언). 위치(줄:열)를 추적한다."""
import re
from fractions import Fraction

from .datatypes import NIL, Pair, ReadError, Symbol, norm

DELIMS = set("()'`,\";") | set(" \t\r\n\f\v")

INT_RE = re.compile(r"[+-]?\d+\Z")
RAT_RE = re.compile(r"([+-]?\d+)/(\d+)\Z")
FLOAT_RE = re.compile(r"[+-]?(\d+\.\d*|\.\d+|\d+)([eE][+-]?\d+)?\Z")

QUOTES = {"'": "quote", "`": "quasiquote", ",": "unquote", ",@": "unquote-splicing"}
QUOTE_CHARS = {"quote": "'", "quasiquote": "`", "unquote": ",", "unquote-splicing": ",@"}

ESCAPES = {'"': '"', "\\": "\\", "n": "\n", "t": "\t", "r": "\r", "0": "\0", "a": "\a"}


def parse_number(text):
    """숫자 표기면 값을, 아니면 None."""
    if INT_RE.match(text):
        return int(text)
    m = RAT_RE.match(text)
    if m:
        den = int(m.group(2))
        if den == 0:
            return ZeroDivisionError
        return norm(Fraction(int(m.group(1)), den))
    if FLOAT_RE.match(text):
        return float(text)
    if text in ("+inf.0", "-inf.0", "+nan.0", "-nan.0"):
        return float(text[:-2])
    return None


class Token:
    __slots__ = ("kind", "value", "line", "col")

    def __init__(self, kind, value, line, col):
        self.kind = kind
        self.value = value
        self.line = line
        self.col = col


def tokenize(text):
    tokens = []
    i, n = 0, len(text)
    line, col = 1, 1

    def advance(k=1):
        nonlocal i, line, col
        for _ in range(k):
            if text[i] == "\n":
                line += 1
                col = 1
            else:
                col += 1
            i += 1

    while i < n:
        c = text[i]
        if c in " \t\r\n\f\v":
            advance()
        elif c == ";":
            while i < n and text[i] != "\n":
                advance()
        elif c in "()":
            tokens.append(Token(c, c, line, col))
            advance()
        elif c == "[" or c == "]":
            raise ReadError("대괄호 '%s' 는 지원하지 않습니다. 소괄호를 쓰세요" % c, line, col)
        elif c in "'`":
            tokens.append(Token("quote", QUOTES[c], line, col))
            advance()
        elif c == ",":
            if i + 1 < n and text[i + 1] == "@":
                tokens.append(Token("quote", QUOTES[",@"], line, col))
                advance(2)
            else:
                tokens.append(Token("quote", QUOTES[","], line, col))
                advance()
        elif c == '"':
            sl, sc = line, col
            advance()
            buf = []
            while True:
                if i >= n:
                    raise ReadError("끝나지 않은 문자열 (\" 로 닫아야 합니다)", sl, sc, incomplete=True)
                ch = text[i]
                if ch == '"':
                    advance()
                    break
                if ch == "\\":
                    if i + 1 >= n:
                        raise ReadError("끝나지 않은 문자열 (\" 로 닫아야 합니다)", sl, sc, incomplete=True)
                    esc = text[i + 1]
                    if esc not in ESCAPES:
                        raise ReadError("알 수 없는 이스케이프 '\\%s'" % esc, line, col)
                    buf.append(ESCAPES[esc])
                    advance(2)
                else:
                    buf.append(ch)
                    advance()
            tokens.append(Token("str", "".join(buf), sl, sc))
        else:
            sl, sc = line, col
            start = i
            while i < n and text[i] not in DELIMS and text[i] not in "[]":
                advance()
            tokens.append(Token("atom", text[start:i], sl, sc))
    return tokens, (line, col)


def parse_atom(tok):
    text = tok.value
    if text == ".":
        return Token  # 표식: 점
    if text.startswith("#"):
        low = text.lower()
        if low in ("#t", "#true"):
            return True
        if low in ("#f", "#false"):
            return False
        raise ReadError("알 수 없는 # 표기 '%s'" % text, tok.line, tok.col)
    num = parse_number(text)
    if num is ZeroDivisionError:
        raise ReadError("분모가 0 인 유리수 '%s'" % text, tok.line, tok.col)
    if num is not None:
        return num
    return Symbol(text)


class Reader:
    def __init__(self, text):
        self.tokens, self.eof = tokenize(text)
        self.i = 0

    def at_end(self):
        return self.i >= len(self.tokens)

    def read(self):
        tok = self.tokens[self.i]
        self.i += 1
        if tok.kind == "(":
            return self.read_list(tok)
        if tok.kind == ")":
            raise ReadError("짝이 맞지 않는 ')'", tok.line, tok.col)
        if tok.kind == "quote":
            if self.at_end():
                raise ReadError("인용(%s) 뒤에 값이 필요합니다" % QUOTE_CHARS[tok.value],
                                self.eof[0], self.eof[1], incomplete=True)
            nxt = self.tokens[self.i]
            if nxt.kind == ")":
                raise ReadError("인용(%s) 뒤에 값이 필요합니다" % QUOTE_CHARS[tok.value], nxt.line, nxt.col)
            pos = (tok.line, tok.col)
            datum = self.read()
            return Pair(Symbol(tok.value), Pair(datum, NIL), pos)
        if tok.kind == "str":
            return tok.value
        val = parse_atom(tok)
        if val is Token:
            raise ReadError("리스트 밖의 점(.)", tok.line, tok.col)
        return val

    def read_list(self, open_tok):
        items = []
        tail = NIL
        pos = (open_tok.line, open_tok.col)
        while True:
            if self.at_end():
                raise ReadError("닫히지 않은 괄호 '(' (%d:%d 에서 시작)" % pos,
                                self.eof[0], self.eof[1], incomplete=True)
            tok = self.tokens[self.i]
            if tok.kind == ")":
                self.i += 1
                break
            if tok.kind == "atom" and tok.value == ".":
                if not items:
                    raise ReadError("점(.) 앞에 값이 필요합니다", tok.line, tok.col)
                self.i += 1
                if self.at_end():
                    raise ReadError("닫히지 않은 괄호 '(' (%d:%d 에서 시작)" % pos,
                                    self.eof[0], self.eof[1], incomplete=True)
                if self.tokens[self.i].kind == ")":
                    t = self.tokens[self.i]
                    raise ReadError("점(.) 뒤에 값이 하나 필요합니다", t.line, t.col)
                tail = self.read_datum()
                if self.at_end():
                    raise ReadError("닫히지 않은 괄호 '(' (%d:%d 에서 시작)" % pos,
                                    self.eof[0], self.eof[1], incomplete=True)
                t = self.tokens[self.i]
                if t.kind != ")":
                    raise ReadError("점(.) 뒤에는 값이 하나만 올 수 있습니다", t.line, t.col)
                self.i += 1
                break
            items.append(self.read_datum())
        result = tail
        for k in range(len(items) - 1, -1, -1):
            result = Pair(items[k], result)
        if type(result) is Pair:
            result.pos = pos
        return result

    def read_datum(self):
        return self.read()


def read_all(text):
    """텍스트의 모든 최상위 식을 읽는다."""
    r = Reader(text)
    out = []
    while not r.at_end():
        out.append(r.read_datum())
    return out


def is_complete(text):
    """REPL 용: 입력이 아직 덜 끝났으면 False. 다른 읽기 오류는 그대로 던진다."""
    try:
        read_all(text)
        return True
    except ReadError as e:
        if e.incomplete:
            return False
        raise
