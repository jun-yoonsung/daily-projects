#!/usr/bin/env python3
"""Playwright 화면 확인: 주요 사용 흐름을 실제로 클릭·입력해 인수 기준을 확인한다.

사용법: (저장소 루트에서) python3 -m http.server 8765 &  →  python3 <프로젝트>/tests/e2e_check.py
환경 변수: BASE(기본 http://localhost:8765/2027-01-01_lunar-anniversary-helper/),
          AXE_PATH(axe-core axe.min.js 위치, 없으면 접근성 검사 건너뜀), SHOTS(캡처 폴더)
오늘 날짜는 ?today=2027-01-01 로 고정한다.
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.environ.get("BASE", "http://localhost:8765/2027-01-01_lunar-anniversary-helper/")
URL = BASE + "?today=2027-01-01"
SHOTS = os.environ.get("SHOTS", "/tmp/lunar-shots")
AXE = os.environ.get("AXE_PATH", "/tmp/axe/node_modules/axe-core/axe.min.js")
os.makedirs(SHOTS, exist_ok=True)

results = []


def ok(name, cond, detail=""):
    results.append((name, bool(cond), detail))
    print(("통과 " if cond else "실패 ") + name + (f" — {detail}" if detail and not cond else ""))


def add(pg, name, month, day, kind="birthday", leap=False, eve=False):
    if pg.is_visible("#open-form"):
        pg.click("#open-form")
    pg.fill("#f-name", name)
    pg.select_option("#f-kind", kind)
    pg.fill("#f-month", str(month))
    pg.fill("#f-day", str(day))
    pg.set_checked("#f-leap", leap)
    if kind == "memorial":
        pg.set_checked("#f-eve", eve)
    pg.click("#f-submit")


def main():
    samples = json.load(open(os.path.join(HERE, "fixtures", "samples.json"), encoding="utf-8"))["rows"]
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1100, "height": 900}, accept_downloads=True)
        ctx.grant_permissions(["clipboard-read", "clipboard-write"])
        pg = ctx.new_page()
        errors = []
        pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
        pg.on("pageerror", lambda e: errors.append(str(e)))

        # U3 불러오는 중 → 오류 → 다시 시도
        pg.route("**/data/lunar.json", lambda r: r.abort())
        pg.goto(URL)
        pg.wait_for_selector("#status.error")
        ok("U3 불러오기 실패 시 오류 문구·다시 시도 버튼", "불러오지 못했어요" in pg.inner_text("#status") and pg.is_visible("#status button"))
        pg.unroute("**/data/lunar.json")
        pg.click("#status button")
        pg.wait_for_selector("#empty:not([hidden])")
        ok("U3 다시 시도 후 정상 화면", pg.inner_text("#status").strip() == "")
        errors.clear()  # 일부러 막은 요청의 오류는 세지 않음

        # U2 빈 상태
        ok("U2 빈 상태 안내·예시 버튼", pg.is_visible("#empty") and pg.is_visible("#example-btn") and pg.is_hidden("#shared-banner"))
        ok("오늘 표시(음력)", "음력 2026년 11월 24일" in pg.inner_text("#today"))
        ok("생일 종류에서는 전날 저녁 옵션 숨김", pg.is_hidden("#eve-wrap"))

        # U4 잘못된 입력
        pg.fill("#f-month", "13")
        pg.fill("#f-day", "31")
        pg.click("#f-submit")
        ok("U4 이름·월·일 오류 문구, 추가 안 됨",
           pg.inner_text("#e-name") and "1–12" in pg.inner_text("#e-month") and "1–30" in pg.inner_text("#e-day")
           and pg.is_hidden("#list-area") and pg.get_attribute("#f-month", "aria-invalid") == "true")

        # A4 / U1 기념일 등록 — 입력 3칸 + 버튼 1번
        pg.fill("#f-name", "어머니 생신")
        pg.fill("#f-month", "3")
        pg.fill("#f-day", "12")
        pg.click("#f-submit")
        card = pg.locator(".card").first
        rows = card.locator("tbody tr")
        ok("A4 카드 생성·10년 표", rows.count() == 10 and "2027.04.18 (일)" in rows.nth(0).inner_text()
           and "D-107" in rows.nth(0).inner_text() and "2036" in rows.nth(9).inner_text())
        ok("U1 입력 3칸 + 버튼 1번으로 완료", pg.is_hidden("#empty") and pg.locator(".card").count() == 1)
        ok("오류 문구 사라짐", pg.inner_text("#e-name") == "")
        ok("추가 뒤 포커스가 새 카드로", pg.evaluate("document.activeElement.getAttribute('aria-label')") == "어머니 생신")
        ok("추가 뒤 양식 접힘·다시 펼치기 버튼", pg.is_hidden("#add-form") and pg.is_visible("#open-form"))
        pg.click("#open-form")
        ok("펼치기 누르면 양식·이름 칸 포커스", pg.is_visible("#add-form") and pg.evaluate("document.activeElement.id") == "f-name"
           and pg.get_attribute("#open-form", "aria-expanded") == "true")

        # A5 30일 규칙 + 제사 전날
        add(pg, "할아버지 제사", 11, 30, kind="memorial", eve=True)
        c2 = pg.locator('.card[aria-label="할아버지 제사"]')
        t = c2.inner_text()
        ok("A5 그믐으로 당김 표시", "그믐으로 당김(29일)" in t, t[:300])
        ok("제사 전날 저녁: 지내는 날·기일 함께", "지내는 날(전날 저녁)" in t and "2027.01.06 (수)" in t and "기일 01.07 (목)" in t)

        # A7 다가오는 날
        up = pg.locator("#upcoming li")
        ok("A7 다가오는 날 가까운 순", up.count() == 2 and "할아버지 제사" in up.nth(0).inner_text() and "D-5" in up.nth(0).inner_text()
           and "D-107" in up.nth(1).inner_text())
        add(pg, "아버지 생신", 11, 24)
        ok("A7 오늘이면 '오늘'", "오늘" in pg.locator("#upcoming li").nth(0).inner_text())

        # A6 윤달 기념일(화면): 2028년 윤5월이 있는 해만 윤달, 나머지는 평달로 표시
        add(pg, "윤달 생일", 5, 5, leap=True)
        tl = pg.locator('.card[aria-label="윤달 생일"]').inner_text()
        ok("A6 윤달 기념일 표시(윤달 있는 해·평달로)", tl.count("윤달 있는 해") == 1 and tl.count("윤달이 없어 평달로") == 9 and "2028" in tl, tl[:200])
        pg.click('button[aria-label="윤달 생일 삭제"]')

        # 수정·삭제·되돌리기
        pg.click('button[aria-label="아버지 생신 수정"]')
        ok("수정 양식 채움", pg.input_value("#f-name") == "아버지 생신" and pg.is_visible("#f-cancel"))
        pg.fill("#f-name", "아버지 생신(음)")
        pg.click("#f-submit")
        ok("A4 수정 반영", pg.locator('.card[aria-label="아버지 생신(음)"]').count() == 1 and pg.locator(".card").count() == 3)
        pg.click('button[aria-label="아버지 생신(음) 삭제"]')
        ok("A4 삭제", pg.locator(".card").count() == 2 and pg.is_visible("#toast-act"))
        pg.click("#toast-act")
        ok("삭제 되돌리기", pg.locator(".card").count() == 3)
        pg.click('button[aria-label="아버지 생신(음) 삭제"]')

        # 다가오는 날 → 카드로 바로 가기
        pg.click('button[aria-label="어머니 생신 날짜 표로 가기"]')
        ok("다가오는 날에서 카드로 이동·포커스", pg.evaluate("document.activeElement.getAttribute('aria-label')") == "어머니 생신")

        # 기간 20년
        pg.select_option("#years", "20")
        ok("기간 20년", pg.locator(".card").first.locator("tbody tr").count() == 20)
        pg.select_option("#years", "10")

        # A9 ICS·CSV
        with pg.expect_download() as d:
            pg.click("#ics-btn")
        ics = open(d.value.path(), encoding="utf-8").read()
        with pg.expect_download() as d2:
            pg.click("#csv-btn")
        csv = open(d2.value.path(), encoding="utf-8-sig").read()
        ok("A9 ICS 일정 20개·날짜", ics.count("BEGIN:VEVENT") == 20 and "DTSTART;VALUE=DATE:20270418" in ics
           and "DTSTART;VALUE=DATE:20270106" in ics)
        ok("A9 CSV 21줄(머리 포함)", len(csv.strip().splitlines()) == 21 and "어머니 생신,생일,음력 3월 12일,2027" in csv)

        # A8 저장·새로고침
        pg.reload()
        pg.wait_for_selector(".card")
        ok("A8 새로고침 후 유지", pg.locator(".card").count() == 2)
        ok("저장된 목록이 있으면 양식 접힌 채 시작", pg.is_hidden("#add-form") and pg.is_visible("#open-form"))
        pg.click("#share-btn")
        share = pg.evaluate("navigator.clipboard.readText()")
        ok("공유 주소 복사", "#a=" in share, share)

        # A8 공유 주소 → 빈 브라우저
        ctx2 = br.new_context(viewport={"width": 1100, "height": 900})
        p2 = ctx2.new_page()
        p2.goto(share.replace("#", "?today=2027-01-01#") if "?" not in share else share)
        p2.wait_for_selector(".card")
        ok("A8 공유 주소로 같은 목록·띠 표시", p2.locator(".card").count() == 2 and p2.is_visible("#shared-banner"))
        saved_before = p2.evaluate("localStorage.getItem('lunar-anniv:v1')")
        p2.click("#shared-save")
        saved_after = p2.evaluate("localStorage.getItem('lunar-anniv:v1')")
        ok("A8 저장 전엔 덮어쓰지 않고, 저장 누르면 저장", saved_before is None and saved_after and "어머니 생신" in saved_after
           and p2.is_hidden("#shared-banner"))
        ctx2.close()

        # A1·A2·A3 변환
        pg.click("#tab-btn-convert")
        pg.fill("#s2l-date", "2027-09-15")
        pg.click("#s2l button[type=submit]")
        out = pg.inner_text("#s2l-out")
        ok("A1 양력→음력", "음력 2027년 8월 15일 (평달)" in out and "(수)" in out and "정미년(양띠)" in out, out)
        pg.fill("#l2s-y", "2025"); pg.fill("#l2s-m", "6"); pg.fill("#l2s-d", "1"); pg.check("#l2s-leap")
        pg.click("#l2s button[type=submit]")
        ok("A2 윤6월 1일 → 2025-07-25", "2025년 7월 25일 (금)" in pg.inner_text("#l2s-out"))
        pg.fill("#l2s-y", "2026")
        pg.click("#l2s button[type=submit]")
        ok("A2 없는 윤달 오류", "2026년에는 윤6월이 없습니다" in pg.inner_text("#l2s-out"))
        pg.fill("#l2s-y", "2027"); pg.fill("#l2s-m", "1"); pg.fill("#l2s-d", "30"); pg.uncheck("#l2s-leap")
        pg.click("#l2s button[type=submit]")
        ok("A3 없는 날짜(1월 30일) 오류", "29일까지" in pg.inner_text("#l2s-out"))
        pg.evaluate("document.getElementById('s2l-date').value='1899-12-31'")
        pg.click("#s2l button[type=submit]")
        ok("A3 범위 밖 오류", "지원 범위" in pg.inner_text("#s2l-out"))

        # D2 화면 변환 결과 = 파이썬판 기준값(20개)
        bad = []
        for r in samples[2:22]:
            pg.evaluate(f"document.getElementById('s2l-date').value='{r['solar']}'")
            pg.click("#s2l button[type=submit]")
            y, m, d, leap = r["lunar"]
            want = f"음력 {y}년 {'윤' if leap else ''}{m}월 {d}일"
            txt = pg.inner_text("#s2l-out")
            if want not in txt or r["dayGapja"] not in txt or r["yearGapja"] not in txt:
                bad.append((r["solar"], want, txt[:60]))
        ok("D2 화면 변환 20개 = 파이썬판", not bad, str(bad[:3]))

        # F8 기념일로 추가 바로 가기
        pg.fill("#s2l-date", "1990-05-17")
        pg.click("#s2l button[type=submit]")
        pg.click("#s2l-out button")
        ok("변환 결과 → 기념일 양식 채움", pg.is_visible("#tab-anniv") and pg.input_value("#f-month") == "4" and pg.input_value("#f-day") == "23")

        # A10 달력
        pg.click("#tab-btn-cal")
        pg.click("#cal-next")
        cell7 = pg.locator('[aria-label^="2월 7일"]').inner_text()
        ok("A10 2027년 2월 7일 설날·음력 1.1", pg.inner_text("#cal-title") == "2027년 2월" and "설날" in cell7 and "1.1" in cell7)
        ok("A10 설 연휴 전날·다음날", "설날 전날" in pg.locator('[aria-label^="2월 6일"]').inner_text()
           and "설날 다음날" in pg.locator('[aria-label^="2월 8일"]').inner_text())
        pg.click("#cal-prev")
        cell6 = pg.locator('[aria-label^="1월 6일"]').inner_text()
        ok("A10 내 기념일 표시(1월 6일 할아버지 제사)", "할아버지 제사" in cell6)
        pg.click("#cal-today")
        ok("달력 오늘 버튼", pg.inner_text("#cal-title") == "2027년 1월" and pg.locator(".cell.is-today").count() == 1)

        # 키보드 탭 이동
        pg.focus("#tab-btn-cal")
        pg.keyboard.press("ArrowRight")
        ok("Q2 탭 화살표 이동", pg.get_attribute("#tab-btn-anniv", "aria-selected") == "true" and pg.is_visible("#tab-anniv"))

        # A11·Q5 안내·출처
        foot = pg.inner_text("footer")
        ok("A11 한중 기준 차이 안내", "2027년 설날은 한국 2월 7일, 중국 2월 6일" in foot)
        ok("Q5 출처·라이선스·기준일·링크", "korean-lunar-calendar 0.4.0" in foot and "MIT License" in foot and "2027-01-01" in foot
           and pg.locator('footer a[href="storyboard.html"]').count() == 1 and pg.locator('footer a[href*="github.com"]').count() >= 1)

        # Q2 axe
        if os.path.exists(AXE):
            src = open(AXE, encoding="utf-8").read()
            viol = []
            for tab in ["anniv", "convert", "cal"]:
                pg.click(f"#tab-btn-{tab}")
                pg.add_script_tag(content=src)
                v = pg.evaluate("""async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] }))
                    .violations.filter(v => ['serious','critical'].includes(v.impact)).map(v => v.id + ':' + v.nodes.length)""")
                viol += [f"{tab}:{x}" for x in v]
            ok("Q2 axe 심각·중대 위반 0건", not viol, str(viol))
        else:
            print("건너뜀: axe-core 없음")

        pg.click("#tab-btn-anniv")
        pg.screenshot(path=f"{SHOTS}/desktop.png", full_page=True)

        # Q1 모바일 375px
        m = br.new_context(viewport={"width": 375, "height": 760}, device_scale_factor=1)
        mp = m.new_page()
        mp.on("pageerror", lambda e: errors.append(str(e)))
        mp.goto(URL)
        mp.wait_for_selector("#example-btn")
        mp.click("#example-btn")
        over = []
        for tab in ["anniv", "convert", "cal"]:
            mp.click(f"#tab-btn-{tab}")
            w = mp.evaluate("document.documentElement.scrollWidth")
            if w > 375:
                over.append((tab, w))
            mp.screenshot(path=f"{SHOTS}/mobile-{tab}.png", full_page=True)
        ok("Q1 375px 가로 넘침 없음", not over, str(over))
        m.close()

        ok("Q4 콘솔 오류 0건", not errors, str(errors[:3]))
        br.close()

    n_ok = sum(1 for _, c, _ in results if c)
    print(f"\n화면 확인 {n_ok}/{len(results)} 통과")
    sys.exit(0 if n_ok == len(results) else 1)


if __name__ == "__main__":
    main()
