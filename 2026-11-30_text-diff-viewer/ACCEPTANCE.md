# 인수 기준 (ACCEPTANCE) — 텍스트 비교 뷰어

상태 표시: [ ] 미충족 / [x] 충족
테스트 실행: 이 폴더에서 `node --test tests/*.test.js` (엔진), `node tools/ui_check.js` (화면, Playwright 필요 — 개발 확인용)

## F1. 줄 단위 diff (필수)
- [x] AC1-1 Given 같은 텍스트 두 개 / When `diffLines` / Then 모든 연산이 `equal` 이다. — 확인: `test: identical texts`
- [x] AC1-2 Given 원본이 비어 있고 수정본이 3줄 / When diff / Then `insert` 3개. 반대면 `delete` 3개. — 확인: `test: empty side`
- [x] AC1-3 Given 임의 텍스트 쌍 / When diff 결과에서 equal+delete 를 모으면 원본, equal+insert 를 모으면 수정본이 그대로 복원된다. — 확인: `test: reconstruct (random 200 cases)`
- [x] AC1-4 Given `ABCABBA` vs `CBABAC`(글자=줄) / When diff / Then 편집 거리(delete+insert 수)가 최소값 5이다. — 확인: `test: minimal edit script`
- [x] AC1-5 Given `\r\n` 줄바꿈과 마지막 줄바꿈 / When 줄 분리 / Then `\r` 이 남지 않고 마지막 빈 줄은 세지 않는다. — 확인: `test: splitLines`

## F2. 입력과 비교 실행 (필수)
- [x] AC2-1 Given index.html 을 연다 / When 두 입력창에 텍스트를 입력 / Then 별도 클릭 없이 결과가 갱신된다(디바운스). — 확인: `ui_check: auto compare`
- [x] AC2-2 Given 입력 / When "비교" 버튼 클릭 / Then 결과가 표시된다. — 확인: `ui_check: compare button`

## F3. 나란히 보기 (필수)
- [x] AC3-1 Given 1줄이 바뀐 텍스트 / When `toSideBySide` / Then 해당 행은 `kind: 'change'` 로 좌우가 같은 행에 있다. — 확인: `test: side-by-side pairs change`
- [x] AC3-2 Given 삭제 2줄 + 추가 1줄 블록 / When 변환 / Then change 1행 + delete 1행(우측 null). — 확인: `test: side-by-side uneven block`
- [x] AC3-3 Given 예제 / When 화면 확인 / Then 좌우 열에 줄 번호, 삭제=빨강, 추가=초록 배경. — 확인: `ui_check` 스크린샷

## F4. 통합 보기 (필수)
- [x] AC4-1 Given 예제 / When "통합 보기" 탭 클릭 / Then `-`/`+`/공백 접두어와 양쪽 줄 번호가 표시된다. — 확인: `ui_check: unified view`

## F5. 단어 단위 하이라이트 (필수)
- [x] AC5-1 Given `the quick brown fox` vs `the slow brown fox` / When `diffWords` / Then `quick` delete, `slow` insert, 나머지 equal. — 확인: `test: diffWords`
- [x] AC5-2 Given 바뀐 줄 / When 화면 확인 / Then 바뀐 단어만 진한 색 `<mark>` 로 강조된다. — 확인: `ui_check: word marks`

## F6. 옵션 (필수)
- [x] AC6-1 Given 들여쓰기만 다른 두 줄 / When `ignoreWhitespace: true` / Then equal 로 처리되고 표시 텍스트는 수정본 원문이다. — 확인: `test: ignoreWhitespace`
- [x] AC6-2 Given 대소문자만 다른 줄 / When `ignoreCase: true` / Then equal. — 확인: `test: ignoreCase`
- [x] AC6-3 Given 화면 / When 체크박스 토글 / Then 결과가 즉시 갱신된다. — 확인: `ui_check: options`

## F7. 통계 (필수)
- [x] AC7-1 Given 원본 4줄, 수정본 4줄, 동일 3줄 / When `stats` / Then added 1, removed 1, unchanged 3, similarity 75. — 확인: `test: stats`
- [x] AC7-2 Given 둘 다 빈 텍스트 / When stats / Then similarity 100. — 확인: `test: stats empty`

## F8. unified 패치 (필수)
- [x] AC8-1 Given 10줄 중 5번째 줄 변경 / When `toUnifiedPatch` / Then 헤더 `@@ -2,7 +2,7 @@` 와 문맥 3줄이 포함된다. — 확인: `test: unified patch hunk`
- [x] AC8-2 Given 변경 사이 간격이 6줄 이하 / When 패치 / Then 헝크 1개로 병합. 간격 7줄 이상이면 2개. — 확인: `test: unified patch merge`
- [x] AC8-3 Given 동일 텍스트 / When 패치 / Then 빈 문자열. — 확인: `test: unified patch identical`
- [x] AC8-4 Given 결과 / When "패치 복사" 클릭 / Then 클립보드 복사 또는(실패 시) 패치 텍스트 영역이 표시된다. — 확인: `ui_check: patch`
- [x] AC8-5 Given 생성된 패치 / When 시스템 `patch` 명령(GNU patch)으로 원본에 적용 / Then 수정본과 일치. — 확인: `test: patch applies with GNU patch`

