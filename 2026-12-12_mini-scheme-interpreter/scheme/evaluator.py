"""평가기: 환경 모델 + 특수 형식 + 꼬리 호출 최적화(TCO) 평가 루프."""
import sys
import time

from .datatypes import (NIL, UNASSIGNED, UNSPECIFIED, Builtin, Pair, Procedure,
                        SchemeError, Symbol, list_to_py, py_to_list)
from .printer import to_display, to_write
from .reader import read_all

_MISSING = object()


class Environment:
    __slots__ = ("vars", "parent")

    def __init__(self, vars=None, parent=None):
        self.vars = {} if vars is None else vars
        self.parent = parent

    def lookup(self, s):
        e = self
        while e is not None:
            v = e.vars.get(s, _MISSING)
            if v is not _MISSING:
                if v is UNASSIGNED:
                    raise SchemeError("초기화되기 전에 사용한 변수: %s" % s.name)
                return v
            e = e.parent
        raise SchemeError("정의되지 않은 변수: %s" % s.name)

    def set(self, s, value):
        e = self
        while e is not None:
            if s in e.vars:
                e.vars[s] = value
                return
            e = e.parent
        raise SchemeError("set!: 정의되지 않은 변수: %s" % s.name)


S = Symbol
S_ELSE, S_ARROW = S("else"), S("=>")
S_QUOTE, S_QUASI, S_UNQUOTE, S_SPLICE = S("quote"), S("quasiquote"), S("unquote"), S("unquote-splicing")
S_DEFINE = S("define")


def _args(expr, form, lo, hi=None):
    """특수 형식의 인자들을 파이썬 list 로. 개수가 틀리면 문법 오류."""
    items = []
    x = expr.cdr
    while type(x) is Pair:
        items.append(x.car)
        x = x.cdr
    if x is not NIL or len(items) < lo or (hi is not None and len(items) > hi):
        raise SchemeError("잘못된 %s 형식: %s" % (form, to_write(expr)))
    return items


def _parse_params(spec, form, expr):
    params = []
    x = spec
    while type(x) is Pair:
        if type(x.car) is not Symbol:
            raise SchemeError("잘못된 %s 형식: 매개변수는 심볼이어야 합니다 (%s)" % (form, to_write(x.car)))
        params.append(x.car)
        x = x.cdr
    if x is NIL:
        rest = None
    elif type(x) is Symbol:
        rest = x
    else:
        raise SchemeError("잘못된 %s 형식: %s" % (form, to_write(expr)))
    names = params + ([rest] if rest else [])
    if len(set(names)) != len(names):
        raise SchemeError("잘못된 %s 형식: 매개변수 이름이 중복됩니다" % form)
    return params, rest


def _parse_bindings(spec, form, expr):
    out = []
    x = spec
    while type(x) is Pair:
        b = x.car
        if not (type(b) is Pair and type(b.car) is Symbol and type(b.cdr) is Pair and b.cdr.cdr is NIL):
            raise SchemeError("잘못된 %s 형식: 바인딩은 (이름 값) 이어야 합니다 (%s)" % (form, to_write(b)))
        out.append((b.car, b.cdr.car))
        x = x.cdr
    if x is not NIL:
        raise SchemeError("잘못된 %s 형식: %s" % (form, to_write(expr)))
    return out


