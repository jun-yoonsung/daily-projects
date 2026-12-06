import os
import re
import unittest
from html.parser import HTMLParser

from helpers import PKG_DIR

VOID = {"meta", "br", "img", "hr", "input", "link"}


class _Checker(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack, self.errors = [], []

    def handle_starttag(self, tag, attrs):
        if tag not in VOID:
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if not self.stack or self.stack[-1] != tag:
            self.errors.append(f"닫는 태그 불일치: </{tag}> (열린: {self.stack[-1:]})")
        else:
            self.stack.pop()


class TestStoryboard(unittest.TestCase):
    def test_valid_html(self):
        with open(os.path.join(PKG_DIR, "storyboard.html"), encoding="utf-8") as f:
            html = f.read()
        c = _Checker()
        c.feed(html)
        self.assertEqual(c.errors, [])
        self.assertEqual(c.stack, [])
        self.assertIsNone(re.search(r"""(src|href)\s*=\s*["']?(https?:)?//""", html))
        self.assertGreaterEqual(html.count('class="scene"'), 6)


if __name__ == "__main__":
    unittest.main()
