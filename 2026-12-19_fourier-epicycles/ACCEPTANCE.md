# 인수 기준 — 푸리에 에피사이클 드로잉

상태 표시: [ ] 미충족 / [x] 충족. **현황(2026-12-19): 필수 19/19 + 선택 2/2 충족, 배포 확인 완료 → 22/22** (모듈 테스트 9개 + `tools/ui_check.js` 화면 확인 14/14 통과)
원 개수 K 는 c_0(중심)을 뺀 성분 수라 범위가 1 … N−1 입니다(N=256 → 최대 255).
확인 명령은 프로젝트 폴더(`2026-12-19_fourier-epicycles`)에서 실행합니다.
- 수학 모듈 테스트: `node --test tests/*.test.js` (또는 `npm test`)
- 화면 확인: `node tools/ui_check.js` (헤드리스 Chromium, 개발용)
- HTML 검사: `python3 tools/check_html.py index.html storyboard.html`

## F1. 재표본화 (필수)
- [x] A1. Given 한 변 100 인 정사각형 꼭짓점 4개 / When `resample(points, 8)` / Then 8개 점이 나오고 이웃 점 사이 거리(닫는 구간 포함)가 모두 50 이다. (테스트 `fourier.test.js` › 재표본화 균일 간격)
- [x] A2. Given 연속 중복 점이 섞인 입력, 점 1개, 빈 배열, 모든 점이 같은 입력 / When `resample` / Then 중복은 무시되고, 점이 2개 미만이거나 길이 0 이면 한국어 메시지가 담긴 오류를 던진다. (테스트 › 재표본화 예외)

## F2. DFT (필수)
- [x] A3. Given 반지름 r, 중심 (cx,cy) 원을 N=64 점 반시계로 표본화 / When `dft` / Then k=0 계수 = (cx,cy), k=1 진폭 = r, 나머지 진폭 < 1e-9. 시계 방향이면 k=−1 이 r. (테스트 › 원 한 개)
- [x] A4. Given 무작위 복소 표본 N=50(짝수)·N=33(홀수) / When DFT 후 전 성분 역변환 / Then 원래 표본과 오차 < 1e-9, 계수의 k 범위가 중심 표현(−⌊N/2⌋ … ⌈N/2⌉−1)이다. (테스트 › 왕복)
- [x] A5. Given 계수 / When `sortByAmplitude` / Then 진폭 내림차순이며 진폭이 같으면 |k| 가 작은 것이 먼저(결정적). (테스트 › 정렬)

## F3. 재구성·오차 (필수)
- [x] A6. Given 프리셋 하트 N=256 / When K=1…N−1 오차 계산 / Then 오차는 K 에 대해 단조 감소(증가하지 않음)이고, K=N−1(전 성분) 이면 < 1e-9 %, 오차² 이 제외 성분 진폭 제곱합(파스발)과 1e-6 이내로 같다. (테스트 › 오차 단조·파스발)

## F4. 에피사이클 위치 (필수)
- [x] A7. Given 계수·K·t / When `epicycles(coeffs, K, t)` / Then 원 K 개(원점 성분 k=0 은 중심 이동으로 처리)의 중심이 이전 원 끝점과 이어지고, 마지막 끝점이 `reconstructPoint(coeffs, K, t)` 와 1e-9 이내로 같다. (테스트 › 에피사이클 연결)

## F5. 프리셋 (필수)
- [x] A8. Given 프리셋 목록 / When 각 프리셋 생성 / Then 5종 이상이고 곡선형은 점 20개 이상(별·사각형은 꼭짓점 다각형), 유한한 좌표, 재표본화가 오류 없이 된다. (테스트 › 프리셋)

## F6. 그리기 UI (필수)
- [x] A9. Given "직접 그리기" 모드 / When 캔버스에서 포인터로 원 모양을 그리고 뗀다 / Then 새 분석이 시작되어 원 개수 최대값이 표본 수 − 1(255)이 되고 애니메이션이 재생된다. (`ui_check.js` › 직접 그리기)
- [x] A10. Given 그리기 모드 / When 점 2개 정도만 찍고 뗀다 / Then 분석하지 않고 "조금 더 길게 그려 주세요" 류 한국어 안내가 보이며 이전 그림이 유지된다. (`ui_check.js` › 짧은 그림)

## F7. 애니메이션 UI (필수)
- [x] A11. Given 첫 화면 / When 0.5초 대기 / Then 기본 프리셋 애니메이션이 재생 중이며(프레임 시각 t 가 증가) 콘솔 오류가 없다. (`ui_check.js` › 첫 화면)
- [x] A12. Given 재생 중 / When 일시정지 클릭 / Then t 가 더 이상 바뀌지 않고, 다시 누르면 재개된다. 속도 슬라이더 값이 t 증가 속도에 반영된다. (`ui_check.js` › 재생 제어)
- [x] A13. Given 원·원래 곡선 표시 토글 / When 끄고 켬 / Then 상태가 화면 그리기 옵션에 반영된다(상태 값 확인). (`ui_check.js` › 토글)
- [x] A14. Given 프리셋 선택 / When "별"로 변경 / Then 새 계수로 다시 분석되고 오차·스펙트럼이 갱신된다. (`ui_check.js` › 프리셋 변경)

## F8. 정보 패널 (필수)
- [x] A15. Given K 슬라이더 / When 5 → 50 으로 변경 / Then 표시된 K 와 오차가 바뀌고, 오차(50) < 오차(5), 표시된 오차가 모듈 계산값과 같다. (`ui_check.js` › 원 개수)
- [x] A16. Given 스펙트럼 패널 / When K 변경 / Then 막대가 그려지고 사용 중 성분 수가 K 와 일치하게 강조된다. (`ui_check.js` › 스펙트럼)

## F9. 페이지 공통 (필수)
- [x] A17. Given 페이지 / When 헤더 확인 / Then 프로젝트 이름, 한 줄 설명, GitHub 폴더 링크, storyboard.html 링크가 있다. (`ui_check.js` › 헤더)
- [x] A18. Given 375px 폭 화면 / When 페이지 열기 / Then 가로 스크롤이 생기지 않고 캔버스가 화면 폭 안에 들어온다. (`ui_check.js` › 모바일)
- [x] A19. Given index.html·storyboard.html / When 검사 / Then 외부 URL 로 불러오는 스크립트·스타일·이미지가 없고 태그 짝이 맞는다. (`tools/check_html.py`)

## F10·F11. 선택 기능
- [x] A20. (선택) Given 하트 / When "오차 1% 맞추기" / Then K 가 오차 ≤ 1% 인 최소값으로 설정된다(모듈 `minKForError` 와 같음). (테스트 › 최소 K + `ui_check.js` › 오차 목표)
- [x] A21. (선택) Given 분석 결과 / When "계수 JSON" 클릭 / Then `format: "fourier-epicycles"` 와 계수 N 개가 담긴 파일이 다운로드된다. (`ui_check.js` › 내보내기)

## 배포
- [x] A22. Given push 완료 / When https://jun-yoonsung.github.io/daily-projects/2026-12-19_fourier-epicycles/ 접속 / Then 페이지가 열린다. (WebFetch 확인) — 2026-12-20: 배포 주소 접속 확인