class Interpreter:
    def __init__(self, out=None, max_steps=None, max_depth=10000, trace=False):
        from .primitives import install
        self.out = out if out is not None else sys.stdout
        self.max_steps = max_steps if max_steps else sys.maxsize
        self.max_depth = max_depth
        self.trace = trace
        self.trace_depth = 0
        self.steps = 0
        self.depth = 0
        self.peak_depth = 0
        self.stack = []
        self.global_env = Environment()
        install(self)
        if sys.getrecursionlimit() < max_depth * 6 + 1000:
            sys.setrecursionlimit(max_depth * 6 + 1000)

    # ---------- 공개 API ----------
    def define(self, name, value):
        self.global_env.vars[Symbol(name)] = value

    def run(self, text):
        """텍스트의 모든 식을 차례로 평가하고 값 목록을 돌려준다. ReadError/SchemeError 를 던진다."""
        return [self.eval_top(x) for x in read_all(text)]

    def eval_top(self, expr):
        self.depth = 0
        self.stack = []
        try:
            return self.eval(expr, self.global_env)
        except RecursionError:
            self.depth = 0
            self.stack = []
            raise SchemeError("재귀가 너무 깊습니다 (꼬리 재귀로 바꾸거나 깊이를 줄이세요)")

    def apply(self, f, args):
        """내장 함수(map 등)에서 프로시저를 호출할 때 쓴다(비꼬리)."""
        while True:
            tf = type(f)
            if tf is Procedure:
                if self.trace:
                    return self._traced(f, args)
                env = self._bind(f, args)
                body = f.body
                for b in body[:-1]:
                    self.eval(b, env)
                return self.eval(body[-1], env)
            if tf is Builtin:
                self._check_arity(f, args)
                if f.tail:
                    f, args = f.fn(self, *args)
                    continue
                return self._call_builtin(f, args)
            raise SchemeError("호출할 수 없는 값: %s" % to_write(f))

    # ---------- 내부 ----------
    def _bind(self, f, args):
        params = f.params
        n = len(params)
        if f.rest is None:
            if len(args) != n:
                raise SchemeError("프로시저 %s: 인자 %d개가 필요하지만 %d개를 받았습니다"
                                  % (f.name or "lambda", n, len(args)))
            return Environment(dict(zip(params, args)), f.env)
        if len(args) < n:
            raise SchemeError("프로시저 %s: 인자가 최소 %d개 필요하지만 %d개를 받았습니다"
                              % (f.name or "lambda", n, len(args)))
        vars = dict(zip(params, args))
        vars[f.rest] = py_to_list(args[n:])
        return Environment(vars, f.env)

    @staticmethod
    def _check_arity(f, args):
        n = len(args)
        if n < f.min_args or (f.max_args is not None and n > f.max_args):
            if f.max_args == f.min_args:
                want = "%d개" % f.min_args
            elif f.max_args is None:
                want = "최소 %d개" % f.min_args
            else:
                want = "%d~%d개" % (f.min_args, f.max_args)
            raise SchemeError("%s: 인자 %s가 필요하지만 %d개를 받았습니다" % (f.name, want, n))

    def _call_builtin(self, f, args):
        try:
            if f.needs_interp:
                return f.fn(self, *args)
            return f.fn(*args)
        except SchemeError:
            raise
        except ZeroDivisionError:
            raise SchemeError("%s: 0으로 나눌 수 없습니다" % f.name)
        except OverflowError:
            raise SchemeError("%s: 수가 너무 큽니다" % f.name)
        except RecursionError:
            raise
        except (TypeError, ValueError) as ex:
            raise SchemeError("%s: %s" % (f.name, ex))

    def _traced(self, f, args):
        name = f.name or "lambda"
        bar = "| " * self.trace_depth
        self.out.write("%s(%s)\n" % (bar, " ".join([name] + [to_write(a) for a in args])))
        self.trace_depth += 1
        try:
            env = self._bind(f, args)
            for b in f.body[:-1]:
                self.eval(b, env)
            value = self.eval(f.body[-1], env)
        finally:
            self.trace_depth -= 1
        self.out.write("%s%s\n" % (bar, to_write(value)))
        return value

    def _ev(self, x, env):
        t = type(x)
        if t is Symbol:
            return env.lookup(x)
        if t is Pair:
            return self.eval(x, env)
        if x is NIL:
            raise SchemeError("빈 조합 () 은 평가할 수 없습니다 (빈 리스트는 '() 로 쓰세요)")
        return x

    def eval(self, expr, env):
        self.depth += 1
        if self.depth > self.peak_depth:
            self.peak_depth = self.depth
        stack = self.stack
        pushed = False
        pos = None
        try:
            if self.depth > self.max_depth:
                raise SchemeError("재귀가 너무 깊습니다 (꼬리 재귀로 바꾸거나 깊이를 줄이세요)")
            while True:
                self.steps += 1
                if self.steps > self.max_steps:
                    raise SchemeError("평가 단계 상한(%d)을 넘었습니다" % self.max_steps)
                t = type(expr)
                if t is Symbol:
                    return env.lookup(expr)
                if t is not Pair:
                    return self._ev(expr, env)
                if expr.pos is not None:
                    pos = expr.pos
                op = expr.car
                if type(op) is Symbol:
                    sf = SPECIAL.get(op)
                    if sf is not None:
                        expr, env = sf(self, expr, env)
                        if env is None:
                            return expr
                        continue
                    f = env.lookup(op)
                else:
                    f = self._ev(op, env)
                # 프로시저 적용
                args = []
                a = expr.cdr
                while type(a) is Pair:
                    x = a.car
                    tx = type(x)
                    if tx is Symbol:
                        args.append(env.lookup(x))
                    elif tx is Pair:
                        args.append(self.eval(x, env))
                    else:
                        args.append(self._ev(x, env))
                    a = a.cdr
                if a is not NIL:
                    raise SchemeError("잘못된 호출 형식: %s" % to_write(expr))
                while True:
                    tf = type(f)
                    if tf is Procedure:
                        if self.trace:
                            return self._traced(f, args)
                        env = self._bind(f, args)
                        if pushed:
                            stack[-1] = f.name or "lambda"
                        else:
                            stack.append(f.name or "lambda")
                            pushed = True
                        body = f.body
                        if len(body) > 1:
                            for b in body[:-1]:
                                self.eval(b, env)
                        expr = body[-1]
                        break
                    if tf is Builtin:
                        n = len(args)
                        if n < f.min_args or (f.max_args is not None and n > f.max_args):
                            self._check_arity(f, args)
                        if f.tail:
                            f, args = f.fn(self, *args)
                            continue
                        if f.needs_interp:
                            return self._call_builtin(f, args)
                        try:
                            return f.fn(*args)
                        except SchemeError:
                            raise
                        except Exception:
                            return self._call_builtin(f, args)
                    raise SchemeError("호출할 수 없는 값: %s" % to_write(f))
        except SchemeError as e:
            if e.pos is None:
                e.pos = pos
            if e.stack is None:
                e.stack = list(stack)
            raise
        finally:
            self.depth -= 1
            if pushed:
                stack.pop()

    # ---------- quasiquote ----------
    def _qq(self, tmpl, env):
        if type(tmpl) is not Pair:
            return tmpl
        if tmpl.car is S_UNQUOTE:
            if not (type(tmpl.cdr) is Pair and tmpl.cdr.cdr is NIL):
                raise SchemeError("잘못된 unquote 형식: %s" % to_write(tmpl))
            return self._ev(tmpl.cdr.car, env)
        if tmpl.car is S_SPLICE:
            raise SchemeError("unquote-splicing(,@) 은 리스트 안에서만 쓸 수 있습니다")
        if tmpl.car is S_QUASI:
            return tmpl  # 중첩 quasiquote 는 지원하지 않음: 그대로 둔다
        items = []
        x = tmpl
        tail = NIL
        while True:
            if type(x) is not Pair:
                tail = x
                break
            if x.car is S_UNQUOTE:  # `(a . ,b)
                tail = self._qq(x, env)
                break
            item = x.car
            if type(item) is Pair and item.car is S_SPLICE:
                if not (type(item.cdr) is Pair and item.cdr.cdr is NIL):
                    raise SchemeError("잘못된 unquote-splicing 형식: %s" % to_write(item))
                v = self._ev(item.cdr.car, env)
                items.extend(list_to_py(v, "unquote-splicing"))
            else:
                items.append(self._qq(item, env))
            x = x.cdr
        return py_to_list(items, tail)


