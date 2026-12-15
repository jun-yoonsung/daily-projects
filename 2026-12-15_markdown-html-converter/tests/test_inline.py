import unittest

from tests.helpers import balance_errors  # noqa: F401
from mdconv import convert


def inl(src):
    out = convert(src)
    assert out.startswith("<p>") and out.endswith("</p>\n"), out
    return out[3:-5]


class InlineTest(unittest.TestCase):
    def test_emphasis(self):
        self.assertEqual(inl("*기울임* **굵게**"), "<em>기울임</em> <strong>굵게</strong>")
        self.assertEqual(inl("_기울임_ __굵게__"), "<em>기울임</em> <strong>굵게</strong>")
        self.assertEqual(inl("***둘다***"), "<em><strong>둘다</strong></em>")
        self.assertEqual(inl("**굵게 *안쪽* 굵게**"), "<strong>굵게 <em>안쪽</em> 굵게</strong>")
        self.assertEqual(inl("단어*안*쪽"), "단어<em>안</em>쪽")

    def test_emphasis_edge(self):
        self.assertEqual(inl("snake_case_name"), "snake_case_name")
        self.assertEqual(inl("2 * 3 * 4"), "2 * 3 * 4")
        self.assertEqual(inl("**열림만"), "**열림만")
        self.assertEqual(inl("*a **b** c*"), "<em>a <strong>b</strong> c</em>")
        self.assertEqual(inl("*a_"), "*a_")
        self.assertEqual(inl("**a*"), "*<em>a</em>")
        self.assertEqual(inl("~~취소~~ ~한개~"), "<del>취소</del> ~한개~")

    def test_code_span(self):
        self.assertEqual(inl("`a<b`"), "<code>a&lt;b</code>")
        self.assertEqual(inl("`` a`b ``"), "<code>a`b</code>")
        self.assertEqual(inl("`*x*` *y*"), "<code>*x*</code> <em>y</em>")
        self.assertEqual(inl("짝 ` 없음"), "짝 ` 없음")
        self.assertEqual(inl("``둘` 불일치"), "``둘` 불일치")

    def test_escapes(self):
        self.assertEqual(inl("\\*별\\*"), "*별*")
        self.assertEqual(convert("\\# x"), "<p># x</p>\n")
        self.assertEqual(inl("\\\\"), "\\")
        self.assertEqual(inl("\\가"), "\\가")
        self.assertEqual(inl("\\_a\\_"), "_a_")

    def test_links_images(self):
        self.assertEqual(inl('[링크](https://a.com "제목")'), '<a href="https://a.com" title="제목">링크</a>')
        self.assertEqual(inl("![고양이](cat.png)"), '<img src="cat.png" alt="고양이" />')
        self.assertEqual(inl("<https://b.com>"), '<a href="https://b.com">https://b.com</a>')
        self.assertEqual(inl("<me@x.org>"), '<a href="mailto:me@x.org">me@x.org</a>')
        self.assertEqual(inl("[*강조* 링크](/x)"), '<a href="/x"><em>강조</em> 링크</a>')
        self.assertEqual(inl("[위키](https://w.org/a_(b))"), '<a href="https://w.org/a_(b)">위키</a>')
        self.assertEqual(inl("![*굵은* 대체](a.png)"), '<img src="a.png" alt="굵은 대체" />')
        self.assertEqual(inl("[괄호만]"), "[괄호만]")
        self.assertEqual(inl("[닫히지](않음"), "[닫히지](않음")
        self.assertEqual(inl("[a](<b c.html>)"), '<a href="b c.html">a</a>')
        self.assertEqual(inl("[바깥 [안쪽](/i)](/o)"), '<a href="/o">바깥 [안쪽](/i)</a>')

    def test_hard_break(self):
        self.assertEqual(inl("줄1  \n줄2"), "줄1<br />\n줄2")
        self.assertEqual(inl("줄1\\\n줄2"), "줄1<br />\n줄2")
        self.assertEqual(inl("줄1 \n줄2"), "줄1\n줄2")
        self.assertEqual(convert("끝   "), "<p>끝</p>\n")


if __name__ == "__main__":
    unittest.main()
