"""storyboard.html 이 태그가 올바르게 닫혀 있고 외부 의존성이 없는지 검사한다.
실행: python tests/check_storyboard.py  (문제가 있으면 종료 코드 1)"""
import os
import re
import sys
from html.parser import HTMLParser

VOID = {"meta", "br", "img", "hr", "input", "link", "source", "wbr", "col", "area", "base", "embed", "param", "track"}
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "storyboard.html")


class Checker(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack, self.errors = [], []

    def handle_starttag(self, tag, attrs):
        for k, v in attrs:
            if k in ("src", "href") and v and re.match(r"^(https?:)?//", v):
                self.errors.append("외부 참조: {}={}".format(k, v))
        if tag not in VOID:
            self.stack.append((tag, self.getpos()))

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        if not self.stack or self.stack[-1][0] != tag:
            self.errors.append("닫는 태그 불일치: </{}> 위치 {} (열린 태그: {})".format(
                tag, self.getpos(), self.stack[-1] if self.stack else None))
        else:
            self.stack.pop()


with open(path, encoding="utf-8") as f:
    html = f.read()
c = Checker()
c.feed(html)
c.close()
if c.stack:
    c.errors.append("닫히지 않은 태그: {}".format(c.stack))
if re.search(r"@import|url\(\s*['\"]?(https?:)?//", html):
    c.errors.append("CSS 외부 참조")
if not html.lstrip().lower().startswith("<!doctype html>"):
    c.errors.append("DOCTYPE 없음")
if c.errors:
    print("\n".join(c.errors))
    sys.exit(1)
print("storyboard.html OK: 태그 {}종 검사, 외부 의존성 없음".format(len(set(re.findall(r"<([a-z0-9]+)", html)))))
