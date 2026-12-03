import itertools
import random
import unittest
from fractions import Fraction

from hufz.codes import canonical_codes, code_lengths, code_str, count_freq


class TestCodes(unittest.TestCase):
    def test_abracadabra_optimal(self):
        freq = count_freq(b"abracadabra")
        self.assertEqual([freq[ord(c)] for c in "abrcd"], [5, 2, 2, 1, 1])
        lengths = code_lengths(freq)
        self.assertEqual(sum(freq[s] * l for s, l in lengths.items()), 23)
        self.assertTrue(all(l >= 1 for l in lengths.values()))
        self.assertEqual(lengths[ord("a")], 1)

    def test_kraft_equality(self):
        rng = random.Random(1)
        for _ in range(200):
            k = rng.randint(2, 256)
            freq = {s: rng.randint(1, 1000) for s in rng.sample(range(256), k)}
            lengths = code_lengths(freq)
            self.assertEqual(len(lengths), k)
            self.assertEqual(sum(Fraction(1, 2 ** l) for l in lengths.values()), 1)

    def test_prefix_free_and_deterministic(self):
        rng = random.Random(2)
        for _ in range(100):
            data = bytes(rng.randrange(40) for _ in range(rng.randint(2, 500)))
            freq = count_freq(data)
            c1 = canonical_codes(code_lengths(freq))
            c2 = canonical_codes(code_lengths(list(freq)))
            self.assertEqual(c1, c2)
            strs = sorted(code_str(c, l) for c, l in c1.values())
            for a, b in zip(strs, strs[1:]):  # 정렬 후 인접 쌍만 보면 접두사 관계를 모두 잡는다
                self.assertFalse(b.startswith(a), (a, b))
            self.assertEqual(len(set(strs)), len(strs))

    def test_canonical_assignment_rule(self):
        codes = canonical_codes({ord("a"): 1, ord("b"): 3, ord("c"): 3, ord("d"): 3, ord("r"): 3})
        got = {chr(s): code_str(c, l) for s, (c, l) in codes.items()}
        self.assertEqual(got, {"a": "0", "b": "100", "c": "101", "d": "110", "r": "111"})

    def test_single_and_empty(self):
        self.assertEqual(code_lengths(count_freq(b"")), {})
        self.assertEqual(code_lengths(count_freq(b"zzzz")), {ord("z"): 1})

    def test_matches_bruteforce_optimum(self):
        rng = random.Random(3)
        for _ in range(60):
            n = rng.randint(2, 6)
            weights = [rng.randint(1, 30) for _ in range(n)]
            freq = dict(enumerate(weights))
            lengths = code_lengths(freq)
            got = sum(weights[s] * l for s, l in lengths.items())
            best = None
            for ls in itertools.product(range(1, n), repeat=n):
                if sum(Fraction(1, 2 ** l) for l in ls) <= 1:
                    cost = sum(w * l for w, l in zip(weights, ls))
                    best = cost if best is None else min(best, cost)
            self.assertEqual(got, best, weights)


if __name__ == "__main__":
    unittest.main()
