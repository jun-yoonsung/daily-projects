import random
import unittest

from hufz import analyze_bytes, compress_bytes


class TestAnalyze(unittest.TestCase):
    def test_uniform_four(self):
        r = analyze_bytes(b"abcd" * 25)
        self.assertAlmostEqual(r["entropy"], 2.0, places=12)
        self.assertAlmostEqual(r["avg_code_length"], 2.0, places=12)
        self.assertAlmostEqual(r["efficiency"], 1.0, places=12)
        self.assertEqual(r["distinct"], 4)

    def test_bounds_and_predicted_size(self):
        rng = random.Random(13)
        for _ in range(100):
            k = rng.randint(2, 256)
            syms = rng.sample(range(256), k)
            weights = [rng.random() ** 3 + 0.01 for _ in syms]
            data = bytes(rng.choices(syms, weights, k=rng.randint(k, 3000)))
            r = analyze_bytes(data)
            if r["distinct"] < 2:
                continue
            self.assertLessEqual(r["entropy"], r["avg_code_length"] + 1e-12)
            self.assertLess(r["avg_code_length"], r["entropy"] + 1)
            self.assertEqual(r["predicted_size"], len(compress_bytes(data)))

    def test_rows_sorted_and_labels(self):
        r = analyze_bytes(b"aaab \n")
        self.assertEqual(r["symbols"][0]["label"], "'a'")
        counts = [row["count"] for row in r["symbols"]]
        self.assertEqual(counts, sorted(counts, reverse=True))
        labels = {row["label"] for row in r["symbols"]}
        self.assertIn("' '", labels)
        self.assertIn("\\n", labels)

    def test_empty(self):
        r = analyze_bytes(b"")
        self.assertEqual(r["predicted_size"], 19)
        self.assertIsNone(r["efficiency"])


if __name__ == "__main__":
    unittest.main()
