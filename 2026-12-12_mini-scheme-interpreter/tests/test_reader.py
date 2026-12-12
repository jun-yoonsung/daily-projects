import unittest
from fractions import Fraction

from helpers import ROOT  # noqa: F401
from scheme import NIL, Pair, ReadError, Symbol, read_all, to_write


class ReaderTest(unittest.TestCase):
    def test_atoms_roundtrip(self):
        src = r"""(define x '(1 2.5 -3 1/3 "a\"b\n" #t #f sym (a . b)))"""
        expr = read_all(src)[0]
        data = expr.cdr.cdr.car.cdr.car  # (quote <data>) 의 <data>
        items = []
        x = data
        while x is not NIL:
            items.append(x.car)
            x = x.cdr
        self.assertEqual(items[0], 1)
        self.assertIs(type(items[0]), int)
        self.assertEqual(items[1], 2.5)
        self.assertEqual(items[2], -3)
        self.assertEqual(items[3], Fraction(1, 3))
        self.assertEqual(items[4], 'a"b\n')
        self.assertIs(items[5], True)
        self.assertIs(items[6], False)
        self.assertIs(items[7], Symbol("sym"))
        self.assertIsInstance(items[8], Pair)
        self.assertIs(items[8].cdr, Symbol("b"))
        self.assertEqual(to_write(data), r"""(1 2.5 -3 1/3 "a\"b\n" #t #f sym (a . b))""")
        # 다시 읽어도 같은 표기
        self.assertEqual(to_write(read_all(to_write(data))[0]), to_write(data))
        self.assertEqual(to_write(read_all("6/3")[0]), "2")

    def test_quote_comment(self):
        src = "; 주석 줄\n'x ; 끝 주석\n`(a ,b ,@c)"
        exprs = read_all(src)
        self.assertEqual(len(exprs), 2)
        self.assertEqual(to_write(exprs[0]), "(quote x)")
        self.assertEqual(to_write(exprs[1]), "(quasiquote (a (unquote b) (unquote-splicing c)))")
        self.assertEqual(to_write(read_all("''a")[0]), "(quote (quote a))")

    def test_errors_with_position(self):
        cases = [
            ("(define x (+ 1 2)\n(display x)\n", 3, 1, "닫히지 않은 괄호", True),
            ("(+ 1 2))", 1, 8, "짝이 맞지 않는 ')'", False),
            ("(a . )", 1, 6, "점(.) 뒤에 값이 하나 필요합니다", False),
            ("(. a)", 1, 2, "점(.) 앞에 값이 필요합니다", False),
            ("(a . b c)", 1, 8, "점(.) 뒤에는 값이 하나만", False),
            ('(display "abc)\n', 1, 10, "끝나지 않은 문자열", True),
            ("'", 1, 2, "인용(') 뒤에 값이 필요합니다", True),
            ("#q", 1, 1, "알 수 없는 # 표기", False),
            ("1/0", 1, 1, "분모가 0", False),
        ]
        for src, line, col, msg, incomplete in cases:
            with self.subTest(src=src):
                with self.assertRaises(ReadError) as cm:
                    read_all(src)
                e = cm.exception
                self.assertIn(msg, e.message)
                self.assertEqual((e.line, e.col), (line, col))
                self.assertEqual(e.incomplete, incomplete)
        with self.assertRaises(ReadError) as cm:
            read_all("(define x (+ 1 2)\n(display x)\n")
        self.assertIn("(1:1 에서 시작)", cm.exception.message)
        self.assertTrue(cm.exception.format().startswith("읽기 오류 [3:1]"))


if __name__ == "__main__":
    unittest.main()
