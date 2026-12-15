# 미니 마크다운 → HTML 변환기 (mdconv)

- **상태: 완료**
- 분류: 일반 (파서 · 텍스트 처리 · Python CLI)
- 시작일: 2026-12-15
- 마지막 업데이트: 2026-12-15
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 25/25 + 선택 2/2 + 문서 1/1 = 28/28 충족) · [storyboard.html](storyboard.html)

## 프로젝트 설명
외부 의존성 없이 Python 표준 라이브러리만으로 만든 **마크다운(CommonMark + GFM 자주 쓰는 부분집합) → HTML 변환기**입니다. 블록 파싱과 인라인 파싱을 분리한 2단계 구조입니다.

- **블록 파서** (`mdconv/blocks.py`): ATX 제목(닫는 `#` 제거), 문단, 수평선, 펜스 코드(``` / ~~~, 언어 정보, 닫히지 않으면 문서 끝까지, 펜스 들여쓰기만큼 내용 들여쓰기 제거), 인용문(중첩·지연 연속 줄), 목록(`- * +` / `1.` `1)`, 시작 번호, 내용 시작 열 기준 중첩, 기호가 바뀌면 새 목록, **촘촘/느슨한 목록 구분**), 작업 목록, GFM 표(정렬·`\|`·열 수 맞추기). 컨테이너는 접두어를 벗긴 줄을 재귀 파싱
- **인라인 파서** (`mdconv/inline.py`): 백슬래시 이스케이프, 백틱 개수가 같은 코드 스팬, 자동 링크(URL·이메일), 링크/이미지(괄호 중첩 URL, `<…>` 목적지, `"제목"`), 강제 줄바꿈, 그리고 **구분자 스택 알고리즘**으로 `*`/`_`/`~~` 를 짝지어 em/strong/del 생성(좌/우 플랭킹 규칙, 단어 안 `_` 무시, 사이에 낀 구분자 비활성화로 항상 올바른 중첩)
- **안전한 출력**: 모든 텍스트·속성 HTML 이스케이프, 원시 HTML 은 글자로 표시, `javascript:`·`vbscript:`·`data:`·`file:` URL 을 `#` 으로 바꿈(제어 문자/공백 섞어 우회 방지, `data:image/png|gif|jpeg|webp` 이미지만 허용)
- **제목 앵커·목차**: 한글을 유지하는 슬러그 id(중복 시 `-1`, `-2`), `--toc` 중첩 목차
- **CLI**: 파일/표준 입력, `-o` 저장(폴더 자동 생성)·요약, `--standalone`(내장 CSS·다크 모드·sticky 목차의 완전한 HTML 문서), `--title`, `--stats`, `--ast`

## 실행 방법
Python 3.10 이상(3.13 에서 테스트), 설치할 패키지 없음.

```bash
cd 2026-12-15_markdown-html-converter

python3 -m mdconv examples/guide.md                       # HTML 조각을 표준 출력으로
python3 -m mdconv examples/guide.md --standalone --toc -o out/guide.html
cat notes.md | python3 -m mdconv - --stats                # 통계
python3 -m mdconv examples/guide.md --ast                 # 블록 트리

python3 -m unittest discover -s tests -v                  # 테스트 27개 (1초 미만)
```

라이브러리로도 쓸 수 있습니다: `from mdconv import convert, standalone` → `convert("# 제목", toc=True)`.

종료 코드: 0 정상, 1 파일 오류(없음·폴더·UTF-8 아님·쓰기 실패), 2 사용법 오류.

예제: [examples/guide.md](examples/guide.md) → [examples/guide.html](examples/guide.html) (`--standalone --toc` 결과)

## 사용 기술
- Python 3 표준 라이브러리: `re`, `html`, `unicodedata`, `argparse`, `unittest`, `html.parser`
- 검증: unittest 27개(블록·인라인·안전성·목차·CLI), 시드 고정 무작위 마크다운 퍼즈(태그 균형·`<script` 없음), 헤드리스 Chromium(Playwright) 화면 확인

## 알려진 차이 / 제약 (비목표)
- 참조 링크 정의(`[a]: url`), setext 제목(`===` 밑줄), 들여쓰기 코드 블록, 원시 HTML 통과, 각주는 지원하지 않습니다(일반 텍스트로 남음). 문단 다음 `---` 는 setext 제목이 아니라 수평선입니다.
- 강조 규칙에서 CommonMark 의 "3의 배수 규칙"은 구현하지 않아 `***a**b*` 같은 드문 조합은 다른 구현과 결과가 다를 수 있습니다.
- 링크 안의 링크(`[바깥 [안쪽](/i)](/o)`)는 바깥 링크를 살리고 안쪽을 글자로 둡니다(CommonMark 는 반대).
- 탭은 4칸 공백으로 펼칩니다(코드 블록 안 포함).

## TODO
- [x] PRD / 인수 기준 / 스토리보드 작성
- [x] 블록 파서 (제목·문단·수평선·펜스 코드·인용·목록·작업 목록·표)
- [x] 인라인 파서 (이스케이프·코드 스팬·링크·이미지·자동 링크·구분자 스택 강조·줄바꿈)
- [x] 안전한 출력 + 무작위 퍼즈 테스트
- [x] 제목 슬러그 / 목차 / standalone 문서 / CLI / --stats / --ast
- [ ] (추가 아이디어) 참조 링크 정의, setext 제목, 각주

## 작업 기록
- 2026-12-15: PRD·인수 기준·스토리보드 작성 → 블록/인라인 파서·렌더러·CLI·예제 구현, 퍼즈 중 발견한 "빈 목록 항목 + 빈 줄" 무한 루프 수정, 테스트 27개·Chromium 화면 확인 통과, 상태 완료 (28/28)