## F9. 보조 버튼 (필수)
- [x] AC9-1 Given 빈 화면 / When "예제" 클릭 / Then 두 입력창이 채워지고 결과가 나온다. — 확인: `ui_check: example`
- [x] AC9-2 Given 입력 / When "좌우 바꾸기" / Then 원본·수정본이 교체되고 추가/삭제 수가 뒤바뀐다. — 확인: `ui_check: swap`
- [x] AC9-3 Given 입력 / When "지우기" / Then 두 입력창이 비고 안내 문구가 보인다. — 확인: `ui_check: clear`

## 비기능 (필수)
- [x] ACN-1 `index.html`, `diff.js`, `storyboard.html` 에 외부 URL(http/https) 참조가 없다. — 확인: `test: no external refs`
- [x] ACN-2 2,000줄 vs 2,000줄(변경 약 5%) diff 가 Node 에서 1초 이내. — 확인: `test: performance 2000 lines`
- [x] ACN-3 storyboard.html 태그가 올바르게 닫혀 있다. — 확인: `tools/check_html.py`

## 선택 기능
### F10. 파일 열기
- [x] ACO-1a Given 로컬 텍스트 파일 / When "원본 파일…" 버튼으로 선택 / Then 원본 입력창 내용이 파일 내용과 같고, 라벨에 파일명이 보이고, 결과가 갱신된다. 수정본도 동일. — 확인: `ui_check: file open`
- [x] ACO-1b Given 5MB 를 넘는 파일 / When 선택 / Then 읽지 않고 안내 메시지를 띄우며 입력창은 그대로다. — 확인: `ui_check: file too large`

### F11. 동일 구간 접기
- [x] ACO-2a Given 변경 두 곳 사이에 동일 20줄 / When `foldRows(rows)` / Then 앞 3줄 + 접힘(hidden 14) + 뒤 3줄. — 확인: `test: foldRows middle`
- [x] ACO-2b Given 첫 변경 앞 동일 10줄, 마지막 변경 뒤 동일 10줄 / When `foldRows` / Then 앞쪽은 접힘(7) + 3줄, 뒤쪽은 3줄 + 접힘(7). — 확인: `test: foldRows edges`
- [x] ACO-2c Given 숨길 줄이 4줄 미만인 구간 / When `foldRows` / Then 접지 않는다. 접힌 결과를 펼치면 원래 행 배열과 같다. — 확인: `test: foldRows small gap & roundtrip`
- [x] ACO-2d Given 긴 동일 구간이 있는 입력 / When 화면 확인 / Then "n줄 숨김" 행이 보이고, 클릭하면 그 자리에 n줄이 펼쳐진다(나란히·통합 보기 모두). — 확인: `ui_check: fold expand`
- [x] ACO-2e Given 접힌 결과 / When "동일 구간 접기" 체크 해제 / Then 접힘 행이 하나도 없다. — 확인: `ui_check: fold toggle`

### F12. 다음/이전 변경 이동
- [x] ACO-3a Given 행 배열 / When `changeBlocks(rows)` / Then 연속된 비-equal 행 묶음의 첫 인덱스 목록을 돌려준다(변경 없으면 빈 배열). — 확인: `test: changeBlocks`
- [x] ACO-3b Given 변경 블록 n개 / When "▼ 다음" 클릭 / Then "변경 1/n" 표시, 해당 행에 강조 표시(`.current`)가 붙고 결과 영역 안에 보인다. 마지막에서 다음 → 1, 처음에서 이전 → n 으로 순환. — 확인: `ui_check: nav`
- [x] ACO-3c Given 차이가 없는 입력 / When 화면 확인 / Then 이전/다음 버튼이 비활성화된다. — 확인: `ui_check: nav disabled`

## 검증 기록
- 2026-11-30: `node --test tests/*.test.js` 18/18 통과(GNU patch 적용 테스트 포함), `node tools/ui_check.js` 13/13 통과(Chromium), `python3 tools/check_html.py storyboard.html index.html` OK → 필수 29/29 충족, 선택 0/3
- 2026-11-30 (2차): 선택 기능 F10~F12 구현. `node --test tests/*.test.js` 22/22 통과(foldRows 3개·changeBlocks 1개 추가), `node tools/ui_check.js` 19/19 통과(file open·file too large·fold expand·fold toggle·nav·nav disabled 추가), `python3 tools/check_html.py storyboard.html index.html` OK → 필수 29/29, 선택 10/10 충족 (전체 39/39)
- 참고 성능 측정(Node): 5,000줄 변경 5% 18ms, 5,000줄 변경 30% 83ms, 10,000줄 변경 5% 23ms
