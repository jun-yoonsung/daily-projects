"""HTML 태그 균형 · 외부 의존성 검사 (표준 라이브러리만 사용)

외부 의존성 = 외부 URL 을 불러오는 src / <link href>. 일반 <a> 링크는 허용.

실행: python3 tools/check_html.py storyboard.html index.html
"""
import re
import sys
from html.parser import HTMLParser

VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}


class Checker(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack, self.errors = [], []

    def handle_starttag(self, tag, attrs):
        for k, v in attrs:
            if (k == "src" or (k == "href" and tag == "link")) and v and re.match(r"\s*(https?:)?//", v):
                self.errors.append(f"외부 참조: <{tag} {k}={v}> (line {self.getpos()[0]})")
        if tag not in VOID:
            self.stack.append((tag, self.getpos()[0]))

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        if not self.stack or self.stack[-1][0] != tag:
            self.errors.append(f"닫는 태그 불일치: </{tag}> (line {self.getpos()[0]}), 열린 태그: {self.stack[-1] if self.stack else None}")
            # 복구: 같은 태그까지 pop
            for i in range(len(self.stack) - 1, -1, -1):
                if self.stack[i][0] == tag:
                    del self.stack[i:]
                    break
            return
        self.stack.pop()


def check(path):
    src = open(path, encoding="utf-8").read()
    c = Checker()
    c.feed(src)
    c.close()
    errs = list(c.errors)
    if c.stack:
        errs.append(f"닫히지 않은 태그: {c.stack}")
    if not src.lstrip().lower().startswith("<!doctype html>"):
        errs.append("<!DOCTYPE html> 없음")
    if re.search(r"@import|url\(\s*['\"]?https?:", src):
        errs.append("CSS 외부 참조")
    return errs


if __name__ == "__main__":
    bad = 0
    for p in sys.argv[1:] or ["storyboard.html", "index.html"]:
        errs = check(p)
        print(("OK   " if not errs else "FAIL ") + p)
        for e in errs:
            print("   -", e)
        bad += bool(errs)
    sys.exit(1 if bad else 0)
