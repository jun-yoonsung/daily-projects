import os
import random
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from lsys.grammar import LSystem, LSystemError, parse_rules, probabilities  # noqa: E402


class ParseTest(unittest.TestCase):
    def test_deterministic(self):
        r = parse_rules(["F=F+F-F", " X = F[+X]-X "])
        self.assertEqual(r, {"F": [(1.0, "F+F-F")], "X": [(1.0, "F[+X]-X")]})

    def test_stochastic(self):
        r = parse_rules(["F=(1)F[+F]F", "F=(3)F[-F]F"])
        self.assertEqual(r["F"], [(1.0, "F[+F]F"), (3.0, "F[-F]F")])
        self.assertEqual(probabilities(r, "F"), [0.25, 0.75])

    def test_errors(self):
        cases = [
            (["FF+F"], "규칙 1 'FF+F': '=' 가 없습니다"),
            (["=F"], "규칙 1 '=F': '=' 왼쪽에 기호가 없습니다"),
            (["F=F", "FG=F"], "규칙 2 'FG=F': 기호는 한 글자여야 합니다"),
            (["F=(0)F"], "가중치는 0보다 큰"),
            (["F=(-2)F"], "가중치는 0보다 큰"),
            (["F=(abc)F"], "가중치 'abc' 가 숫자가 아닙니다"),
            (["F=(2F"], "')' 가 없습니다"),
            (["F=FF", "F=F"], "규칙 2 'F=F': 기호 'F' 의 결정적 규칙이 이미 있습니다"),
            (["F=(1)FF", "F=F"], "섞을 수 없습니다"),
            (["F=FF", "F=(1)F"], "섞을 수 없습니다"),
        ]
        for rules, msg in cases:
            with self.subTest(rules=rules):
                with self.assertRaises(LSystemError) as cm:
                    parse_rules(rules)
                self.assertIn(msg, str(cm.exception))
        with self.assertRaises(LSystemError):
            LSystem.from_strings("  ", ["F=F"])


class ExpandTest(unittest.TestCase):
    def test_algae(self):
        ls = LSystem.from_strings("A", ["A=AB", "B=A"])
        lengths = [len(s) for s in ls.expand_iter(7)]
        self.assertEqual(lengths, [1, 2, 3, 5, 8, 13, 21, 34])
        self.assertEqual(ls.expand(4), "ABAABABA")

    def test_identity_and_count(self):
        ls = LSystem.from_strings("F[+-]|X", ["F=FF"])
        self.assertEqual(ls.expand(1), "FF[+-]|X")
        koch = LSystem.from_strings("F", ["F=F+F-F-F+F"])
        s = koch.expand(3)
        self.assertEqual(s.count("F"), 125)
        self.assertEqual(s.count("+") + s.count("-"), 4 * (1 + 5 + 25))

    def test_seed_reproducible(self):
        ls = LSystem.from_strings("F", ["F=(1)F[+F]F[-F]F", "F=(1)F[+F]F", "F=(1)F[-F]F"])
        a = ls.expand(4, seed=7)
        b = ls.expand(4, seed=7)
        c = ls.expand(4, seed=8)
        self.assertEqual(a, b)
        self.assertNotEqual(a, c)
        # 가중치 1:3 선택 비율
        w = LSystem.from_strings("X" * 10000, ["X=(1)a", "X=(3)b"])
        out = w.expand(1, seed=123)
        self.assertEqual(len(out), 10000)
        self.assertAlmostEqual(out.count("b") / 10000, 0.75, delta=0.02)
        # 결정적 + 확률적 섞인 시스템도 결정적 규칙은 그대로 적용
        m = LSystem.from_strings("XY", ["X=(1)a", "X=(1)b", "Y=yy"])
        self.assertIn(m.expand(1, seed=random.randint(0, 99)), ("ayy", "byy"))

    def test_max_length(self):
        ls = LSystem.from_strings("F", ["F=FF"])
        self.assertEqual(len(ls.expand(9, max_len=1000)), 512)
        with self.assertRaises(LSystemError) as cm:
            ls.expand(10, max_len=1000)
        self.assertIn("최대 길이(1,000)를 넘습니다 (반복 10)", str(cm.exception))
        st = LSystem.from_strings("F", ["F=(1)FF", "F=(1)FFF"])
        with self.assertRaises(LSystemError) as cm:
            st.expand(20, max_len=1000)
        self.assertIn("최대 길이", str(cm.exception))
        with self.assertRaises(LSystemError):
            ls.expand(-1)


if __name__ == "__main__":
    unittest.main()
