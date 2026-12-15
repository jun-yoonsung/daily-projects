import re
import unittest

from tests.helpers import balance_errors
from mdconv import convert, slugify


class TocTest(unittest.TestCase):
    def test_slugs(self):
        out = convert("# Hello World!\n## 설치 방법\n## 설치 방법\n## 설치 방법\n### `코드` *강조*")
        ids = re.findall(r'<h\d id="([^"]*)"', out)
        self.assertEqual(ids, ["hello-world", "설치-방법", "설치-방법-1", "설치-방법-2", "코드-강조"])
        self.assertEqual(slugify("!!!"), "section")
        self.assertEqual(slugify("  A  b-C "), "a-b-c")

    def test_toc_nested(self):
        out = convert("# 개요\n## 설치\n### 요구 사항\n## 사용법\n", toc=True)
        nav = out[: out.index("</nav>") + 6]
        self.assertEqual(
            nav,
            '<nav class="toc">\n<ul>\n<li><a href="#개요">개요</a>\n<ul>\n'
            '<li><a href="#설치">설치</a>\n<ul>\n<li><a href="#요구-사항">요구 사항</a></li>\n</ul>\n</li>\n'
            '<li><a href="#사용법">사용법</a></li>\n</ul>\n</li>\n</ul>\n</nav>',
        )
        self.assertEqual(balance_errors(out), [])
        hrefs = re.findall(r'href="#([^"]*)"', nav)
        ids = re.findall(r'<h\d id="([^"]*)"', out)
        self.assertEqual(hrefs, ids)
        self.assertEqual(convert("본문만", toc=True), "<p>본문만</p>\n")


if __name__ == "__main__":
    unittest.main()
