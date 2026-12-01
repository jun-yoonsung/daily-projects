import math
import os
import tempfile
import unittest

from nbtc.data import load_csv
from nbtc.model import NaiveBayes

HERE = os.path.dirname(os.path.abspath(__file__))
SAMPLE = os.path.join(HERE, "..", "data", "inquiries.csv")

TEXTS = ["a a b", "a c", "b b d", "d e"]
LABELS = ["x", "x", "y", "y"]


class TestModel(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        rows = load_csv(SAMPLE)
        cls.sample = NaiveBayes("both", 1.0).fit([t for _, t in rows], [y for y, _ in rows])

    def test_hand_computed_probs(self):
        m = NaiveBayes("word", 1.0).fit(TEXTS, LABELS)
        # 어휘 {a,b,c,d,e} = 5, x 토큰: a3 b1 c1 (5개), y 토큰: b2 d2 e1 (5개)
        self.assertEqual(len(m.vocab), 5)
        self.assertAlmostEqual(m.log_prior("x"), math.log(0.5), delta=1e-9)
        self.assertAlmostEqual(m.log_cond("x", "a"), math.log(4 / 10), delta=1e-9)
        self.assertAlmostEqual(m.log_cond("x", "d"), math.log(1 / 10), delta=1e-9)
        self.assertAlmostEqual(m.log_cond("y", "b"), math.log(3 / 10), delta=1e-9)
        # "a d": x = .5*.4*.1 = .02, y = .5*.1*.3 = .015 → P(x) = .02/.035
        proba = dict(m.predict_proba("a d"))
        self.assertAlmostEqual(proba["x"], 0.02 / 0.035, delta=1e-9)
        # α=0.5: (3+.5)/(5+2.5)
        m2 = NaiveBayes("word", 0.5).fit(TEXTS, LABELS)
        self.assertAlmostEqual(m2.log_cond("x", "a"), math.log(3.5 / 7.5), delta=1e-9)

    def test_single_class_error(self):
        with self.assertRaisesRegex(ValueError, "클래스가 2개 이상"):
            NaiveBayes().fit(["a", "b"], ["x", "x"])

    def test_bad_alpha(self):
        for a in (0, -1):
            with self.assertRaises(ValueError):
                NaiveBayes("both", a)

    def test_save_load_roundtrip(self):
        fd, path = tempfile.mkstemp(suffix=".json")
        os.close(fd)
        try:
            self.sample.save(path)
            loaded = NaiveBayes.load(path)
            for s in ["택배가 아직도 안 왔어요", "환불해 주세요", "카드 결제 오류", "완전히 처음 보는 말"]:
                self.assertEqual(self.sample.predict_proba(s), loaded.predict_proba(s))
            self.assertEqual(loaded.vocab, self.sample.vocab)
        finally:
            os.remove(path)

    def test_proba_sums_to_one(self):
        for s in ["택배가 아직도 안 왔어요", "결제했는데 환불 가능한가요", "로그인"]:
            p = self.sample.predict_proba(s)
            self.assertAlmostEqual(sum(v for _, v in p), 1.0, delta=1e-9)
            vals = [v for _, v in p]
            self.assertEqual(vals, sorted(vals, reverse=True))
            self.assertEqual(len(p), 4)

    def test_unknown_tokens_give_prior(self):
        m = NaiveBayes("word", 1.0).fit(["a", "a b", "c"], ["x", "x", "y"])
        proba = dict(m.predict_proba("zzz qqq"))
        self.assertAlmostEqual(proba["x"], 2 / 3, delta=1e-9)
        self.assertAlmostEqual(proba["y"], 1 / 3, delta=1e-9)
        self.assertEqual(m.explain("zzz")["contributions"], [])

    def test_top_tokens(self):
        top = self.sample.top_tokens(5)
        self.assertEqual(sorted(top), ["결제", "계정", "배송", "환불"])
        for c, toks in top.items():
            self.assertEqual(len(toks), 5)
            scores = [s for _, s in toks]
            self.assertEqual(scores, sorted(scores, reverse=True))
            others = [o for o in self.sample.classes if o != c]
            t, s = toks[0]
            expect = self.sample.log_cond(c, t) - sum(self.sample.log_cond(o, t) for o in others) / len(others)
            self.assertAlmostEqual(s, expect, delta=1e-12)
        self.assertIn("c:배송", [t for t, _ in top["배송"]])

    def test_explain_contributions_sum(self):
        for s in ["카드 결제가 두 번 됐어요", "결제했는데 환불 가능한가요", "비밀번호 찾기"]:
            e = self.sample.explain(s)
            total = e["prior_diff"] + sum(v for _, _, v in e["contributions"])
            self.assertAlmostEqual(e["log_diff"], total, delta=1e-9)
            self.assertEqual(e["predicted"], e["proba"][0][0])
            self.assertEqual(e["compared"], e["proba"][1][0])
            self.assertGreaterEqual(e["log_diff"], 0)


if __name__ == "__main__":
    unittest.main()