# ---------- 특수 형식: (interp, expr, env) → (값, None) 또는 꼬리 (식, 환경) ----------

def sf_quote(it, expr, env):
    return _args(expr, "quote", 1, 1)[0], None


def sf_quasiquote(it, expr, env):
    return it._qq(_args(expr, "quasiquote", 1, 1)[0], env), None


def sf_if(it, expr, env):
    c = expr.cdr
    if type(c) is Pair and type(c.cdr) is Pair:
        r = c.cdr
        alt = r.cdr
        if alt is NIL or (type(alt) is Pair and alt.cdr is NIL):
            test = c.car
            tt = type(test)
            if tt is Pair:
                v = it.eval(test, env)
            elif tt is Symbol:
                v = env.lookup(test)
            else:
                v = it._ev(test, env)
            if v is not False:
                return r.car, env
            if alt is NIL:
                return UNSPECIFIED, None
            return alt.car, env
    raise SchemeError("잘못된 if 형식: %s" % to_write(expr))


def _make_lambda(it, spec, body_list, env, name, form, expr):
    params, rest = _parse_params(spec, form, expr)
    body = list_to_py(body_list, form)
    if not body:
        raise SchemeError("잘못된 %s 형식: 본문이 비어 있습니다" % form)
    return Procedure(params, rest, body, env, name)


