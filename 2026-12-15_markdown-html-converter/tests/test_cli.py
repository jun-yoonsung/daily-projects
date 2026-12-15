import os
import re
import subprocess
import sys
import tempfile
import unittest

from tests.helpers import ROOT, balance_errors

GUIDE = os.path.join(ROOT, "examples", "guide.md")


def run(*args, stdin=None):
    return subprocess.run([sys.executable, "-m", "mdconv", *args], cwd=ROOT, input=stdin,
                          capture_output=True, text=True, encoding="utf-8")


class CliTest(unittest.TestCase):
    def test_basic_and_stdin(self):
        r = run(GUIDE)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(r.stdout.startswith('<h1 id="mdconv-사용-안내">mdconv 사용 안내</h1>'))
        self.assertIn("<table>", r.stdout)
        self.assertEqual(balance_errors(r.stdout), [])
        r = run("-", stdin="# 안녕\n*표준 입력*")
        self.assertEqual(r.returncode, 0)
        self.assertEqual(r.stdout, '<h1 id="안녕">안녕</h1>\n<p><em>표준 입력</em></p>\n')

    def test_standalone(self):
        with tempfile.TemporaryDirectory() as d:
            out = os.path.join(d, "sub", "guide.html")
            r = run(GUIDE, "--standalone", "--toc", "--title", "안내", "-o", out)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertRegex(r.stdout, r"저장: .*guide\.html \(블록 \d+개, 제목 7개, [\d,]+ 바이트\)")
            with open(out, encoding="utf-8") as f:
                page = f.read()
        self.assertTrue(page.startswith("<!DOCTYPE html>"))
        self.assertIn("<title>안내</title>", page)
        self.assertIn("<style>", page)
        self.assertIn('<nav class="toc">', page)
        self.assertNotRegex(page, r'src="https?:')  # 불러오는 외부 리소스 없음 (본문 a 링크는 탐색용이라 허용)
        self.assertNotIn("<link", page)
        self.assertNotIn("<script", page)
        self.assertEqual(balance_errors(page), [])
        for hid in re.findall(r'<a href="#([^"]+)">', page):
            self.assertIn(f'id="{hid}"', page)

    def test_errors(self):
        r = run("없는파일.md")
        self.assertEqual(r.returncode, 1)
        self.assertIn("오류: 파일을 찾을 수 없습니다: 없는파일.md", r.stderr)
        self.assertNotIn("Traceback", r.stderr)
        r = run()
        self.assertEqual(r.returncode, 2)
        self.assertIn("오류", r.stderr)
        r = run(ROOT)
        self.assertEqual(r.returncode, 1)
        self.assertNotIn("Traceback", r.stderr)

    def test_stats(self):
        r = run(GUIDE, "--stats")
        self.assertEqual(r.returncode, 0)
        self.assertEqual(
            r.stdout,
            "블록: heading 7, paragraph 16, list 3, item 8, code 1, blockquote 2, table 1, hr 1\n"
            "제목 7개 · 링크 3개 · 이미지 1개 · 단어 115개\n",
        )

    def test_ast(self):
        src = "1. 설치\n\n   ```bash\n   make\n   ```\n2. 실행\n"
        r = run("-", "--ast", stdin=src)
        self.assertEqual(r.returncode, 0)
        self.assertEqual(
            r.stdout,
            "document\n  list (ordered, start=1, loose)\n    item\n      paragraph '설치'\n"
            "      code (bash) 1줄\n    item\n      paragraph '실행'\n",
        )


if __name__ == "__main__":
    unittest.main()
