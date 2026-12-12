"""Scheme 값 표현: 심볼, 쌍(Pair), 빈 리스트, 프로시저, 오류 타입."""
from fractions import Fraction


class Symbol:
    """인터닝된 심볼. 같은 이름이면 같은 객체(`is`)다."""
    __slots__ = ("name",)
    _table = {}

    def __new__(cls, name):
        sym = cls._table.get(name)
        if sym is None:
            sym = object.__new__(cls)
            sym.name = name
            cls._table[name] = sym
        return sym

    def __repr__(self):
        return self.name


def sym(name):
    return Symbol(name)


class NilType:
    """빈 리스트 `()` 싱글턴."""
    __slots__ = ()
    _inst = None

    def __new__(cls):
        if cls._inst is None:
            cls._inst = object.__new__(cls)
        return cls._inst

    def __repr__(self):
        return "()"

    def __bool__(self):  # 파이썬 쪽 편의용. Scheme 에서 () 는 참이다(truthy 판단은 `is not False`).
        return False


NIL = NilType()


class Pair:
    """cons 셀. `pos` 는 리더가 붙이는 (줄, 열) 위치."""
    __slots__ = ("car", "cdr", "pos")
    count = 0  # 생성한 쌍 개수(--stats)

    def __init__(self, car, cdr, pos=None):
        self.car = car
        self.cdr = cdr
        self.pos = pos
        Pair.count += 1

    def __repr__(self):
        from .printer import to_write
        return to_write(self)


class Unspecified:
    __slots__ = ()
    _inst = None

    def __new__(cls):
        if cls._inst is None:
            cls._inst = object.__new__(cls)
        return cls._inst

    def __repr__(self):
        return "#<unspecified>"


UNSPECIFIED = Unspecified()


class Unassigned:
    """letrec 초기화 전 자리표시자."""
    __slots__ = ()


UNASSIGNED = Unassigned()


class Procedure:
    """사용자 정의 프로시저(클로저)."""
    __slots__ = ("params", "rest", "body", "env", "name")

    def __init__(self, params, rest, body, env, name=None):
        self.params = params  # [Symbol]
        self.rest = rest      # Symbol | None
        self.body = body      # [expr] (비어 있지 않음)
        self.env = env
        self.name = name

    def __repr__(self):
        return "#<procedure %s>" % self.name if self.name else "#<procedure>"


class Builtin:
    """내장 프로시저. tail=True 면 fn 이 (proc, args) 를 돌려주고 평가기가 꼬리 호출로 이어간다."""
    __slots__ = ("name", "fn", "min_args", "max_args", "tail", "needs_interp")

    def __init__(self, name, fn, min_args=0, max_args=None, tail=False, needs_interp=False):
        self.name = name
        self.fn = fn
        self.min_args = min_args
        self.max_args = max_args
        self.tail = tail
        self.needs_interp = needs_interp

    def __repr__(self):
        return "#<procedure %s>" % self.name


class SchemeError(Exception):
    """실행 오류. pos=(줄, 열), stack=최근 프로시저 이름 목록(바깥 → 안쪽)."""

    def __init__(self, message, pos=None):
        super().__init__(message)
        self.message = message
        self.pos = pos
        self.stack = None

    def format(self):
        head = "오류"
        if self.pos:
            head += " [%d:%d]" % self.pos
        text = "%s %s" % (head, self.message)
        if self.stack:
            recent = list(reversed(self.stack))[:3]
            text += "\n  호출 스택(최근): " + " ← ".join(recent)
        return text


class ReadError(Exception):
    """읽기(구문) 오류. incomplete=True 면 입력이 더 오면 완성될 수 있는 경우(REPL 이어받기)."""

    def __init__(self, message, line, col, incomplete=False):
        super().__init__(message)
        self.message = message
        self.line = line
        self.col = col
        self.incomplete = incomplete

    def format(self):
        return "읽기 오류 [%d:%d] %s" % (self.line, self.col, self.message)


def is_number(x):
    return (type(x) is int) or (type(x) is float) or (type(x) is Fraction)


def norm(x):
    """분모가 1인 유리수는 정수로."""
    if type(x) is Fraction and x.denominator == 1:
        return x.numerator
    return x


def list_to_py(lst, who="리스트"):
    """진짜 리스트 → 파이썬 list. 점 쌍·순환이면 SchemeError."""
    out = []
    x = lst
    while type(x) is Pair:
        out.append(x.car)
        x = x.cdr
        if len(out) > 50_000_000:
            raise SchemeError("%s: 리스트가 너무 깁니다(순환?)" % who)
    if x is not NIL:
        from .printer import to_write
        raise SchemeError("%s: 진짜 리스트(proper list)가 필요하지만 %s 를 받았습니다" % (who, to_write(lst)))
    return out


def py_to_list(items, tail=NIL):
    result = tail
    for item in reversed(items):
        result = Pair(item, result)
    return result