def sf_define(it, expr, env):
    a = _args(expr, "define", 2)
    target = a[0]
    if type(target) is Symbol:
        if len(a) != 2:
            raise SchemeError("잘못된 define 형식: %s" % to_write(expr))
        value = it._ev(a[1], env)
        if type(value) is Procedure and value.name is None:
            value.name = target.name
        env.vars[target] = value
        return UNSPECIFIED, None
    if type(target) is Pair and type(target.car) is Symbol:
        name = target.car
        env.vars[name] = _make_lambda(it, target.cdr, expr.cdr.cdr, env, name.name, "define", expr)
        return UNSPECIFIED, None
    raise SchemeError("잘못된 define 형식: %s" % to_write(expr))


def sf_set(it, expr, env):
    a = _args(expr, "set!", 2, 2)
    if type(a[0]) is not Symbol:
        raise SchemeError("잘못된 set! 형식: %s" % to_write(expr))
    env.set(a[0], it._ev(a[1], env))
    return UNSPECIFIED, None


def sf_lambda(it, expr, env):
    _args(expr, "lambda", 2)
    return _make_lambda(it, expr.cdr.car, expr.cdr.cdr, env, None, "lambda", expr), None


def _body_tail(it, body, env, form, expr):
    """본문 식들을 평가하고 마지막 식을 꼬리로 돌려준다."""
    items = list_to_py(body, form)
    if not items:
        raise SchemeError("잘못된 %s 형식: 본문이 비어 있습니다" % form)
    for b in items[:-1]:
        it._ev(b, env)
    return items[-1], env


def sf_begin(it, expr, env):
    items = _args(expr, "begin", 0)
    if not items:
        return UNSPECIFIED, None
    for b in items[:-1]:
        it._ev(b, env)
    return items[-1], env


def sf_let(it, expr, env):
    a = _args(expr, "let", 2)
    if type(a[0]) is Symbol:  # 이름 있는 let
        if len(a) < 3:
            raise SchemeError("잘못된 let 형식: %s" % to_write(expr))
        name = a[0]
        binds = _parse_bindings(a[1], "let", expr)
        values = [it._ev(v, env) for _, v in binds]
        loop_env = Environment({}, env)
        proc = _make_lambda(it, py_to_list([n for n, _ in binds]), expr.cdr.cdr.cdr, loop_env,
                            name.name, "let", expr)
        loop_env.vars[name] = proc
        new = it._bind(proc, values)
        return _body_tail(it, expr.cdr.cdr.cdr, new, "let", expr)
    binds = _parse_bindings(a[0], "let", expr)
    names = [n for n, _ in binds]
    if len(set(names)) != len(names):
        raise SchemeError("잘못된 let 형식: 이름이 중복됩니다")
    new = Environment({n: it._ev(v, env) for n, v in binds}, env)
    return _body_tail(it, expr.cdr.cdr, new, "let", expr)


