"""내장 함수: 산술·비교·술어·리스트·문자열·출력·오류."""
import math
from fractions import Fraction

from .datatypes import (NIL, Builtin, Pair, Procedure, SchemeError, Symbol, is_number,
                        list_to_py, norm, py_to_list, UNSPECIFIED)
from .printer import number_to_string, to_display, to_write
from .reader import parse_number


# ---------- 타입 검사 도우미 ----------

def _num(who, x):
    if not is_number(x):
        raise SchemeError("%s: 수가 필요하지만 %s 를 받았습니다" % (who, to_write(x)))
    return x


def _int(who, x):
    if type(x) is int:
        return x
    if type(x) is float and x.is_integer():
        return x
    raise SchemeError("%s: 정수가 필요하지만 %s 를 받았습니다" % (who, to_write(x)))


def _pair(who, x):
    if type(x) is not Pair:
        raise SchemeError("%s: 쌍(pair)이 필요하지만 %s 를 받았습니다" % (who, to_write(x)))
    return x


def _str(who, x):
    if type(x) is not str:
        raise SchemeError("%s: 문자열이 필요하지만 %s 를 받았습니다" % (who, to_write(x)))
    return x


def _proc(who, x):
    if type(x) not in (Procedure, Builtin):
        raise SchemeError("%s: 프로시저가 필요하지만 %s 를 받았습니다" % (who, to_write(x)))
    return x


def _inexact_any(xs):
    return any(type(x) is float for x in xs)


# ---------- 산술 ----------

def add(*xs):
    if len(xs) == 2:
        a, b = xs
        if type(a) is int and type(b) is int:
            return a + b
    total = 0
    for x in xs:
        total += _num("+", x)
    return norm(total)


def mul(*xs):
    total = 1
    for x in xs:
        total *= _num("*", x)
    return norm(total)


def sub(first, *rest):
    if len(rest) == 1 and type(first) is int and type(rest[0]) is int:
        return first - rest[0]
    _num("-", first)
    if not rest:
        return norm(-first)
    total = first
    for x in rest:
        total -= _num("-", x)
    return norm(total)


def _div2(a, b):
    if type(a) is float or type(b) is float:
        if b == 0:
            raise SchemeError("/: 0으로 나눌 수 없습니다")
        return a / b
    if b == 0:
        raise SchemeError("/: 0으로 나눌 수 없습니다")
    return norm(Fraction(a) / Fraction(b))


def div(first, *rest):
    _num("/", first)
    if not rest:
        return _div2(1, first)
    total = first
    for x in rest:
        total = _div2(total, _num("/", x))
    return total


def _intdiv_args(who, a, b):
    _int(who, a)
    _int(who, b)
    if b == 0:
        raise SchemeError("%s: 0으로 나눌 수 없습니다" % who)
    return a, b


def quotient(a, b):
    a, b = _intdiv_args("quotient", a, b)
    q = abs(a) // abs(b)
    if (a < 0) != (b < 0):
        q = -q
    return float(q) if type(a) is float or type(b) is float else int(q)


def remainder(a, b):
    a, b = _intdiv_args("remainder", a, b)
    return a - b * quotient(a, b)


def modulo(a, b):
    a, b = _intdiv_args("modulo", a, b)
    return a % b


def _compare(who, op):
    def fn(*xs):
        if len(xs) == 2:
            a, b = xs
            if type(a) is int and type(b) is int:
                return op(a, b)
        for x in xs:
            _num(who, x)
        for i in range(len(xs) - 1):
            if not op(xs[i], xs[i + 1]):
                return False
        return True
    return fn


def expt(a, b):
    _num("expt", a)
    _num("expt", b)
    if type(a) is not float and type(b) is int:
        if a == 0 and b < 0:
            raise SchemeError("expt: 0 의 음수 거듭제곱은 정의되지 않습니다")
        return norm(Fraction(a) ** b)
    if type(b) is Fraction and type(a) is not float:
        b = float(b)
    try:
        r = float(a) ** float(b)
    except ZeroDivisionError:
        raise SchemeError("expt: 0 의 음수 거듭제곱은 정의되지 않습니다")
    if type(r) is complex:
        raise SchemeError("expt: 복소수 결과는 지원하지 않습니다")
    return r


def _isqrt_exact(n):
    if n < 0:
        return None
    r = math.isqrt(n)
    return r if r * r == n else None


