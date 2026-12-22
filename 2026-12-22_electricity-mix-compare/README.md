# 전력 믹스 비교기

- **상태**: 진행 중
- **분류**: 일반
- **웹사이트**: https://jun-yoonsung.github.io/daily-projects/2026-12-22_electricity-mix-compare/
- **시작일**: 2026-12-22
- **마지막 업데이트**: 2026-12-22

우리나라 전기는 무엇으로 만들어질까? 214개 나라의 발전원 비중(석탄·가스·석유·원자력·수력·풍력·태양광·바이오·기타 재생)과 탄소 집약도를 같은 기준으로 비교하고, 순위를 보고, 출처가 붙은 숫자를 인용 문구·CSV·공유 주소로 가져가는 웹 서비스입니다. 실제 공개 데이터(Ember·Energy Institute via Our World in Data, CC BY 4.0)를 씁니다.

## 사용 방법
1. **국가 프로필**: 첫 화면은 대한민국의 마지막 자료 연도. 검색창에 한국어·영어·코드(예: 일본, germany, FRA)를 입력하고 ↑↓·Enter 로 고릅니다. 연도 슬라이더나 추이 차트를 눌러 연도를 바꿉니다. "인용 문구 복사" 로 출처가 붙은 문장을 복사합니다.
2. **비교**: 최대 4곳을 같은 연도로 나란히 봅니다(기본은 모두 자료가 있는 가장 최근 해). 추이 지표를 골라 선 그래프로 비교하고, 비교 표·추이 CSV 를 내려받거나 공유 주소를 복사합니다.
3. **순위**: 지표·연도·국가만·최소 총발전량을 고르면 "N개 나라 중 대한민국 k위" 와 정렬 가능한 표가 나옵니다. 나라 이름을 누르면 프로필로 갑니다.

## 로컬 실행 · 데이터 재생성 · 테스트
```bash
cd 2026-12-22_electricity-mix-compare
python3 -m http.server 8765            # http://localhost:8765/ 열기
python3 tools/build_data.py            # 원본(커밋 고정) 내려받아 data/ 재생성 (curl, npm 필요)
python3 tools/validate_data.py         # 원본 대조 데이터 검증
node --test tests/*.test.js            # 핵심 로직 테스트
node tests/browser_check.mjs http://localhost:8765/   # Playwright 화면 확인 (서버 실행 중일 때)
```

## 구조와 사용 기술
- 정적 HTML + 바닐라 JS(ES 모듈) + 직접 그린 SVG 차트. 외부 CDN·API 없음.
- `src/logic.js` 비중·묶음 지표·검색·순위·CSV·인용·URL 상태(순수 함수, 테스트 대상) / `src/charts.js` SVG 차트 / `src/data.js` 필요한 파일만 불러오기·캐시 / `src/app.js` 화면
- `tools/build_data.py` 재현 가능한 정제, `tools/validate_data.py` 원본 대조 검증
- 데이터: 첫 화면은 `meta.json`+`index.json`+국가 2개 파일(약 26KB), 다른 나라·연도는 고를 때 받음

## 데이터 출처와 라이선스
- Our World in Data — Energy dataset (owid/energy-data, 커밋 `9fb7950`, 2026-04-27 갱신), **CC BY 4.0**
- 전력 지표 원출처: Ember — Yearly Electricity Data (**CC BY 4.0**), 일부 이전 연도 Energy Institute — Statistical Review of World Energy
- 인용: "Ember (2026); Energy Institute – Statistical Review of World Energy — with major processing by Our World in Data"
- 한국어 국가 이름: i18n-iso-countries 7.14.0 (MIT)
- 자세한 내용: [DATA.md](DATA.md)

## 문서
[PRD.md](PRD.md) · [DATA.md](DATA.md) · [ACCEPTANCE.md](ACCEPTANCE.md) · [storyboard.html](storyboard.html)

## 마일스톤 진행 상황
- [x] M1 데이터 확보·검증: 재현 스크립트, 검증 스크립트, 문서 4종, 국가 프로필 첫 화면
- [x] M2 핵심 기능: 비교 탭, 순위 탭, 검색 자동완성 (첫날 함께 구현)
- [x] M3 사용성: 공유 주소·CSV·인용 복사·오류 상태·375px·대비(자동 테스트)·차트 값 읽기(마우스/←→/Enter)
- [ ] M4 품질·마무리: 처음 온 사용자 관점 재점검(U1), 최종 인수 기준 확인

인수 기준: 26/27 충족 (U1 남음, 배포 확인 완료)

## 다음에 할 일 (다음 세션이 바로 이어받을 것)
1. U1 처음 온 사용자 재점검(M4): 시나리오 1–3 을 설명 없이 따라 하며 조작 수를 세고 막히는 곳을 고치기. 빠른 추가 버튼을 넣어 시나리오 2 는 탭 1 + 빠른 추가 3 + 지표 1 + CSV 1 + 공유 1 = 7번 → 5번 이하로 줄일 방법(예: 지표 기본값을 탄소 집약도로 두는 것은 이미 기본, CSV·공유를 한 번에) 검토 또는 기준 문구 재검토. 프로필 연도를 비교 탭이 이어받는 동작이 헷갈리지 않는지도 확인.
2. 스크린리더(예: NVDA/VoiceOver 대신 Playwright 접근성 트리 `page.accessibility.snapshot()`)로 탭·검색 목록·표 읽기 순서 점검.
3. 선택 기능: 두 연도 사이 변화(%p) 요약 카드, 차트 PNG 저장.
4. 위가 끝나면 ACCEPTANCE 전체 재확인 후 상태를 "완료" 로.

## 알려진 문제
- 2025년 값은 90개국만 있어 나라마다 마지막 연도가 다르다(화면에 연도를 항상 표시, 비교는 공통 연도 사용).
- 원본 저장소가 2026-04-27 이후 갱신되지 않는다.
- 일부 작은 나라는 '기타 재생' 구성 값이 비어 있어 '기타 재생(바이오 포함) − 바이오' 로 채웠다(DATA.md 참고).
- 비교 화면의 연도는 프로필에서 고른 연도를 이어받는다(모든 나라에 자료가 있을 때). 의도된 동작이지만 처음 사용자에게 헷갈릴 수 있어 U1 점검 때 다시 볼 것.

## 날짜별 작업 기록
- 2026-12-22 (1일째): 데이터 후보 3개 비교 후 OWID energy-data(전력 지표) 선정, 라이선스 원문 확인(OWID·Ember CC BY 4.0). 커밋 고정 정제 스크립트·원본 대조 검증 스크립트 작성(214개국+9개 지역, 6,926행, 웹 데이터 약 2MB). PRD/DATA/ACCEPTANCE/스토리보드 작성. 국가 프로필·비교·순위 3개 탭, 검색 자동완성, 인용 복사·CSV·공유 주소, 오류/빈 상태 구현. 한국 '기타 재생' 결측으로 저탄소 비중이 비던 문제를 원본 합계 열 사용으로 수정. 배포 확인 후 막대 글자 대비(4.5:1 이상, 자동 테스트)·차트 값 읽기(마우스·←/→·Enter)·모바일 차트 글자 크기 개선. 비교 탭 빠른 추가 버튼(세계·OECD·일본·중국·미국·독일·프랑스)으로 시나리오 2 조작 수 단축, 좁은 막대 칸에서 잘리던 글자 숨김. 로직 테스트 12개·데이터 검증·화면 확인 43/43 통과.