def sf_let_star(it, expr, env):
    a = _args(expr, "let*", 2)
    binds = _parse_bindings(a[0], "let*", expr)
    for n, v in binds:
        env = Environment({n: it._ev(v, env)}, env)
    return _body_tail(it, expr.cdr.cdr, Environment({}, env), "let*", expr)


def sf_letrec(it, expr, env):
    a = _args(expr, "letrec", 2)
    binds = _parse_bindings(a[0], "letrec", expr)
    new = Environment({n: UNASSIGNED for n, _ in binds}, env)
    for n, v in binds:
        value = it._ev(v, new)
        if type(value) is Procedure and value.name is None:
            value.name = n.name
        new.vars[n] = value
    return _body_tail(it, expr.cdr.cdr, new, "letrec", expr)


def sf_cond(it, expr, env):
    clauses = _args(expr, "cond", 0)
    for i, cl in enumerate(clauses):
        if type(cl) is not Pair:
            raise SchemeError("잘못된 cond 형식: 절은 리스트여야 합니다 (%s)" % to_write(cl))
        if cl.car is S_ELSE:
            if i != len(clauses) - 1:
                raise SchemeError("잘못된 cond 형식: else 는 마지막 절이어야 합니다")
            return _body_tail(it, cl.cdr, env, "cond", expr)
        test = it._ev(cl.car, env)
        if test is False:
            continue
        rest = cl.cdr
        if rest is NIL:
            return test, None
        if type(rest) is Pair and rest.car is S_ARROW:
            if not (type(rest.cdr) is Pair and rest.cdr.cdr is NIL):
                raise SchemeError("잘못된 cond 형식: => 뒤에는 식이 하나 와야 합니다")
            f = it._ev(rest.cdr.car, env)
            # 꼬리 호출: (f 'test) 를 만들어 이어서 평가
            tmp = Environment({S(" f"): f, S(" v"): test}, env)
            return Pair(S(" f"), Pair(S(" v"), NIL)), tmp
        return _body_tail(it, rest, env, "cond", expr)
    return UNSPECIFIED, None


def sf_and(it, expr, env):
    items = _args(expr, "and", 0)
    if not items:
        return True, None
    for x in items[:-1]:
        if it._ev(x, env) is False:
            return False, None
    return items[-1], env


def sf_or(it, expr, env):
    items = _args(expr, "or", 0)
    if not items:
        return False, None
    for x in items[:-1]:
        v = it._ev(x, env)
        if v is not False:
            return v, None
    return items[-1], env


def sf_when(it, expr, env):
    a = _args(expr, "when", 2)
    if it._ev(a[0], env) is False:
        return UNSPECIFIED, None
    return _body_tail(it, expr.cdr.cdr, env, "when", expr)


def sf_unless(it, expr, env):
    a = _args(expr, "unless", 2)
    if it._ev(a[0], env) is not False:
        return UNSPECIFIED, None
    return _body_tail(it, expr.cdr.cdr, env, "unless", expr)


SPECIAL = {
    S("quote"): sf_quote, S("quasiquote"): sf_quasiquote, S("if"): sf_if,
    S("define"): sf_define, S("set!"): sf_set, S("lambda"): sf_lambda,
    S("begin"): sf_begin, S("let"): sf_let, S("let*"): sf_let_star,
    S("letrec"): sf_letrec, S("letrec*"): sf_letrec, S("cond"): sf_cond,
    S("and"): sf_and, S("or"): sf_or, S("when"): sf_when, S("unless"): sf_unless,
}


def run_with_stats(it, text):
    """--stats 용: (값 목록, 통계 dict)."""
    start_pairs = Pair.count
    t0 = time.perf_counter()
    try:
        values = it.run(text)
    finally:
        it.last_stats = {
            "steps": it.steps, "peak_depth": it.peak_depth,
            "pairs": Pair.count - start_pairs, "seconds": time.perf_counter() - t0,
        }
    return values


__all__ = ["Interpreter", "Environment", "SPECIAL", "to_display", "to_write", "run_with_stats"]
