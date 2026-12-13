# 미니 스프레드시트 (minisheet)

- **상태: 완료**
- 분류: 일반 (웹 프론트엔드 · 수식 파서 · 의존성 그래프)
- 시작일: 2026-12-13
- 마지막 업데이트: 2026-12-13
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 24/24 + 선택 1/1 + 문서 1/1 = 26/26 충족) · [storyboard.html](storyboard.html)

## 프로젝트 설명
외부 의존성 없이 브라우저에서 바로 열리는 **26열 × 50행 미니 스프레드시트**입니다.
수식 파서, 의존성 그래프, 증분 재계산, 순환 참조 감지, 복사 시 참조 이동을 DOM 과 분리된 엔진(`sheet.js`)으로 직접 구현했고,
같은 엔진을 Node 테스트와 브라우저 UI(`index.html`)가 함께 씁니다.

- **수식 언어**: 숫자·문자열(`""` 이스케이프)·`TRUE/FALSE`, `+ - * / ^ & %`, 비교 `= <> < > <= >=`, 괄호, 셀 참조(`A1`, `$A$1`, `A$1`, `$A1`), 범위(`B3:A1` 도 정규화)
  - 엑셀 우선순위: 단항 `-` > `%` > `^`(왼쪽 결합) > `* /` > `+ -` > `&` > 비교 → `=-2^2` 는 4, `=2^3^2` 는 64
- **함수 20개**: SUM AVERAGE MIN MAX COUNT COUNTA IF IFERROR AND OR NOT ROUND(반올림은 0에서 먼 쪽) ABS SQRT POWER MOD CONCAT LEN UPPER LOWER
  - 범위·참조 안의 문자열/빈 칸은 집계에서 제외, 직접 쓴 인자는 숫자로 변환 / IF·IFERROR 는 필요한 쪽만 평가
- **오류 값**: `#DIV/0!` `#VALUE!` `#REF!` `#NAME?` `#CYCLE!` `#ERROR!`(문법 오류, "수식 오류: 5번째 글자 근처 — 식이 필요한데 입력이 끝났습니다" 같은 한국어 메시지) — 참조하는 셀로 전파
- **증분 재계산**: 셀 → 참조 셀 / 역방향 의존 셀 간선을 유지하고, 바뀐 셀에서 (전이적으로) 영향 받는 셀만 Kahn 위상 정렬로 다시 계산. 재귀가 없어 1,000단 체인도 안전
- **순환 참조**: 위상 정렬 뒤 남는 셀(순환 참여 셀 + 그 하류)을 `#CYCLE!` 로 표시, 순환이 풀리면 자동 복구
- **복사/붙여넣기**: 상대 참조는 이동, `$` 고정, 시트 밖으로 밀리면 `#REF!`
- **UI**: 이름 상자·수식 입력줄(원본 표시·직접 편집)·오류 메시지 줄, Enter/Tab/Esc/방향키/F2/더블클릭/바로 타이핑/Delete, Ctrl+Z/Ctrl+Y(최대 200단계), Ctrl+C/Ctrl+V, 참조 셀(파랑)·의존 셀(주황) 강조, 재계산된 셀 깜빡임과 상태줄 "재계산 n개", 다크 모드
- **저장**: localStorage 자동 저장·복원, JSON 저장/열기(형식 검증, 실패 시 기존 시트 유지), 표시 값 CSV(RFC 4180 이스케이프, Excel 용 BOM)
- 예제 시트는 **가상 데이터**로 만든 가계부입니다(항목·금액·환율 모두 임의 값).

## 실행 방법
```bash
cd 2026-12-13_mini-spreadsheet

# 1) 브라우저에서 index.html 을 연다 (서버 불필요, sheet.js 가 같은 폴더에 있어야 함)
xdg-open index.html        # macOS: open index.html

# 2) 엔진 테스트 (Node 18 이상, 설치할 패키지 없음)
npm test                   # = node --test tests/*.test.js

# 3) (개발용) 화면 인수 기준 확인 — Playwright + Chromium 이 있는 환경에서
node tools/ui_check.js [스크린샷 폴더]
python3 tools/check_html.py storyboard.html index.html
```

엔진만 Node 에서 쓰기:
```js
const { Sheet } = require('./sheet.js');
const s = new Sheet();
s.setCell('A1', '10');
s.setCell('B1', '=A1*2');
s.setCell('A1', '21').recalculated;   // ['B1']
s.getValue('B1');                       // 42
```

## 파일 구성
| 파일 | 내용 |
|------|------|
| `sheet.js` | 엔진(UMD): 주소·토크나이저·재귀 하강 파서·평가기·함수·의존성 그래프·재계산·순환 감지·참조 이동·JSON/CSV |
| `index.html` | 그리드 UI (인라인 CSS/JS, `sheet.js` 로드) |
| `tests/*.test.js` | `node:test` 엔진 테스트 18개 (무작위 시트 200개 증분 vs 전체 재계산 대조 포함) |
| `tools/ui_check.js` | 헤드리스 Chromium 화면 인수 기준 확인(9개 항목) |
| `tools/check_html.py` | HTML 태그 짝·외부 의존성 검사 |

## 사용 기술
HTML / CSS / JavaScript(ES2020), Node.js 내장 `node:test`. 화면 확인에만 Playwright(개발 도구, 저장소 의존성 아님).

## TODO
- [x] PRD / 인수 기준 / 스토리보드 작성
- [x] 엔진: 주소·파서·평가·함수 20개·오류 값
- [x] 의존성 그래프·증분 재계산·순환 감지
- [x] 복사 시 참조 이동, JSON/CSV
- [x] 그리드 UI·수식 입력줄·키보드·되돌리기·복사/붙여넣기·저장
- [x] (선택) 의존 관계 강조·재계산 깜빡임
- [ ] (다음에 한다면, PRD 비목표) 범위 선택 복사, 행/열 삽입·삭제, 셀 서식, 열 너비 조절

## 알려진 문제 / 제약
- 한 번에 한 셀만 복사/붙여넣기 할 수 있습니다(범위 선택은 비목표).
- 거듭제곱·SQRT 의 정의되지 않은 결과는 엑셀의 `#NUM!` 대신 `#VALUE!` 로 표시합니다.
- 숫자 표시는 유효숫자 15자리로 반올림합니다(`=0.1+0.2` 는 0.3 으로 보이지만 `=0.1+0.2=0.3` 은 FALSE — 엑셀과 같은 내부 값 유지).

## 작업 기록
- 2026-12-13: PRD·인수 기준·스토리보드 작성 → 엔진(sheet.js)·테스트 18개 → 그리드 UI·저장·강조 구현 → Chromium 화면 확인 9/9, 인수 기준 26/26 충족, 완료