def sqrt(x):
    _num("sqrt", x)
    if x < 0:
        raise SchemeError("sqrt: 음수의 제곱근(복소수)은 지원하지 않습니다")
    if type(x) is int:
        r = _isqrt_exact(x)
        if r is not None:
            return r
    elif type(x) is Fraction:
        a, b = _isqrt_exact(x.numerator), _isqrt_exact(x.denominator)
        if a is not None and b is not None:
            return norm(Fraction(a, b))
    return math.sqrt(x)


def _rounder(who, fn):
    def r(x):
        _num(who, x)
        if type(x) is float:
            if math.isinf(x) or math.isnan(x):
                return x
            return float(fn(x))
        return int(fn(x))
    return r


def exact(x):
    _num("exact", x)
    if type(x) is float:
        if math.isinf(x) or math.isnan(x):
            raise SchemeError("exact: %s 는 정확수로 바꿀 수 없습니다" % number_to_string(x))
        return norm(Fraction(x))
    return x


def inexact(x):
    _num("inexact", x)
    return float(x)


def num_min(*xs):
    for x in xs:
        _num("min", x)
    r = min(xs)
    return float(r) if _inexact_any(xs) else r


def num_max(*xs):
    for x in xs:
        _num("max", x)
    r = max(xs)
    return float(r) if _inexact_any(xs) else r


def number_to_str(x, radix=10):
    _num("number->string", x)
    if radix != 10:
        if type(x) is not int or radix not in (2, 8, 16):
            raise SchemeError("number->string: 진법은 정수에 대해 2, 8, 10, 16 만 지원합니다")
        digits = {2: "b", 8: "o", 16: "x"}[radix]
        return format(x, digits)
    return number_to_string(x)


def string_to_number(s):
    _str("string->number", s)
    n = parse_number(s.strip())
    if n is None or n is ZeroDivisionError:
        return False
    return n


# ---------- 동등성 ----------

def eqv(a, b):
    if a is b:
        return True
    ta = type(a)
    if ta is not type(b):
        return False
    if ta is int or ta is float or ta is Fraction:
        return a == b
    if ta is str:
        return a == b and len(a) == 0
    return False


def equal(a, b):
    while True:
        if eqv(a, b):
            return True
        ta = type(a)
        if ta is not type(b):
            return False
        if ta is str:
            return a == b
        if ta is Pair:
            if not equal(a.car, b.car):
                return False
            a, b = a.cdr, b.cdr
            continue
        return False


# ---------- 리스트 ----------

def is_list(x):
    slow = x
    while True:
        if x is NIL:
            return True
        if type(x) is not Pair:
            return False
        x = x.cdr
        if x is NIL:
            return True
        if type(x) is not Pair:
            return False
        x = x.cdr
        slow = slow.cdr
        if x is slow:
            return False


def length(x):
    if not is_list(x):
        raise SchemeError("length: 진짜 리스트가 필요하지만 %s 를 받았습니다" % to_write(x))
    n = 0
    while x is not NIL:
        n += 1
        x = x.cdr
    return n


def append(*xs):
    if not xs:
        return NIL
    result = xs[-1]
    for lst in reversed(xs[:-1]):
        result = py_to_list(list_to_py(lst, "append"), result)
    return result


def reverse(x):
    result = NIL
    for item in list_to_py(x, "reverse"):
        result = Pair(item, result)
    return result


def list_tail(x, k):
    _int("list-tail", k)
    for _ in range(int(k)):
        if type(x) is not Pair:
            raise SchemeError("list-tail: 인덱스 %s 가 리스트 길이를 넘습니다" % k)
        x = x.cdr
    return x


def list_ref(x, k):
    _int("list-ref", k)
    if k < 0:
        raise SchemeError("list-ref: 인덱스는 0 이상이어야 합니다")
    t = list_tail(x, k)
    if type(t) is not Pair:
        raise SchemeError("list-ref: 인덱스 %s 가 리스트 길이를 넘습니다" % k)
    return t.car


def _mem(who, test):
    def fn(item, lst):
        x = lst
        while type(x) is Pair:
            if test(item, x.car):
                return x
            x = x.cdr
        return False
    return fn


def _ass(who, test):
    def fn(key, alist):
        x = alist
        while type(x) is Pair:
            entry = x.car
            if type(entry) is not Pair:
                raise SchemeError("%s: 연관 리스트의 원소는 쌍이어야 합니다 (%s)" % (who, to_write(entry)))
            if test(key, entry.car):
                return entry
            x = x.cdr
        return False
    return fn


