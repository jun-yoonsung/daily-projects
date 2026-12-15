import unittest

from tests.helpers import balance_errors  # noqa: F401  (경로 설정)
from mdconv import convert


class BlockTest(unittest.TestCase):
    def test_headings(self):
        for lv in range(1, 7):
            self.assertEqual(convert("#" * lv + " 제목"), f'<h{lv} id="제목">제목</h{lv}>\n')
        self.assertEqual(convert("#제목"), "<p>#제목</p>\n")
        self.assertEqual(convert("####### x"), "<p>####### x</p>\n")
        self.assertEqual(convert("## 닫는 기호 ##"), '<h2 id="닫는-기호">닫는 기호</h2>\n')
        self.assertEqual(convert("# C#"), '<h1 id="c">C#</h1>\n')

    def test_paragraphs(self):
        out = convert("첫 줄\n둘째 줄\n\n두 번째 문단")
        self.assertEqual(out, "<p>첫 줄\n둘째 줄</p>\n<p>두 번째 문단</p>\n")

    def test_hr(self):
        for src in ("---", "* * *", "___", " - - -"):
            self.assertEqual(convert(src), "<hr />\n", src)
        self.assertEqual(convert("문단\n---"), "<p>문단</p>\n<hr />\n")
        self.assertEqual(convert("--"), "<p>--</p>\n")

    def test_fenced_code(self):
        src = "```python\nx = '<b>'\n# 제목 아님\n\ny = 1\n```\n"
        self.assertEqual(
            convert(src),
            '<pre><code class="language-python">x = \'&lt;b&gt;\'\n# 제목 아님\n\ny = 1\n</code></pre>\n',
        )
        self.assertEqual(convert("~~~\n*a*\n~~~"), "<pre><code>*a*\n</code></pre>\n")
        self.assertEqual(convert("```\n끝 없음\n# x"), "<pre><code>끝 없음\n# x\n</code></pre>\n")
        # 짧은 닫는 펜스는 닫지 못한다
        self.assertEqual(convert("````\n```\n````"), "<pre><code>```\n</code></pre>\n")


class ContainerTest(unittest.TestCase):
    def test_blockquote(self):
        out = convert("> 인용\n> > 중첩\n>\n> - 목록\n> # 제목")
        self.assertIn("<blockquote>\n<p>인용</p>\n<blockquote>\n<p>중첩</p>\n</blockquote>", out)
        self.assertIn("<ul>\n<li>목록</li>\n</ul>", out)
        self.assertIn('<h1 id="제목">제목</h1>\n</blockquote>', out)
        self.assertEqual(convert("> 지연\n연속"), "<blockquote>\n<p>지연\n연속</p>\n</blockquote>\n")

    def test_lists(self):
        self.assertEqual(convert("- a\n- b"), "<ul>\n<li>a</li>\n<li>b</li>\n</ul>\n")
        self.assertEqual(convert("* a\n+ b"), "<ul>\n<li>a</li>\n</ul>\n<ul>\n<li>b</li>\n</ul>\n")
        self.assertEqual(convert("3. 셋\n4. 넷"), '<ol start="3">\n<li>셋</li>\n<li>넷</li>\n</ol>\n')
        out = convert("- 상위\n  - 하위1\n  - 하위2\n- 다음")
        self.assertEqual(out, "<ul>\n<li>상위\n<ul>\n<li>하위1</li>\n<li>하위2</li>\n</ul>\n</li>\n<li>다음</li>\n</ul>\n")
        out = convert("1. 하나\n   1. 하위\n2. 둘")
        self.assertEqual(out, "<ol>\n<li>하나\n<ol>\n<li>하위</li>\n</ol>\n</li>\n<li>둘</li>\n</ol>\n")

    def test_tight_loose(self):
        self.assertEqual(convert("- a\n- b"), "<ul>\n<li>a</li>\n<li>b</li>\n</ul>\n")
        self.assertEqual(convert("- a\n\n- b"), "<ul>\n<li>\n<p>a</p>\n</li>\n<li>\n<p>b</p>\n</li>\n</ul>\n")
        # 목록 뒤 빈 줄 + 문단은 목록을 느슨하게 만들지 않는다
        self.assertEqual(convert("- a\n- b\n\n끝"), "<ul>\n<li>a</li>\n<li>b</li>\n</ul>\n<p>끝</p>\n")

    def test_item_children(self):
        src = "1. 설치\n\n   ```bash\n   pip install x\n   ```\n\n   두 번째 문단\n2. 실행"
        out = convert(src)
        self.assertEqual(
            out,
            "<ol>\n<li>\n<p>설치</p>\n<pre><code class=\"language-bash\">pip install x\n</code></pre>\n"
            "<p>두 번째 문단</p>\n</li>\n<li>\n<p>실행</p>\n</li>\n</ol>\n",
        )

    def test_task_list(self):
        out = convert("- [ ] 할 일\n- [x] 완료\n- [X] 대문자")
        self.assertEqual(
            out,
            '<ul class="task-list">\n<li><input type="checkbox" disabled /> 할 일</li>\n'
            '<li><input type="checkbox" disabled checked /> 완료</li>\n'
            '<li><input type="checkbox" disabled checked /> 대문자</li>\n</ul>\n',
        )
        self.assertEqual(convert("- [링크](/a)"), '<ul>\n<li><a href="/a">링크</a></li>\n</ul>\n')


class TableTest(unittest.TestCase):
    def test_table(self):
        src = "| 이름 | 점수 | 비고 |\n|:--|--:|:-:|\n| 가 | **10** |\n| a \\| b | 3 | 끝 |"
        out = convert(src)
        self.assertEqual(
            out,
            "<table>\n<thead>\n<tr>"
            '<th style="text-align:left">이름</th><th style="text-align:right">점수</th><th style="text-align:center">비고</th>'
            "</tr>\n</thead>\n<tbody>\n"
            '<tr><td style="text-align:left">가</td><td style="text-align:right"><strong>10</strong></td><td style="text-align:center"></td></tr>\n'
            '<tr><td style="text-align:left">a | b</td><td style="text-align:right">3</td><td style="text-align:center">끝</td></tr>\n'
            "</tbody>\n</table>\n",
        )
        self.assertIn("<th>a</th><th>b</th>", convert("a | b\n--- | ---\n1 | 2"))

    def test_not_table(self):
        self.assertEqual(convert("| a | b |\n|---|\n| 1 | 2 |"), "<p>| a | b |\n|---|\n| 1 | 2 |</p>\n")
        self.assertEqual(convert("| a | b |\n| 1 | 2 |"), "<p>| a | b |\n| 1 | 2 |</p>\n")


if __name__ == "__main__":
    unittest.main()
