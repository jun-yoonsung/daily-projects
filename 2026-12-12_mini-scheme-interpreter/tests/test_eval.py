import unittest

from helpers import ev, make
from scheme import SchemeError, to_display


class DataTest(unittest.TestCase):
    def test_printing(self):
        it, _ = make()
        src = """(list 1 (/ 1 3) (/ 6 3) (exact->inexact 1/4) "s" #t '() (cons 1 2) car)"""
        self.assertEqual(ev(src, it), '(1 1/3 2 0.25 "s" #t () (1 . 2) #<procedure car>)')
        self.assertEqual(to_display(it.run(src)[0]), "(1 1/3 2 0.25 s #t () (1 . 2) #<procedure car>)")
        self.assertEqual(ev("(define (sq x) (* x x)) sq"), "#<procedure sq>")
        self.assertEqual(ev("(lambda (x) x)"), "#<procedure>")
        self.assertEqual(ev("(cons 1 (cons 2 3))"), "(1 2 . 3)")
        self.assertEqual(ev("3.0"), "3.0")

    def test_equality(self):
        self.assertEqual(ev("(eq? 'abc 'abc)"), "#t")
        self.assertEqual(ev("(eq? (list 1 2) (list 1 2))"), "#f")
        self.assertEqual(ev("(equal? (list 1 2 \"x\") (list 1 2 \"x\"))"), "#t")
        self.assertEqual(ev("(let ((x (list 1))) (eq? x x))"), "#t")
        self.assertEqual(ev("(eqv? 2 2.0)"), "#f")
        self.assertEqual(ev("(equal? '(1 (2 3)) '(1 (2 4)))"), "#f")
        self.assertEqual(ev("(eqv? 1/2 (/ 2 4))"), "#t")


