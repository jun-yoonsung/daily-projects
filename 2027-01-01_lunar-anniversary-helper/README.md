# 음력 기념일 도우미 (lunar-anniversary-helper)

- **상태**: 진행 중
- **분류**: 일반
- **웹사이트**: https://jun-yoonsung.github.io/daily-projects/2027-01-01_lunar-anniversary-helper/
- **시작일**: 2027-01-01
- **마지막 업데이트**: 2027-01-01

부모님 음력 생신·제사(기일)처럼 해마다 양력 날짜가 바뀌는 기념일을 넣으면, **앞으로 5·10·20년의 양력 날짜·요일·남은 날**을 한국천문연구원(KASI) 기준으로 한 번에 보여 주고 캘린더(ICS)·CSV·공유 주소로 가져가게 해 주는 웹 서비스입니다. 음력 30일이 없는 해(그믐으로 당김), 윤달 기념일(윤달 없는 해는 평달로), 제사를 전날 저녁에 지내는 집까지 처리하고 표에 표시합니다. 양력↔음력 변환(간지·띠·일진)과 음력 날짜가 적힌 월 달력도 있습니다.

> 누가·언제·무엇을: 가족의 음력 생신·제사 날짜를 챙기는 한국 사용자가, 앞으로 몇 년 동안의 정확한(한국 기준) 양력 날짜를 한 번에 확인하고 캘린더에 넣으려고 씁니다.

왜 필요한가: 많은 앱이 중국 기준 음력을 써서 해에 따라 하루 틀립니다. 예: 2027년 설날은 한국 2월 7일, 중국 2월 6일(1990–2049년 사이 설·추석이 다른 해 4번).

## 사용 방법
1. **기념일** 탭에서 이름·종류·음력 월·일(필요하면 윤달, 제사면 “전날 저녁에 지냄”)을 넣고 **추가**.
2. 카드마다 앞으로 N년의 날짜 표, 위쪽 **다가오는 날**에 모든 기념일의 다음 날짜(D-day).
3. **캘린더(ICS) 내려받기**로 휴대폰·구글 캘린더에 넣거나, **공유 주소 복사**로 가족에게 보냄(받은 사람은 “내 목록으로 저장”을 눌러야 저장).
4. **날짜 변환** 탭: 양력→음력, 음력(윤달)→양력. 결과에서 “이 날을 음력 기념일로 추가”.
5. **음력 달력** 탭: 칸마다 음력 날짜, 설날·정월대보름·부처님오신날·단오·추석, 내 기념일.

## 로컬 실행·데이터 재생성·테스트
```bash
# 저장소 루트에서
python3 -m http.server 8765    # → http://localhost:8765/2027-01-01_lunar-anniversary-helper/

cd 2027-01-01_lunar-anniversary-helper
python3 tools/build_data.py     # npm pack(sha1 고정) → data/lunar.json
pip install holidays==0.111 korean_lunar_calendar==0.4.0 lunardate==0.3.1
python3 tools/validate.py       # 데이터 검증
python3 tools/make_fixtures.py  # 테스트 기준값(파이썬판 302개) 다시 만들기
npm test                        # 로직 테스트(node --test)
python3 tests/e2e_check.py      # Playwright 화면 확인(서버 실행 중, axe: AXE_PATH)
```

## 사용 기술
정적 HTML/CSS + ES 모듈(빌드 없음, 외부 CDN 없음). `src/lunar.js`(표 기반 변환·간지), `src/anniv.js`(기념일 규칙), `src/export.js`(ICS·CSV, 누를 때 불러옴), `src/state.js`(저장·공유 주소), `src/app.js`(화면). 테스트는 node:test, Playwright(Chromium), axe-core.

## 데이터 출처와 라이선스
- korean-lunar-calendar 0.4.0 (npm, MIT, Copyright (c) 2022 Jinil Lee) — 한국천문연구원 기준 음력 표. 음력 1900–2049년만 정제해 `data/lunar.json`(49KB)으로 사용. 라이선스 원문: `data/LICENSE-korean-lunar-calendar.txt`.
- 자세한 정제·검증·한계: [DATA.md](DATA.md)

## 문서
[PRD.md](PRD.md) · [DATA.md](DATA.md) · [ACCEPTANCE.md](ACCEPTANCE.md) · [storyboard.html](storyboard.html)

## 마일스톤
- [x] M1 데이터 확보·검증 — 정제 스크립트, 자동 검증(구조·이어짐, python-holidays 한국 명절 444건 일치, 파이썬판 54,779일 전수 대조 0 불일치, 중국 기준 차이 집계)
- [x] M2 핵심 기능 — 변환(F1), 기념일 등록·수정·삭제(F2), N년 날짜·규칙 표시(F3), 다가오는 날(F4), 로직 테스트 15개
- [ ] M3 사용성 — 저장·공유·ICS·CSV(F5)·달력(F6)·안내(F7)·기념일로 추가(F8)·전날 저녁(F9) 구현 완료, 모바일·키보드·axe 확인 완료. 남음: 첫 화면 속도 측정(Q3)
- [ ] M4 품질·마무리 — 처음 온 사용자 재점검, 설·추석 연휴(전날·다음날) 달력 표시 검토, 성능 측정

## 다음에 할 일
1. Q3 첫 화면 속도 측정: 2026-12-29_korean-emoji-finder/tests 의 gzip_server.mjs·slow_network.mjs 방식(로컬 gzip 서버 + CDP Fast 3G)으로 측정해 ACCEPTANCE Q3 판정.
2. 처음 온 사용자 재점검(375px·키보드만으로 시나리오 1~5) 후 찾은 문제 고치기. 특히 기념일 추가 직후 새 카드로 이동·알림 위치, 다가오는 날 목록에서 카드로 바로 가기.
3. 달력: 설·추석 전날·다음날(연휴) 표시 여부 결정, 칸을 누르면 그 날의 음력·간지 상세.
4. 윤달 기념일 규칙 선택지(“윤달 있는 해에만”) 필요 여부 검토 — 필요하면 기념일마다 옵션 추가(PRD·ACCEPTANCE 갱신).
5. 배포 주소 확인 후 P1 반영.

## 알려진 문제
- 1910년 이전 3건은 출처마다 하루 차이(DATA.md). 서비스는 KASI 기준 표를 따름.
- 첫 화면 속도(Q3)는 아직 측정하지 않음.

## 작업 기록
### 2027-01-01 (1일째)
- 데이터 후보 3개 비교 후 korean-lunar-calendar(KASI 기준 표) 선택, 정제·검증 스크립트, PRD/DATA/ACCEPTANCE/스토리보드 작성.
- 핵심 로직·화면 구현: 변환, 기념일(30일·윤달·전날 저녁 규칙), 다가오는 날, ICS·CSV, 저장·공유 주소(받은 쪽은 저장 전까지 덮어쓰지 않음), 음력 달력, 출처·한중 차이 안내.
- 검증: 로직 테스트 15/15, 데이터 검증 통과, 화면 확인 40/40(axe 심각·중대 위반 0건, 375px 넘침 없음, 콘솔 오류 0).
- 발견·수정: `hidden` 속성이 CSS display 에 가려 공유 띠·전날 옵션이 늘 보이던 문제, 달력 grid 역할의 axe 위반(목록 역할로 변경), 모바일 표가 좁아 날짜가 여러 줄로 깨지던 문제(짧은 날짜 형식).

인수 기준: 21/23 충족 (배포 확인 대기)
