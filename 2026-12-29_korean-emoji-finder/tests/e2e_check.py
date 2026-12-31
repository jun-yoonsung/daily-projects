#!/usr/bin/env python3
"""Playwright 화면 확인. 프로젝트 폴더의 상위(저장소 루트)에서 정적 서버를 띄운 뒤 실행한다.

  python3 -m http.server 8765 --directory <저장소 루트> &
  python3 tests/e2e_check.py [--base http://localhost:8765/2026-12-29_korean-emoji-finder/] [--shots DIR]
"""
import argparse
import json
import os
import sys

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = json.load(open(os.path.join(HERE, "..", "data", "emoji.json"), encoding="utf-8"))
results = []


def ok(name, cond, detail=""):
    results.append((name, bool(cond), detail))
    print(("통과 " if cond else "실패 ") + name + (f" — {detail}" if detail else ""))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:8765/2026-12-29_korean-emoji-finder/")
    ap.add_argument("--shots", default="")
    a = ap.parse_args()
    base = a.base
    shots = a.shots
    errors = []

    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1280, "height": 900}, permissions=["clipboard-read", "clipboard-write"])
        page = ctx.new_page()
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        clip = lambda: page.evaluate("navigator.clipboard.readText()")

        page.goto(base)
        page.wait_for_selector("#results .cell")
        total = len(DATA["emojis"])
        ok("첫 화면 전체 개수", page.locator("#results .cell").count() == total, str(total))
        ok("상태 문구에 개수", f"{total:,}" in page.inner_text("#status"))
        ok("검색 칸 자동 포커스", page.evaluate("document.activeElement.id") == "q")

        # 분류별 개수 대조 (D2)
        counts = {}
        for r in DATA["emojis"]:
            counts[r[5]] = counts.get(r[5], 0) + 1
        chip_ok = all(f"{counts[g['id']]:,}" in page.inner_text(f"#groups button[data-g='{g['id']}']") for g in DATA["groups"])
        ok("분류 칩 개수 = 데이터 재계산", chip_ok)

        # A1 + U1 시나리오 1: 따봉 → 피부색 → 복사 (조작 수 세기)
        actions = 0
        page.fill("#q", "따봉"); actions += 1
        page.wait_for_timeout(300)
        first = page.locator("#results .cell").first
        ok("A1 따봉 → 첫 칸 올린 엄지", first.get_attribute("aria-label") == "올린 엄지")
        ok("A1 결과 수 안내", "결과" in page.inner_text("#status"))
        page.select_option("#tone", "3"); actions += 1
        page.wait_for_timeout(100)
        page.locator("#results .cell").first.click(); actions += 1
        page.wait_for_timeout(200)
        ok("A6·A7 피부색 적용 복사", clip() == "👍🏽", clip())
        ok("A7 복사 알림", "복사됨" in page.inner_text("#toast"))
        ok("U1 시나리오 1 조작 수 ≤ 4", actions <= 4, str(actions))

        # A8 상세
        det = page.inner_text("#detail")
        ok("A8 상세: 이름·영어·버전·연도·코드", all(s in det for s in ["올린 엄지", "thumbs up", "이모지 1.0", "2015년", "U+1F44D U+1F3FD"]), det[:80])
        page.click("#detail button[data-what='HTML 엔티티']")
        page.wait_for_timeout(100)
        ok("A8 HTML 엔티티 복사", clip() == "&#x1F44D;&#x1F3FD;", clip())
        page.locator("#detail .tag", has_text="따봉").first.click()
        page.wait_for_timeout(300)
        ok("A8 키워드 칩 → 검색", page.input_value("#q") == "따봉")

        # 피부색 없는 이모지는 그대로
        page.fill("#q", "고양이")
        page.wait_for_timeout(300)
        page.locator("#results .cell[aria-label='고양이']").click()
        page.wait_for_timeout(150)
        ok("A6 피부색 없는 이모지는 기본형", clip() == "🐈", clip())

        # A2 초성
        page.select_option("#tone", "0")
        page.fill("#q", "ㅎㅌ")
        page.wait_for_timeout(300)
        labels = page.eval_on_selector_all("#results .cell", "els => els.slice(0,30).map(e => e.getAttribute('aria-label'))")
        ok("A2 초성 ㅎㅌ → 하트", any("하트" in l for l in labels), ", ".join(labels[:5]))

        # A12 동의어 보조
        page.fill("#q", "한국")
        page.wait_for_timeout(300)
        ok("A12 동의어: 한국 → 🇰🇷 맨 앞·안내", page.locator("#results .cell").first.get_attribute("aria-label") == "깃발: 대한민국"
           and "대한민국" in page.inner_text("#status"), page.inner_text("#status"))

        # A4 붙여넣기
        page.fill("#q", "👍🏽❤️")
        page.wait_for_timeout(300)
        labels = page.eval_on_selector_all("#results .cell", "els => els.map(e => e.getAttribute('aria-label'))")
        ok("A4 붙여넣은 이모지 이름", labels == ["올린 엄지", "빨간색 하트"], str(labels))
        ok("A4 상세 자동 표시", not page.locator("#detail").is_hidden())

        # A5 필터
        page.fill("#q", "")
        page.wait_for_timeout(300)
        page.click("#groups button[data-g='4']")
        page.select_option("#ver", "5")
        page.wait_for_timeout(200)
        expect = sum(1 for r in DATA["emojis"] if r[5] == 4 and r[7] <= 5)
        n = page.locator("#results .cell").count()
        ok("A5 분류+버전 필터 수 = 데이터 재계산", n == expect, f"{n} vs {expect}")

        # U2 결과 없음 + 필터 해제
        page.fill("#q", "없는낱말xyzzy")
        page.wait_for_timeout(300)
        ok("U2 결과 없음 안내", page.locator("#empty").is_visible() and "결과가 없습니다" in page.inner_text("#empty"))
        page.click("#reset-filter")
        page.wait_for_timeout(200)
        ok("U2 필터 풀기 버튼 동작", page.input_value("#ver") == "" and page.get_attribute("#groups button[data-g='']", "aria-pressed") == "true")

        # A9 모음 칸
        page.fill("#q", "ㅊㅎ")
        page.wait_for_timeout(300)
        lab8 = page.eval_on_selector_all("#results .cell", "els => els.slice(0,15).map(e => e.getAttribute('aria-label'))")
        ok("초성 ㅊㅎ → 축하 이모지가 앞쪽(15위 안)", "파티하는 얼굴" in lab8, ", ".join(lab8))
        page.fill("#q", "파티")
        page.wait_for_timeout(300)
        for lab in ["파티", "파티하는 얼굴", "풍선"]:
            loc = page.locator(f"#results .cell[aria-label='{lab}']")
            if loc.count():
                loc.first.click()
                page.click("#detail [data-add]")
        tray = page.input_value("#tray-text")
        ok("A9 모음 칸 담기(순서대로)", tray == "🎉🥳🎈", tray)
        ok("A9 최고 버전 안내", "가장 최근 이모지" in page.inner_text("#tray-note"), page.inner_text("#tray-note"))
        page.click("#tray-copy")
        page.wait_for_timeout(100)
        ok("A9 모두 복사", clip() == tray)
        before = tray
        page.click("#tray-back")
        ok("A9 하나 지우기", len(page.input_value("#tray-text")) < len(before))

        # A10 즐겨찾기 + 새로고침
        page.fill("#q", "녹는 얼굴")
        page.wait_for_timeout(300)
        page.locator("#results .cell").first.click()
        page.click("#detail [data-fav]")
        page.fill("#q", "")
        page.wait_for_timeout(700)
        page.reload()
        page.wait_for_selector("#results .cell")
        pers = page.inner_text("#personal")
        print("   즐겨찾기/최근 줄:", pers.replace("\n", " ")[:200])
        ok("A10 새로고침 후 즐겨찾기·최근", "즐겨찾기" in pers and "최근 복사" in pers and "🫠" in pers)
        ok("A9 새로고침 후 모음 칸 유지", page.input_value("#tray-text") != "")

        # A11 공유 주소
        page.fill("#q", "고양이")
        page.click("#groups button[data-g='3']")  # 입력 직후 바로 눌러도 검색어가 남아야 한다
        page.select_option("#ver", "11")
        page.select_option("#tone", "2")
        page.wait_for_timeout(400)
        page.click("#share")
        page.wait_for_timeout(100)
        url = clip()
        print("   공유 주소:", url)
        p2 = ctx.new_page()
        p2.goto(url)
        p2.wait_for_selector("#results .cell")
        same = (p2.input_value("#q") == "고양이" and p2.input_value("#ver") == "11" and p2.input_value("#tone") == "2"
                and p2.get_attribute("#groups button[data-g='3']", "aria-pressed") == "true")
        ok("A11 공유 주소 복원", same, url)
        p2.close()

        # Q2 키보드
        page.click("#groups button[data-g='']")
        page.select_option("#ver", "")
        page.fill("#q", "하트")
        page.wait_for_timeout(300)
        page.focus("#q")
        page.keyboard.press("Enter")
        page.keyboard.press("ArrowRight")
        focused = page.evaluate("document.activeElement.dataset.i")
        page.keyboard.press("Enter")
        page.wait_for_timeout(150)
        ok("Q2 키보드: Enter → 격자, 방향키 이동, Enter 복사", focused == "1" and "복사됨" in page.inner_text("#toast"), str(focused))
        unl = page.evaluate("""() => [...document.querySelectorAll('button, input, select')].filter(e => !e.hidden && e.offsetParent !== null)
            .filter(e => !(e.getAttribute('aria-label') || e.textContent.trim() || (e.labels && e.labels.length))).length""")
        ok("Q2 모든 버튼·입력에 라벨", unl == 0, str(unl))

        # A13 기기 미지원 숨기기 (헤드리스 Chromium 의 Noto Color Emoji 에 없는 최신 이모지가 숨겨져야 한다)
        page.select_option("#tone", "0")
        page.fill("#q", "")
        page.wait_for_timeout(300)
        page.check("#hide-unsup")
        page.wait_for_function("!document.getElementById('hide-unsup').disabled")
        page.wait_for_timeout(100)
        st = page.inner_text("#status")
        shown = page.locator("#results .cell").count()
        import re as _re
        mh = _re.search(r"안 보이는 ([\d,]+)개 숨김", st)
        hid = int(mh.group(1).replace(",", "")) if mh else -1
        ok("A13 숨긴 수 안내·보이는 수 + 숨긴 수 = 전체", hid > 0 and shown + hid == len(DATA["emojis"]), f"{shown}+{hid} · {st}")
        labels = set(page.eval_on_selector_all("#results .cell", "els => els.map(e => e.textContent)"))
        ok("A13 오래된 이모지는 남고(👍 😀) 최신 미지원(🫪 E17)은 숨김", "👍" in labels and "😀" in labels and "🫪" not in labels)
        page.reload()
        page.wait_for_selector("#results .cell")
        page.wait_for_function("!document.getElementById('hide-unsup').disabled")
        page.wait_for_timeout(100)
        ok("A13 숨기기 설정 새로고침 후 유지", page.is_checked("#hide-unsup") and "숨김" in page.inner_text("#status"))
        page.uncheck("#hide-unsup")
        page.wait_for_timeout(100)
        ok("A13 숨기기 끄면 전체", page.locator("#results .cell").count() == len(DATA["emojis"]))
        page.fill("#q", "🫪")
        page.wait_for_timeout(300)
        ok("A13 자세히: 이 기기에서 안 보임 표시", "이 기기에서는" in page.inner_text("#detail .support"), page.inner_text("#detail .support"))
        page.fill("#q", "😀")
        page.wait_for_timeout(300)
        ok("A13 자세히: 이 기기에서 보임 표시", "컬러 이모지로 보입니다" in page.inner_text("#detail .support"))

        # A14 빈 결과 제안·자동 대체: 영문 자판·어미·오타
        page.fill("#q", "rhdiddl")
        page.wait_for_timeout(300)
        st = page.inner_text("#status")
        ok("A14 영문 자판 rhdiddl → ‘고양이’ 결과 바로 표시", "한글 자판으로 바꾼 “고양이”로 찾은 결과" in st
           and page.locator("#results .cell").first.get_attribute("aria-label") == "고양이" and page.input_value("#q") == "rhdiddl", st)
        page.fill("#q", "tkfkd")
        page.wait_for_timeout(300)
        ok("A14 조사 ‘으로’(사랑으로)", "“사랑”으로 찾은" in page.inner_text("#status"), page.inner_text("#status"))
        page.fill("#q", "축하해")
        page.wait_for_timeout(300)
        ok("A14 어미 떼기 축하해 → ‘축하’ 결과", "“축하”로 찾은 결과" in page.inner_text("#status") and page.locator("#results .cell").count() > 0)
        page.fill("#q", "ekqhd")
        page.wait_for_timeout(300)
        ok("A14 영문 자판+된소리 빠뜨림 ekqhd → ‘따봉’ 제안", page.locator("#empty [data-suggest='따봉']").count() == 1)
        page.fill("#q", "비헹기")
        page.wait_for_timeout(300)
        ok("A14 오타 비헹기 → ‘비행기’ 제안·상태 문구", page.locator("#empty [data-suggest='비행기']").count() == 1 and "제안" in page.inner_text("#status"))
        if shots:
            page.screenshot(path=os.path.join(shots, "suggest.png"))
        page.click("#empty [data-suggest='비행기']")
        page.wait_for_timeout(300)
        ok("A14 제안 누르면 그 낱말로 검색", page.input_value("#q") == "비행기" and page.locator("#results .cell").count() > 0)
        page.fill("#q", "")
        page.wait_for_timeout(300)

        # Q6 출처
        foot = page.inner_text(".foot")
        ok("Q6 출처·라이선스·기준일·링크", all(s in foot for s in ["emojibase-data", "MIT", "Unicode License", "2026-12-29", "GitHub 폴더", "스토리보드"]))

        # Q3 axe 접근성 검사(axe-core 가 있으면). AXE_PATH 로 위치 지정.
        axe_path = os.environ.get("AXE_PATH", "/tmp/axe/node_modules/axe-core/axe.min.js")
        axe_src = open(axe_path, encoding="utf-8").read() if os.path.exists(axe_path) else None
        def run_axe(pg):
            pg.add_script_tag(content=axe_src)
            return pg.evaluate("""async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] }))
                .violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => v.id + '(' + v.nodes.length + ')')""")
        if axe_src:
            page.locator("#results .cell").first.click()
            v = run_axe(page)
            ok("Q3 axe 심각·중대 위반 0건(데스크톱, 상세 열림)", not v, ", ".join(v))
            page.fill("#q", "비헹기")
            page.wait_for_timeout(300)
            page.check("#hide-unsup")
            page.wait_for_function("!document.getElementById('hide-unsup').disabled")
            v = run_axe(page)
            ok("Q3 axe 심각·중대 위반 0건(결과 없음·제안·숨기기 켬)", not v, ", ".join(v))
            page.uncheck("#hide-unsup")
            page.fill("#q", "")
            page.wait_for_timeout(300)
        else:
            print("axe-core 없음: Q3 건너뜀")

        if shots:
            page.fill("#q", "따봉")
            page.wait_for_timeout(300)
            page.locator("#results .cell").first.click()
            page.screenshot(path=os.path.join(shots, "desktop.png"))

        # Q1 모바일
        m = br.new_context(viewport={"width": 375, "height": 740}, permissions=["clipboard-read", "clipboard-write"])
        mp = m.new_page()
        mp.on("pageerror", lambda e: errors.append(str(e)))
        mp.goto(base + "#q=고양이&e=1F408")
        mp.wait_for_selector("#results .cell")
        sw = mp.evaluate("document.documentElement.scrollWidth")
        ok("Q1 375px 가로 스크롤 없음", sw <= 375, str(sw))
        # 모바일 자세히 패널이 모음 칸을 가리지 않는지
        gap = mp.evaluate("document.getElementById('tray').getBoundingClientRect().top - document.getElementById('detail').getBoundingClientRect().bottom")
        ok("Q1 모바일 자세히 패널이 모음 칸 위에 놓임", gap >= -1, str(gap))
        if axe_src:
            v = run_axe(mp)
            ok("Q3 axe 심각·중대 위반 0건(375px)", not v, ", ".join(v))
        if shots:
            mp.screenshot(path=os.path.join(shots, "mobile.png"))
            mp.screenshot(path=os.path.join(shots, "mobile-full.png"), full_page=True)
        # 2026-12-31 재점검 2차: 모바일에서 칸을 누르면 그 칸이 자세히 패널 위로 보인다
        mp.goto(base + "#q=하트")
        mp.wait_for_function("document.querySelectorAll('#results .cell').length > 30")
        mp.locator("#results .cell").nth(25).click()
        mp.wait_for_timeout(400)
        below = mp.evaluate("document.querySelector('#results .cell.sel').getBoundingClientRect().bottom - document.getElementById('detail').getBoundingClientRect().top")
        ok("Q1 모바일 고른 칸이 자세히 패널에 가리지 않음", below <= 0, str(round(below)))
        # 자세히 패널의 복사·담기 버튼이 스크롤 없이 패널 안에 보인다
        vis = mp.evaluate("(()=>{const d=document.getElementById('detail').getBoundingClientRect();const b=document.querySelector('#detail [data-add]').getBoundingClientRect();return b.top>=d.top&&b.bottom<=d.bottom})()")
        ok("Q1 모바일 자세히 패널에서 담기 버튼이 바로 보임", vis)
        # 패널이 열린 채 방향키로 아래로 옮겨도 포커스 칸이 패널에 가리지 않는다
        mp.locator("#results .cell.sel").focus()
        worst = -999
        for _ in range(8):
            mp.keyboard.press("ArrowDown")
            worst = max(worst, mp.evaluate("document.activeElement.getBoundingClientRect().bottom - document.getElementById('detail').getBoundingClientRect().top"))
        ok("Q1 모바일 방향키 이동 칸이 자세히 패널에 가리지 않음", worst <= 0, str(round(worst)))
        # 검색 칸에 이모지를 붙여넣거나 피부색을 바꿀 때는 조작 중인 칸이 화면 밖으로 밀리지 않는다
        mp.evaluate("scrollTo(0, 0)")
        mp.fill("#q", "🫠")
        mp.wait_for_selector("#detail:not([hidden])")
        mp.wait_for_timeout(300)
        qtop = mp.evaluate("document.getElementById('q').getBoundingClientRect().top")
        mp.focus("#tone")
        before = mp.evaluate("document.getElementById('tone').getBoundingClientRect().top")
        mp.select_option("#tone", "2")
        mp.wait_for_timeout(300)
        ttop = mp.evaluate("document.getElementById('tone').getBoundingClientRect().top")
        ok("Q1 모바일 붙여넣기·피부색 변경 때 조작 칸이 제자리에 남음", 0 <= qtop < 740 and abs(ttop - before) < 2, f"{round(qtop)}, {round(before)}→{round(ttop)}")
        m.close()

        # 2026-12-31 재점검 2차: 키보드만으로 담기·닫기·제안
        k2 = br.new_context(viewport={"width": 1280, "height": 900}, permissions=["clipboard-read", "clipboard-write"])
        kp = k2.new_page()
        kp.on("pageerror", lambda e: errors.append(str(e)))
        kp.goto(base)
        kp.wait_for_selector("#results .cell")
        kp.keyboard.type("축하")
        kp.wait_for_function("document.getElementById('status').textContent.includes('축하')")
        kp.keyboard.press("Enter")
        kp.keyboard.press("+")
        kp.keyboard.press("ArrowRight")
        kp.keyboard.press("+")
        ok("U1 키보드 + 키로 모음 칸에 담기", kp.input_value("#tray-text") == "🎉㊗️", kp.input_value("#tray-text"))
        kp.keyboard.press("Enter")
        kp.wait_for_selector("#detail:not([hidden])")
        kp.keyboard.press("Escape")
        closed = kp.evaluate("document.getElementById('detail').hidden")
        foc = kp.evaluate("document.activeElement.classList.contains('cell')")
        ok("U1 Esc 로 자세히 닫고 포커스는 고르던 칸", closed and foc)
        kp.fill("#q", "비헹기")
        kp.wait_for_selector("#empty:not([hidden]) [data-suggest]")
        kp.keyboard.press("Enter")
        ok("U2 결과 없음에서 Enter → 첫 제안 버튼으로", kp.evaluate("document.activeElement.dataset.suggest") == "비행기")
        kp.keyboard.press("Enter")
        kp.wait_for_function("document.getElementById('q').value === '비행기'")
        ok("U2 제안 버튼 Enter 로 그 낱말 검색", kp.locator("#results .cell").count() > 0)
        k2.close()

        # U3 오류 상태
        e2 = br.new_context()
        ep = e2.new_page()
        ep.route("**/data/emoji.json", lambda r: r.abort())
        ep.goto(base)
        ep.wait_for_selector("#error:not([hidden])")
        ok("U3 불러오기 실패 → 오류·다시 시도", ep.locator("#retry").is_visible())
        e2.close()

        # U4 클립보드 없음 → 직접 복사 안내
        f2 = br.new_context()
        fp = f2.new_page()
        fp.add_init_script("Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })")
        fp.goto(base)
        fp.wait_for_selector("#results .cell")
        fp.locator("#results .cell").first.click()
        ok("U4 복사 실패 → 직접 복사 상자", fp.locator("#fallback").is_visible() and fp.input_value("#fallback-text") != "")
        fp.keyboard.press("Escape")
        ok("U4 Esc 로 직접 복사 상자 닫고 포커스는 누른 칸으로", fp.evaluate("document.getElementById('fallback').hidden && document.activeElement.classList.contains('cell')"))
        f2.close()

        ok("Q5 콘솔 오류 없음", not errors, "; ".join(errors[:3]))
        br.close()

    fails = [r for r in results if not r[1]]
    print(f"\n화면 확인 {len(results) - len(fails)}/{len(results)} 통과")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
