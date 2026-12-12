"""값 → 문자열. write(외부 표기, 문자열 따옴표) / display(사람용)."""
import math
from fractions import Fraction

from .datatypes import NIL, Builtin, Pair, Procedure, Symbol, Unspecified

ESC_OUT = {'"': '\\"', "\\": "\\\\", "\n": "\\n", "\t": "\\t", "\r": "\\r", "\0": "\\0", "\a": "\\a"}


def number_to_string(x):
    t = type(x)
    if t is int:
        return str(x)
    if t is Fraction:
        return "%d/%d" % (x.numerator, x.denominator)
    if math.isnan(x):
        return "+nan.0"
    if math.isinf(x):
        return "+inf.0" if x > 0 else "-inf.0"
    return repr(x)


def _atom(x, write):
    if x is True:
        return "#t"
    if x is False:
        return "#f"
    t = type(x)
    if t is int or t is float or t is Fraction:
        return number_to_string(x)
    if t is str:
        if write:
            return '"' + "".join(ESC_OUT.get(c, c) for c in x) + '"'
        return x
    if t is Symbol:
        return x.name
    if x is NIL:
        return "()"
    if t is Procedure or t is Builtin:
        return repr(x)
    if t is Unspecified:
        return "#<unspecified>"
    return "#<%s>" % t.__name__


def _render(x, write, out, depth):
    if type(x) is not Pair:
        out.append(_atom(x, write))
        return
    if depth > 10000:
        out.append("...")
        return
    out.append("(")
    seen = set()
    first = True
    while type(x) is Pair:
        if id(x) in seen:
            out.append(" ...")
            out.append(")")
            return
        seen.add(id(x))
        if not first:
            out.append(" ")
        first = False
        _render(x.car, write, out, depth + 1)
        x = x.cdr
    if x is not NIL:
        out.append(" . ")
        _render(x, write, out, depth + 1)
    out.append(")")


def to_write(x):
    out = []
    _render(x, True, out, 0)
    return "".join(out)


def to_display(x):
    out = []
    _render(x, False, out, 0)
    return "".join(out)
