import unittest

from helpers import ev, make


class BuiltinTest(unittest.TestCase):
    def check(self, table):
        for src, want in table:
            with self.subTest(src=src):
                self.assertEqual(ev(src), want)

    def test_arithmetic(self):
        self.check([
            ("(/ 1 3)", "1/3"), ("(/ 6 3)", "2"), ("(/ 2)", "1/2"), ("(/ 1.0 4)", "0.25"),
            ("(+ 1/2 0.5)", "1.0"), ("(+ 1/2 1/2)", "1"), ("(- 5)", "-5"), ("(- 10 1 2)", "7"),
            ("(*)", "1"), ("(+)", "0"),
            ("(quotient -7 2)", "-3"), ("(remainder -7 2)", "-1"), ("(modulo -7 2)", "1"),
            ("(modulo 7 -2)", "-1"), ("(quotient 7 2)", "3"),
            ("(expt 2 100)", "1267650600228229401496703205376"), ("(expt 2 -2)", "1/4"),
            ("(expt 2.0 3)", "8.0"), ("(expt 4 1/2)", "2.0"),
            ("(sqrt 16)", "4"), ("(sqrt 1/4)", "1/2"), ("(sqrt 2)", "1.4142135623730951"),
            ("(round 2.5)", "2.0"), ("(round 3.5)", "4.0"), ("(round 7/2)", "4"), ("(round -2.5)", "-2.0"),
            ("(floor -3.5)", "-4.0"), ("(ceiling 3.2)", "4.0"), ("(truncate -3.7)", "-3.0"), ("(floor 7/2)", "3"),
            ("(abs -5)", "5"), ("(min 1 2 3)", "1"), ("(max 1 2.0)", "2.0"),
            ("(exact->inexact 1/3)", "0.3333333333333333"), ("(exact 0.5)", "1/2"), ("(exact 2.0)", "2"),
            ("(string->number \"1/2\")", "1/2"), ("(string->number \"abc\")", "#f"),
            ("(string->number \"-2.5e2\")", "-250.0"),
            ("(number->string 255)", "\"255\""), ("(number->string 255 16)", "\"ff\""),
            ("(= 1 1 1)", "#t"), ("(< 1 2 3)", "#t"), ("(< 1 3 2)", "#f"), ("(>= 3 3 1)", "#t"),
            ("(= 1 1.0)", "#t"), ("(< 1/3 0.34)", "#t"),
        ])

    def test_lists(self):
        self.check([
            ("(append '(1 2) '(3) '() '(4 5))", "(1 2 3 4 5)"), ("(append)", "()"),
            ("(append '(1) 2)", "(1 . 2)"),
            ("(reverse '(1 2 3))", "(3 2 1)"), ("(list-ref '(a b c) 2)", "c"),
            ("(list-tail '(a b c d) 2)", "(c d)"),
            ("(memq 'c '(a b c d))", "(c d)"), ("(memq 'z '(a b))", "#f"),
            ("(member '(1) '((0) (1) (2)))", "((1) (2))"),
            ("(assq 'b '((a 1) (b 2)))", "(b 2)"), ("(assoc \"b\" '((\"a\" . 1) (\"b\" . 2)))", "(\"b\" . 2)"),
            ("(map + '(1 2 3) '(10 20 30))", "(11 22 33)"), ("(map car '((1 2) (3 4)))", "(1 3)"),
            ("(map + '(1 2 3) '(10))", "(11)"),
            ("(let ((acc '())) (for-each (lambda (x) (set! acc (cons x acc))) '(1 2 3)) acc)", "(3 2 1)"),
            ("(filter even? '(1 2 3 4 5 6))", "(2 4 6)"),
            ("(reduce + 0 '(1 2 3 4))", "10"), ("(reduce + 0 '())", "0"), ("(reduce max 0 '(3 9 2))", "9"),
            ("(fold-left cons '() '(1 2 3))", "(((() . 1) . 2) . 3)"),
            ("(fold-right cons '() '(1 2 3))", "(1 2 3)"),
            ("(apply + 1 2 '(3 4))", "10"), ("(apply list '())", "()"),
            ("(length '(1 2 3))", "3"), ("(length '())", "0"),
            ("(list? '(1 2))", "#t"), ("(list? '(1 . 2))", "#f"), ("(list? '())", "#t"),
            ("(cadr '(1 2 3))", "2"), ("(cddr '(1 2 3))", "(3)"), ("(caddr '(1 2 3))", "3"),
            ("(caar '((1) 2))", "1"), ("(cadddr '(1 2 3 4))", "4"),
            ("(let ((p (list 1 2))) (set-car! p 9) (set-cdr! (cdr p) '(3)) p)", "(9 2 3)"),
            ("(pair? '())", "#f"), ("(null? '())", "#t"),
        ])

    def test_strings_predicates(self):
        self.check([
            ("(string-append \"ab\" \"\" \"cd\")", "\"abcd\""), ("(substring \"hello\" 1 3)", "\"el\""),
            ("(substring \"hello\" 2)", "\"llo\""),
            ("(string-length \"한글abc\")", "5"), ("(string=? \"a\" \"a\" \"a\")", "#t"),
            ("(string<? \"apple\" \"banana\")", "#t"), ("(symbol->string 'foo)", "\"foo\""),
            ("(string->symbol \"bar\")", "bar"), ("(string-upcase \"abc\")", "\"ABC\""),
            ("(number? 1/2)", "#t"), ("(number? 'a)", "#f"), ("(integer? 2.0)", "#t"), ("(integer? 1/2)", "#f"),
            ("(zero? 0)", "#t"), ("(positive? -1)", "#f"), ("(negative? -1)", "#t"),
            ("(even? 4)", "#t"), ("(odd? -3)", "#t"), ("(symbol? 'a)", "#t"), ("(symbol? \"a\")", "#f"),
            ("(string? \"a\")", "#t"), ("(boolean? #f)", "#t"), ("(boolean? 0)", "#f"),
            ("(procedure? car)", "#t"), ("(procedure? (lambda () 1))", "#t"), ("(procedure? 'car)", "#f"),
            ("(not #f)", "#t"), ("(not '())", "#f"), ("(exact? 1/2)", "#t"), ("(inexact? 0.5)", "#t"),
        ])

    def test_output(self):
        it, out = make()
        it.run('(display "a") (write "a") (newline) (display \'(1 "b"))')
        self.assertEqual(out.getvalue(), 'a"a"\n(1 b)')
        it, out = make()
        it.run(r'(write "탭\t줄\n따옴표\"") (display 1/2) (display #t) (display (list 1.5 (quote x)))')
        self.assertEqual(out.getvalue(), r'"탭\t줄\n따옴표\""' + "1/2#t(1.5 x)")


if __name__ == "__main__":
    unittest.main()