class FormsTest(unittest.TestCase):
    def test_define_lambda_set(self):
        self.assertEqual(ev("(define x 10) (set! x (+ x 5)) x"), "15")
        self.assertEqual(ev("(define (f a . rest) (list a rest)) (f 1 2 3)"), "(1 (2 3))")
        self.assertEqual(ev("(define (f a . rest) rest) (f 1)"), "()")
        self.assertEqual(ev("((lambda args args) 1 2 3)"), "(1 2 3)")
        self.assertEqual(ev("((lambda (a b . c) (list a b c)) 1 2 3 4)"), "(1 2 (3 4))")
        self.assertEqual(ev("(begin 1 2 3)"), "3")
        self.assertEqual(ev("(define (f) (define y 2) (* y 21)) (f)"), "42")
        self.assertEqual(ev("(define f (lambda (x) x)) f"), "#<procedure f>")

    def test_let_family(self):
        self.assertEqual(ev("(let ((x 1) (y 2)) (+ x y))"), "3")
        self.assertEqual(ev("(define x 10) (let ((x 1) (y x)) y)"), "10")
        self.assertEqual(ev("(let* ((x 1) (y (+ x 1)) (x (* y 10))) (list x y))"), "(20 2)")
        self.assertEqual(ev("""(letrec ((ev? (lambda (n) (if (= n 0) #t (od? (- n 1)))))
                                       (od? (lambda (n) (if (= n 0) #f (ev? (- n 1))))))
                                (list (ev? 10) (od? 7) (ev? 3)))"""), "(#t #t #f)")
        self.assertEqual(ev("(let loop ((i 0) (acc '())) (if (= i 4) acc (loop (+ i 1) (cons i acc))))"),
                         "(3 2 1 0)")
        with self.assertRaises(SchemeError) as cm:
            ev("(letrec ((a b) (b 1)) a)")
        self.assertIn("초기화되기 전에", cm.exception.message)

    def test_conditionals(self):
        self.assertEqual(ev("(cond ((> 1 2) 'a) ((< 1 2) 'b) (else 'c))"), "b")
        self.assertEqual(ev("(cond ((> 1 2) 'a) (else 'c))"), "c")
        self.assertEqual(ev("(cond ((assv 2 '((1 . a) (2 . b))) => cdr) (else 'no))"), "b")
        self.assertEqual(ev("(cond ((memv 3 '(1 2 3 4))))"), "(3 4)")
        self.assertEqual(ev("(and 1 2 3)"), "3")
        self.assertEqual(ev("(and)"), "#t")
        self.assertEqual(ev("(and 1 #f (car 5))"), "#f")   # 단락: (car 5) 평가 안 함
        self.assertEqual(ev("(or #f 2 (car 5))"), "2")
        self.assertEqual(ev("(or)"), "#f")
        self.assertEqual(ev("(when (> 2 1) 'a 'b)"), "b")
        self.assertEqual(ev("(unless (> 2 1) (car 5))"), "#<unspecified>")
        self.assertEqual(ev("(unless #f 'x)"), "x")
        self.assertEqual(ev("(if #f 1)"), "#<unspecified>")
        self.assertEqual(ev("(if '() 'yes 'no)"), "yes")   # () 는 참
        self.assertEqual(ev("(if 0 'yes 'no)"), "yes")

    def test_quasiquote(self):
        self.assertEqual(ev("`(1 ,(+ 1 1) ,@(list 3 4) 5)"), "(1 2 3 4 5)")
        self.assertEqual(ev("`(a . ,(+ 1 2))"), "(a . 3)")
        self.assertEqual(ev("(define x 5) `(x ,x (nested ,(* x 2)) ,@'())"), "(x 5 (nested 10))")
        self.assertEqual(ev("`sym"), "sym")

    def test_bad_syntax(self):
        cases = {
            "(if)": "잘못된 if 형식",
            "(lambda (1) 1)": "잘못된 lambda 형식",
            "(let ((x)) x)": "잘못된 let 형식",
            "(define)": "잘못된 define 형식",
            "(lambda (x x) x)": "중복",
            "(quote)": "잘못된 quote 형식",
            "(set! 1 2)": "잘못된 set! 형식",
            "(cond (else 1) (#t 2))": "else 는 마지막",
            "()": "빈 조합",
        }
        for src, msg in cases.items():
            with self.subTest(src=src):
                with self.assertRaises(SchemeError) as cm:
                    ev("\n  " + src)
                self.assertIn(msg, cm.exception.message)
                if src != "()":
                    self.assertEqual(cm.exception.pos, (2, 3))


class EnvTest(unittest.TestCase):
    def test_closures(self):
        it, _ = make()
        it.run("""(define (make-counter)
                    (let ((n 0)) (lambda () (set! n (+ n 1)) n)))
                  (define c1 (make-counter))
                  (define c2 (make-counter))""")
        self.assertEqual(ev("(c1) (c1) (c1)", it), "3")
        self.assertEqual(ev("(c2)", it), "1")
        self.assertEqual(ev("(list (c1) (c2))", it), "(4 2)")
        with self.assertRaises(SchemeError) as cm:
            ev("(+ 1 y)", it)
        self.assertEqual(cm.exception.message, "정의되지 않은 변수: y")
        self.assertEqual(cm.exception.pos, (1, 1))
        with self.assertRaises(SchemeError) as cm:
            ev("(set! zzz 1)", it)
        self.assertIn("정의되지 않은 변수: zzz", cm.exception.message)
        # 렉시컬 스코프: 정의 시점 환경을 본다
        self.assertEqual(ev("(define a 1) (define (get) a) (let ((a 2)) (get))"), "1")


