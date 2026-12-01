import unittest

from nbtc.tokenizer import tokenize


class TestTokenize(unittest.TestCase):
    def test_word(self):
        self.assertEqual(tokenize("택배가 아직도 안 왔어요!!", "word"), ["택배가", "아직도", "안", "왔어요"])
        self.assertEqual(tokenize("Login ERROR, 2번", "word"), ["login", "error", "2번"])

    def test_char(self):
        self.assertEqual(tokenize("택배", "char"), ["<택", "택배", "배>"])

    def test_both(self):
        toks = tokenize("택배 조회", "both")
        self.assertIn("w:택배", toks)
        self.assertIn("w:조회", toks)
        self.assertIn("c:<택", toks)
        self.assertIn("c:회>", toks)
        self.assertTrue(all(t.startswith(("w:", "c:")) for t in toks))
        self.assertEqual(len(toks), 2 + 3 + 3)

    def test_bad_mode(self):
        with self.assertRaises(ValueError):
            tokenize("abc", "trigram")


if __name__ == "__main__":
    unittest.main()