def _cxr(path):
    name = "c%sr" % path

    def fn(x):
        for c in reversed(path):
            _pair(name, x)
            x = x.car if c == "a" else x.cdr
        return x
    return name, fn


def set_car(p, v):
    _pair("set-car!", p).car = v
    return UNSPECIFIED


def set_cdr(p, v):
    _pair("set-cdr!", p).cdr = v
    return UNSPECIFIED


# ---------- 고차 함수 (인터프리터 필요) ----------

def p_map(it, f, *lists):
    _proc("map", f)
    pys = [list_to_py(l, "map") for l in lists]
    n = min(len(p) for p in pys)
    return py_to_list([it.apply(f, [p[i] for p in pys]) for i in range(n)])


def p_for_each(it, f, *lists):
    _proc("for-each", f)
    pys = [list_to_py(l, "for-each") for l in lists]
    n = min(len(p) for p in pys)
    for i in range(n):
        it.apply(f, [p[i] for p in pys])
    return UNSPECIFIED


def p_filter(it, pred, lst):
    _proc("filter", pred)
    return py_to_list([x for x in list_to_py(lst, "filter") if it.apply(pred, [x]) is not False])


def p_reduce(it, f, initial, lst):
    _proc("reduce", f)
    items = list_to_py(lst, "reduce")
    if not items:
        return initial
    acc = items[0]
    for x in items[1:]:
        acc = it.apply(f, [x, acc])
    return acc


def p_fold_left(it, f, init, lst):
    _proc("fold-left", f)
    acc = init
    for x in list_to_py(lst, "fold-left"):
        acc = it.apply(f, [acc, x])
    return acc


def p_fold_right(it, f, init, lst):
    _proc("fold-right", f)
    acc = init
    for x in reversed(list_to_py(lst, "fold-right")):
        acc = it.apply(f, [x, acc])
    return acc


def p_apply(it, f, *args):
    """꼬리 호출 내장: (proc, args) 를 돌려준다."""
    _proc("apply", f)
    if not args:
        return f, []
    spread = list(args[:-1]) + list_to_py(args[-1], "apply")
    return f, spread


# ---------- 문자열 ----------

def substring(s, start, end=None):
    _str("substring", s)
    _int("substring", start)
    if end is None:
        end = len(s)
    _int("substring", end)
    start, end = int(start), int(end)
    if not (0 <= start <= end <= len(s)):
        raise SchemeError("substring: 범위 [%d, %d) 가 문자열 길이 %d 를 벗어납니다" % (start, end, len(s)))
    return s[start:end]


def _str_cmp(who, op):
    def fn(*xs):
        for x in xs:
            _str(who, x)
        return all(op(xs[i], xs[i + 1]) for i in range(len(xs) - 1))
    return fn


# ---------- 출력 / 오류 ----------

def p_display(it, x):
    it.out.write(to_display(x))
    return UNSPECIFIED


def p_write(it, x):
    it.out.write(to_write(x))
    return UNSPECIFIED


def p_newline(it):
    it.out.write("\n")
    return UNSPECIFIED


def p_error(msg, *irritants):
    text = to_display(msg)
    if irritants:
        text += " " + " ".join(to_write(x) for x in irritants)
    raise SchemeError("error: " + text)