class TailTest(unittest.TestCase):
    def test_tail_calls(self):
        it, _ = make()
        it.run("(define (loop n acc) (if (= n 0) acc (loop (- n 1) (+ acc 1))))")
        self.assertEqual(ev("(loop 1000000 0)", it), "1000000")
        it.run("""(define (my-even? n) (if (= n 0) #t (my-odd? (- n 1))))
                  (define (my-odd? n) (if (= n 0) #f (my-even? (- n 1))))""")
        self.assertEqual(ev("(my-even? 100001)", it), "#f")
        cases = [
            "(define (c n) (cond ((= n 0) 'done) (else (c (- n 1))))) (c 100000)",
            "(define (a n) (and #t (if (= n 0) 'done (a (- n 1))))) (a 100000)",
            "(define (o n) (or #f (if (= n 0) 'done (o (- n 1))))) (o 100000)",
            "(define (w n) (when #t (if (= n 0) 'done (w (- n 1))))) (w 100000)",
            "(let lp ((n 100000)) (if (= n 0) 'done (lp (- n 1))))",
            "(define (b n) (begin 1 (if (= n 0) 'done (b (- n 1))))) (b 100000)",
            "(define (l n) (let ((m (- n 1))) (if (< m 0) 'done (l m)))) (l 100000)",
            "(define (ap n) (if (= n 0) 'done (apply ap (list (- n 1))))) (ap 100000)",
            "(define (cd n) (cond ((= n 0) 'done) ((- n 1) => cd))) (cd 100000)",
        ]
        for src in cases:
            with self.subTest(src=src[:40]):
                self.assertEqual(ev(src), "done")
        self.assertLess(it.peak_depth, 20)

    def test_deep_recursion(self):
        it, _ = make()
        it.run("(define (f n) (if (= n 0) 0 (+ 1 (f (- n 1)))))")
        with self.assertRaises(SchemeError) as cm:
            it.run("(f 1000000)")
        self.assertIn("재귀가 너무 깊습니다", cm.exception.message)
        self.assertEqual(it.depth, 0)
        self.assertEqual(ev("(f 2000)", it), "2000")
        self.assertEqual(ev("(+ 1 2)", it), "3")


class ErrorTest(unittest.TestCase):
    def test_runtime_errors(self):
        cases = [
            ("(car 5)", "car: 쌍(pair)이 필요하지만 5 를 받았습니다"),
            ("((lambda (x) x))", "인자 1개가 필요하지만 0개를 받았습니다"),
            ("(car 1 2)", "car: 인자 1개가 필요하지만 2개를 받았습니다"),
            ("(/ 1 0)", "0으로 나눌 수 없습니다"),
            ("(+ 1 \"a\")", "+: 수가 필요하지만 \"a\" 를 받았습니다"),
            ("(undefined-fn 1)", "정의되지 않은 변수: undefined-fn"),
            ("(error \"나쁜 값:\" 42 'x)", "error: 나쁜 값: 42 x"),
            ("(5 3)", "호출할 수 없는 값: 5"),
            ("(modulo 5 0)", "modulo: 0으로 나눌 수 없습니다"),
            ("(length '(1 . 2))", "length: 진짜 리스트"),
        ]
        for src, msg in cases:
            with self.subTest(src=src):
                with self.assertRaises(SchemeError) as cm:
                    ev("(define z 1)\n   " + src)
                self.assertIn(msg, cm.exception.message)
                self.assertEqual(cm.exception.pos, (2, 4))
                self.assertTrue(cm.exception.format().startswith("오류 [2:4] "))
        # 중첩 식에서는 가장 안쪽 식의 위치
        with self.assertRaises(SchemeError) as cm:
            ev("(+ 1\n   (* 2 (car '())))")
        self.assertEqual(cm.exception.pos, (2, 9))

    def test_call_stack(self):
        it, _ = make()
        it.run("""(define (a) (+ 1 (b)))
                  (define (b) (+ 1 (c)))
                  (define (c) (car '()))
                  (define (top) (+ 1 (a)))""")
        with self.assertRaises(SchemeError) as cm:
            it.run("(top)")
        e = cm.exception
        self.assertEqual(e.stack[-3:], ["a", "b", "c"])
        self.assertIn("호출 스택(최근): c ← b ← a", e.format())
        self.assertEqual(it.stack, [])


if __name__ == "__main__":
    unittest.main()
