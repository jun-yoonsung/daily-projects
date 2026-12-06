"""토크나이저와 재귀 하강 파서.

문법 (우선순위 낮은 것부터):
    expr    := term (('+' | '-') term)*
    term    := unary (('*' | '/') unary | <암묵적 곱> power)*
    unary   := ('+' | '-') unary | power
    power   := atom ('^' unary)?          # 오른쪽 결합, 2^-x 허용
    atom    := NUMBER | IDENT | FUNC '(' expr ')' | '(' expr ')'

암묵적 곱: 앞 피연산자 바로 뒤에 수 · 이름 · '(' 가 오면 곱셈으로 본다 (2x, 3(x+1), (x+1)(x-1)).
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from .expr import (CONSTANTS, FUNCTIONS, Add, Const, Div, Expr, Func, Mul, Neg, Num, Pow, Sub,
                   SymError, Var, num)

_NUMBER = re.compile(r"(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?")
_IDENT = re.compile(r"[A-Za-z_][A-Za-z_0-9]*")


@dataclass
class Token:
    kind: str  # NUM, IDENT, OP, LPAREN, RPAREN, END
    text: str
    pos: int


def tokenize(src: str) -> list[Token]:
    tokens: list[Token] = []
    i = 0
    while i < len(src):
        ch = src[i]
        if ch.isspace():
            i += 1
            continue
        m = _NUMBER.match(src, i)
        if m and (ch.isdigit() or (ch == "." and m.group(0) != ".")):
            tokens.append(Token("NUM", m.group(0), i))
            i = m.end()
            continue
        m = _IDENT.match(src, i)
        if m:
            tokens.append(Token("IDENT", m.group(0), i))
            i = m.end()
            continue
        if ch in "+-*/^":
            tokens.append(Token("OP", ch, i))
        elif ch == "(":
            tokens.append(Token("LPAREN", ch, i))
        elif ch == ")":
            tokens.append(Token("RPAREN", ch, i))
        else:
            raise SymError(f"알 수 없는 문자 '{ch}' 입니다", i)
        i += 1
    tokens.append(Token("END", "", len(src)))
    return tokens


class _Parser:
    def __init__(self, src: str):
        self.src = src
        self.tokens = tokenize(src)
        self.i = 0

    @property
    def tok(self) -> Token:
        return self.tokens[self.i]

    def advance(self) -> Token:
        t = self.tokens[self.i]
        self.i += 1
        return t

    def parse(self) -> Expr:
        if self.tok.kind == "END":
            raise SymError("식이 비어 있습니다", 0)
        e = self.expr()
        t = self.tok
        if t.kind == "RPAREN":
            raise SymError("닫는 괄호 ')' 의 짝이 되는 여는 괄호가 없습니다", t.pos)
        if t.kind != "END":
            raise SymError(f"예상하지 못한 '{t.text}' 입니다", t.pos)
        return e

    def expr(self) -> Expr:
        left = self.term()
        while self.tok.kind == "OP" and self.tok.text in "+-":
            op = self.advance().text
            right = self.term()
            left = Add(left, right) if op == "+" else Sub(left, right)
        return left

    def term(self) -> Expr:
        left = self.unary()
        while True:
            t = self.tok
            if t.kind == "OP" and t.text in "*/":
                self.advance()
                right = self.unary()
                left = Mul(left, right) if t.text == "*" else Div(left, right)
            elif t.kind in ("NUM", "IDENT", "LPAREN"):
                left = Mul(left, self.power())  # 암묵적 곱
            else:
                return left

    def unary(self) -> Expr:
        t = self.tok
        if t.kind == "OP" and t.text in "+-":
            self.advance()
            operand = self.unary()
            return Neg(operand) if t.text == "-" else operand
        return self.power()

    def power(self) -> Expr:
        base = self.atom()
        if self.tok.kind == "OP" and self.tok.text == "^":
            self.advance()
            return Pow(base, self.unary())
        return base

    def atom(self) -> Expr:
        t = self.tok
        if t.kind == "NUM":
            self.advance()
            return num(float(t.text)) if any(c in t.text for c in ".eE") else Num(int(t.text))
        if t.kind == "IDENT":
            self.advance()
            name = t.text
            if name in FUNCTIONS:
                if self.tok.kind != "LPAREN":
                    raise SymError(f"함수 {name} 뒤에는 괄호가 필요합니다 (예: {name}(x))", self.tok.pos)
                self.advance()
                arg = self.expr()
                self.expect_rparen(t.pos)
                return Func(name, arg)
            if self.tok.kind == "LPAREN":
                raise SymError(
                    f"알 수 없는 함수 '{name}' 입니다 (지원: {', '.join(FUNCTIONS)})", t.pos)
            if name in CONSTANTS:
                return Const(name)
            return Var(name)
        if t.kind == "LPAREN":
            self.advance()
            inner = self.expr()
            self.expect_rparen(t.pos)
            return inner
        if t.kind == "END":
            raise SymError("식이 예상보다 일찍 끝났습니다", t.pos)
        if t.kind == "RPAREN":
            raise SymError("괄호 안이 비어 있거나 피연산자가 빠졌습니다", t.pos)
        raise SymError(f"'{t.text}' 앞에 피연산자가 빠졌습니다", t.pos)

    def expect_rparen(self, open_pos: int) -> None:
        if self.tok.kind == "RPAREN":
            self.advance()
            return
        if self.tok.kind == "END":
            raise SymError(f"위치 {open_pos} 의 여는 괄호 '(' 가 닫히지 않았습니다", self.tok.pos)
        raise SymError(f"')' 가 필요한데 '{self.tok.text}' 가 왔습니다", self.tok.pos)


def parse(src: str) -> Expr:
    """문자열을 식 트리로 파싱한다. 실패하면 위치가 담긴 SymError."""
    return _Parser(src).parse()