def install(it):
    def d(name, fn, lo=0, hi=None, tail=False, interp=False):
        it.define(name, Builtin(name, fn, lo, hi, tail, interp))

    import operator as op
    d("+", add)
    d("-", sub, 1)
    d("*", mul)
    d("/", div, 1)
    d("quotient", quotient, 2, 2)
    d("remainder", remainder, 2, 2)
    d("modulo", modulo, 2, 2)
    d("abs", lambda x: abs(_num("abs", x)), 1, 1)
    d("min", num_min, 1)
    d("max", num_max, 1)
    d("expt", expt, 2, 2)
    d("sqrt", sqrt, 1, 1)
    d("exact->inexact", inexact, 1, 1)
    d("inexact->exact", exact, 1, 1)
    d("exact", exact, 1, 1)
    d("inexact", inexact, 1, 1)
    d("floor", _rounder("floor", math.floor), 1, 1)
    d("ceiling", _rounder("ceiling", math.ceil), 1, 1)
    d("truncate", _rounder("truncate", math.trunc), 1, 1)
    d("round", _rounder("round", round), 1, 1)
    d("number->string", number_to_str, 1, 2)
    d("string->number", string_to_number, 1, 1)
    d("=", _compare("=", op.eq), 1)
    d("<", _compare("<", op.lt), 1)
    d(">", _compare(">", op.gt), 1)
    d("<=", _compare("<=", op.le), 1)
    d(">=", _compare(">=", op.ge), 1)

    d("number?", is_number, 1, 1)
    d("integer?", lambda x: type(x) is int or (type(x) is float and x.is_integer()), 1, 1)
    d("rational?", lambda x: type(x) in (int, Fraction) or (type(x) is float and math.isfinite(x)), 1, 1)
    d("exact?", lambda x: type(_num("exact?", x)) is not float, 1, 1)
    d("inexact?", lambda x: type(_num("inexact?", x)) is float, 1, 1)
    d("zero?", lambda x: _num("zero?", x) == 0, 1, 1)
    d("positive?", lambda x: _num("positive?", x) > 0, 1, 1)
    d("negative?", lambda x: _num("negative?", x) < 0, 1, 1)
    d("even?", lambda x: _int("even?", x) % 2 == 0, 1, 1)
    d("odd?", lambda x: _int("odd?", x) % 2 == 1, 1, 1)
    d("null?", lambda x: x is NIL, 1, 1)
    d("pair?", lambda x: type(x) is Pair, 1, 1)
    d("list?", is_list, 1, 1)
    d("symbol?", lambda x: type(x) is Symbol, 1, 1)
    d("string?", lambda x: type(x) is str, 1, 1)
    d("boolean?", lambda x: x is True or x is False, 1, 1)
    d("procedure?", lambda x: type(x) in (Procedure, Builtin), 1, 1)
    d("eq?", eqv, 2, 2)
    d("eqv?", eqv, 2, 2)
    d("equal?", equal, 2, 2)
    d("not", lambda x: x is False, 1, 1)

    d("cons", lambda a, b: Pair(a, b), 2, 2)
    d("car", lambda p: _pair("car", p).car, 1, 1)
    d("cdr", lambda p: _pair("cdr", p).cdr, 1, 1)
    import itertools
    paths = ["".join(p) for k in (2, 3) for p in itertools.product("ad", repeat=k)] + ["addd", "dddd"]
    for path in paths:
        name, fn = _cxr(path)
        d(name, fn, 1, 1)
    d("set-car!", set_car, 2, 2)
    d("set-cdr!", set_cdr, 2, 2)
    d("list", lambda *xs: py_to_list(list(xs)))
    d("length", length, 1, 1)
    d("append", append)
    d("reverse", reverse, 1, 1)
    d("list-tail", list_tail, 2, 2)
    d("list-ref", list_ref, 2, 2)
    d("memq", _mem("memq", eqv), 2, 2)
    d("memv", _mem("memv", eqv), 2, 2)
    d("member", _mem("member", equal), 2, 2)
    d("assq", _ass("assq", eqv), 2, 2)
    d("assv", _ass("assv", eqv), 2, 2)
    d("assoc", _ass("assoc", equal), 2, 2)
    d("map", p_map, 2, None, interp=True)
    d("for-each", p_for_each, 2, None, interp=True)
    d("filter", p_filter, 2, 2, interp=True)
    d("reduce", p_reduce, 3, 3, interp=True)
    d("fold-left", p_fold_left, 3, 3, interp=True)
    d("fold-right", p_fold_right, 3, 3, interp=True)
    d("apply", p_apply, 1, None, tail=True)

    d("string-length", lambda s: len(_str("string-length", s)), 1, 1)
    d("string-append", lambda *xs: "".join(_str("string-append", x) for x in xs))
    d("substring", substring, 2, 3)
    d("string=?", _str_cmp("string=?", op.eq), 1)
    d("string<?", _str_cmp("string<?", op.lt), 1)
    d("string>?", _str_cmp("string>?", op.gt), 1)
    d("symbol->string", lambda s: s.name if type(s) is Symbol else _sym_err(s), 1, 1)
    d("string->symbol", lambda s: Symbol(_str("string->symbol", s)), 1, 1)
    d("string-upcase", lambda s: _str("string-upcase", s).upper(), 1, 1)
    d("string-downcase", lambda s: _str("string-downcase", s).lower(), 1, 1)

    d("display", p_display, 1, 1, interp=True)
    d("write", p_write, 1, 1, interp=True)
    d("newline", p_newline, 0, 0, interp=True)
    d("error", p_error, 1)


def _sym_err(x):
    raise SchemeError("symbol->string: 심볼이 필요하지만 %s 를 받았습니다" % to_write(x))
