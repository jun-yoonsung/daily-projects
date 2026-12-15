import random
import unittest

from tests.helpers import balance_errors
from mdconv import convert, standalone


class SafetyTest(unittest.TestCase):
    def test_escape(self):
        out = convert('<script>alert(1)</script>\n\na & b < c [t](/u "따옴\\"표")')
        self.assertNotIn("<script", out)
        self.assertIn("&lt;script&gt;alert(1)&lt;/script&gt;", out)
        self.assertIn("a &amp; b &lt; c", out)
        self.assertIn('title="따옴&quot;표"', out)
        self.assertNotIn("<img", convert('<img src=x onerror="alert(1)">'))
        # 속성 탈출 시도
        out = convert('[x](/a"onmouseover="alert(1))')
        self.assertIn('href="/a&quot;onmouseover=&quot;alert(1)"', out)

    def test_unsafe_urls(self):
        for src in ("[x](javascript:alert(1))", "[x]( JavaScript:alert(1))", "[x](data:text/html,<b>)",
                    "[x](<java\tscript:alert(1)>)", "[x](VBScript:msgbox)", "<javascript:alert(1)>"):
            out = convert(src)
            self.assertIn('href="#"', out, src)
            self.assertNotIn("javascript:", out.lower().split("</a>")[0].split(">")[0], src)
        out = convert("![x](data:image/png;base64,AAA)")
        self.assertIn('src="data:image/png;base64,AAA"', out)
        self.assertIn('src="#"', convert("![x](data:image/svg+xml,<svg>)"))
        self.assertIn('href="https://ok.com"', convert("[x](https://ok.com)"))

    def test_fuzz_balanced(self):
        rng = random.Random(20261215)
        pieces = ["*", "**", "_", "__", "~~", "`", "``", "[", "]", "(", ")", "![", "<", ">", "\\", "#", "# ",
                  "- ", "* ", "1. ", "> ", "| ", " | ", "|---|", "```", "~~~", "---", "\n", "\n\n", "  \n",
                  "    ", "  ", "글자", "word", "a", "_b_", "[x](y)", "<https://z>", "<script>", "&", '"', "- [ ] ",
                  "\t", "x|y", ":-:", "javascript:"]
        for t in range(500):
            src = "".join(rng.choice(pieces) for _ in range(rng.randint(1, 60)))
            out = convert(src, toc=bool(t % 2))
            errs = balance_errors(out)
            self.assertEqual(errs, [], f"입력 {src!r}\n출력 {out!r}")
            self.assertNotIn("<script", out.lower())
            if t % 50 == 0:
                page, _ = standalone(src, toc=True)
                self.assertEqual(balance_errors(page), [])


if __name__ == "__main__":
    unittest.main()
