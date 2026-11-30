# 텍스트 비교 뷰어 (Text Diff Viewer)

- **상태: 진행 중** (필수 기준 모두 충족, 선택 기능 남음)
- 분류: 일반
- 시작일: 2026-11-30
- 마지막 업데이트: 2026-11-30
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 29/29, 선택 0/3) · [storyboard.html](storyboard.html)

## 프로젝트 설명
두 텍스트(문서 초안, 설정 파일, 코드 조각 등)의 차이를 **브라우저에서 파일 하나로** 보여주는 비교 도구입니다.
서버·외부 라이브러리·CDN 없이 동작하므로 입력한 텍스트가 브라우저 밖으로 나가지 않습니다.

- **줄 단위 diff**: Myers O(ND) 알고리즘으로 최소 편집 스크립트를 계산 (`diff.js`)
- **나란히 보기 / 통합 보기** 전환, 줄 번호, 삭제=빨강·추가=초록
- 바뀐 줄 쌍은 **단어(토큰) 단위 하이라이트** — 한글/영문/숫자 단어, 공백, 기호를 각각 토큰으로 나눔
- 옵션: **공백 무시**(앞뒤 공백 제거 + 연속 공백 1개로), **대소문자 무시** — 비교에만 적용하고 화면에는 원문 표시
- 통계: 추가/삭제/동일 줄 수, 유사도 = 2·동일 / (원본 줄 + 수정본 줄)
- **패치 복사**: 문맥 3줄 unified diff 생성 → 클립보드 복사(막히면 텍스트 영역에 표시). GNU `patch` 로 적용 가능함을 테스트로 확인
- 예제 / 좌우 바꾸기 / 지우기, 입력 후 0.25초 뒤 자동 비교

## 실행 방법
```bash
# 사용: index.html 을 브라우저로 열기 (더블클릭). 설치 불필요.
open index.html            # macOS  (Windows: start index.html, Linux: xdg-open index.html)

# 엔진 테스트 (Node.js 18 이상, 외부 패키지 없음)
node --test tests/*.test.js

# 화면 인수 기준 확인 (개발용, Playwright 가 설치된 환경에서만)
node tools/ui_check.js [스크린샷 폴더]

# HTML 태그·외부 의존성 검사
python3 tools/check_html.py storyboard.html index.html
```

## 파일 구성
| 파일 | 내용 |
|------|------|
| `index.html` | 화면(UI) — HTML/CSS/JS 인라인, `diff.js` 만 로드 |
| `diff.js` | diff 엔진 (브라우저 전역 `TextDiff` / Node `require`) |
| `tests/diff.test.js` | 엔진 단위 테스트 18개 (`node:test`) |
| `tools/ui_check.js` | Playwright 화면 확인 스크립트 |
| `tools/check_html.py` | HTML 태그 균형·외부 참조 검사 |

## 사용 기술
순수 HTML/CSS/JavaScript(ES2020), Node.js 내장 테스트 러너(`node:test`), Python 표준 라이브러리(`html.parser`). `package.json` 의존성 없음.

## TODO
- [x] PRD / 인수 기준 / 스토리보드 작성
- [x] Myers diff 엔진 + 단어 diff + 통계 + unified 패치
- [x] 나란히/통합 보기 UI, 옵션, 예제·바꾸기·지우기, 패치 복사
- [ ] (선택 F10) 파일 열기 — FileReader 로 로컬 파일 읽기
- [ ] (선택 F11) 긴 동일 구간 접기("n줄 숨김" 행, 클릭 시 펼침)
- [ ] (선택 F12) 다음/이전 변경으로 이동 버튼
- [ ] 5,000줄 이상 입력 시 성능 측정, 필요하면 Web Worker 로 분리 검토

## 알려진 문제 / 제약
- 공백/대소문자 무시 옵션을 켠 상태의 패치는 동일 줄을 원본 원문으로 출력하므로, 원본에 적용해도 수정본과 공백·대소문자가 다를 수 있습니다(옵션 끈 패치는 정확).
- 두 텍스트가 **마지막 줄바꿈 유무만** 다를 경우 차이로 표시하지 않습니다.
- `file://` 로 열었을 때 브라우저에 따라 클립보드 복사가 막힐 수 있어, 그 경우 패치 텍스트 영역에서 직접 복사해야 합니다.

## 작업 기록
- 2026-11-30: 프로젝트 시작. PRD·인수 기준·스토리보드 작성 → diff 엔진/테스트 18개, UI 구현, Playwright 화면 확인 13개 통과 (필수 29/29)
