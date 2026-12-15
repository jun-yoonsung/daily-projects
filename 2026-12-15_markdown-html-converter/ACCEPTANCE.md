# 인수 기준 — 미니 마크다운 → HTML 변환기 (mdconv)

상태 표시: [ ] 미충족 / [x] 충족. **현황(2026-12-15): 필수 25/25 + 선택 2/2 + 문서 1/1 = 28/28 충족** (unittest 27개 통과 — 무작위 퍼즈 500개 태그 균형 포함, 헤드리스 Chromium 으로 standalone 문서 콘솔 오류·외부 요청 0건·목차 7개 링크 이동·모바일 390px 가로 넘침 없음, storyboard 장면 6개 확인)
확인 명령은 프로젝트 폴더(`2026-12-15_markdown-html-converter`)에서 실행합니다.
테스트 전체 실행: `python3 -m unittest discover -s tests -v`

## F1. 기본 블록 (필수)
- [x] A1. Given `# 제목` ~ `###### 제목`, `#제목`(공백 없음), `####### x` / When 변환 / Then 앞의 6개는 `<h1>`~`<h6>`, 뒤의 둘은 문단. 끝의 `##` 닫는 기호는 제거된다. (테스트 `test_blocks.BlockTest.test_headings`)
- [x] A2. Given 빈 줄로 나뉜 두 문단(첫 문단은 2줄) / When 변환 / Then `<p>` 2개, 첫 문단의 두 줄은 줄바꿈 문자로 이어진 한 문단. (테스트 `test_blocks.BlockTest.test_paragraphs`)
- [x] A3. Given `---`, `* * *`, `___` / When 변환 / Then 각각 `<hr />`. 문단 바로 다음 `---` 도 hr. (테스트 `test_blocks.BlockTest.test_hr`)
- [x] A4. Given 언어 `python` 인 ``` 펜스 코드(안에 `<b>`·`# 제목 아님`·빈 줄) 와 ~~~ 펜스, 닫히지 않은 펜스 / When 변환 / Then `<pre><code class="language-python">` 안에 이스케이프된 원문 그대로, 닫히지 않으면 문서 끝까지 코드. (테스트 `test_blocks.BlockTest.test_fenced_code`)

## F2. 컨테이너 블록 (필수)
- [x] A5. Given `> 인용` 안에 `> > 중첩`, `> - 목록`, `> # 제목` / When 변환 / Then 중첩 `<blockquote>` 와 그 안의 목록·제목. (테스트 `test_blocks.ContainerTest.test_blockquote`)
- [x] A6. Given `-`,`*`,`+` 목록과 `3.` 으로 시작하는 순서 목록, 2단계 들여쓰기 중첩 / When 변환 / Then `<ul>`, `<ol start="3">`, 중첩 `<ul>` 이 상위 `<li>` 안에 들어간다. 다른 기호로 바뀌면 새 목록. (테스트 `test_blocks.ContainerTest.test_lists`)
- [x] A7. Given 항목 사이에 빈 줄이 있는 목록과 없는 목록 / When 변환 / Then 느슨한 목록은 `<li><p>…</p></li>`, 촘촘한 목록은 `<li>…</li>`. (테스트 `test_blocks.ContainerTest.test_tight_loose`)
- [x] A8. Given 목록 항목 안에 들여쓴 펜스 코드와 두 번째 문단 / When 변환 / Then 코드와 문단이 같은 `<li>` 안에 들어간다. (테스트 `test_blocks.ContainerTest.test_item_children`)
- [x] A9. Given `- [ ] 할 일`, `- [x] 완료` / When 변환 / Then `<input type="checkbox" disabled />` 와 `checked` 속성이 붙은 작업 목록. (테스트 `test_blocks.ContainerTest.test_task_list`)

## F3. 표 (필수)
- [x] A10. Given 헤더 `| 이름 | 점수 | 비고 |`, 구분 `|:--|--:|:-:|`, 행 2개(하나는 셀 부족, 하나는 `\|` 포함, `**굵게**` 포함) / When 변환 / Then `<table><thead>…<tbody>`, 정렬 `style="text-align:left/right/center"`, 부족한 셀은 빈 `<td>`, `\|` 는 글자 `|`, 셀 인라인 처리. (테스트 `test_blocks.TableTest.test_table`)
- [x] A11. Given 구분 줄 열 수가 헤더와 다르거나 구분 줄이 없는 `|` 줄 / When 변환 / Then 표가 아니라 문단. (테스트 `test_blocks.TableTest.test_not_table`)

## F4. 인라인 (필수)
- [x] A12. Given `*기울임* **굵게** _기울임_ __굵게__ ***둘다***` / When 변환 / Then `<em>`, `<strong>`, `<em><strong>` 조합이 올바르게 중첩. (테스트 `test_inline.InlineTest.test_emphasis`)
- [x] A13. Given `snake_case_name`, `2 * 3 * 4`, `**열림만`, `*a **b** c*` / When 변환 / Then 단어 안 `_`·공백으로 둘러싸인 `*`·짝 없는 구분자는 글자 그대로, 마지막은 em 안에 strong. (테스트 `test_inline.InlineTest.test_emphasis_edge`)
- [x] A14. Given `` `a<b` ``, ``` `` a`b `` ```, `` `*x*` `` / When 변환 / Then `<code>a&lt;b</code>`, `<code>a`b</code>`, 코드 안 `*` 는 강조되지 않음. 짝 없는 백틱은 글자. (테스트 `test_inline.InlineTest.test_code_span`)
- [x] A15. Given `\*별\*`, `\# x`, `\\` / When 변환 / Then 이스케이프된 글자가 그대로 나온다. (테스트 `test_inline.InlineTest.test_escapes`)
- [x] A16. Given `[링크](https://a.com "제목")`, `![고양이](cat.png)`, `<https://b.com>`, `[*강조* 링크](/x)`, `~~취소~~` / When 변환 / Then `<a href title>`, `<img src alt />`, 자동 링크, 링크 텍스트 안 강조, `<del>`. 괄호가 든 URL `(a_(b))` 도 처리. (테스트 `test_inline.InlineTest.test_links_images`)
- [x] A17. Given 줄 끝 공백 2개, 줄 끝 `\` / When 변환 / Then `<br />`. 문단 마지막 줄 끝 공백은 무시. (테스트 `test_inline.InlineTest.test_hard_break`)

## F5. 안전한 출력 (필수)
- [x] A18. Given `<script>alert(1)</script>`, `a & b < c`, 링크 제목의 `"` / When 변환 / Then `&lt;script&gt;`, `&amp;`, `&quot;` 로 이스케이프되고 실제 `<script` 태그는 출력에 없다. (테스트 `test_safety.SafetyTest.test_escape`)
- [x] A19. Given `[x](javascript:alert(1))`, `[x]( JavaScript:alert(1))`, `[x](data:text/html,…)`, `![x](data:image/png;base64,AAA)` / When 변환 / Then 앞의 셋은 `href="#"`, 이미지의 data:image 는 허용. (테스트 `test_safety.SafetyTest.test_unsafe_urls`)
- [x] A20. Given 시드 고정 무작위 마크다운 500개(문법 기호 무작위 조합) / When 변환 / Then 예외 없이 끝나고 모든 출력이 HTMLParser 기준 태그 균형(void 태그 제외)이 맞으며 `<script` 가 없다. (테스트 `test_safety.SafetyTest.test_fuzz_balanced`)

## F6. 제목 앵커·목차 (필수)
- [x] A21. Given `# Hello World!`, `## 설치 방법`, 같은 제목 `## 설치 방법` 반복 / When 변환 / Then id 가 `hello-world`, `설치-방법`, `설치-방법-1`. (테스트 `test_toc.TocTest.test_slugs`)
- [x] A22. Given h1·h2·h3·h2 구조 / When `toc=True` 변환 / Then 중첩 `<nav class="toc"><ul>` 이 각 제목 id 로 `href="#…"` 링크하고, 제목 순서·깊이가 일치. (테스트 `test_toc.TocTest.test_toc_nested`)

## F7. CLI (필수)
- [x] A23. Given `python3 -m mdconv examples/guide.md` / When 실행 / Then 종료 코드 0, stdout 에 HTML 조각. `-` 로 표준 입력 변환도 동작. (테스트 `test_cli.CliTest.test_basic_and_stdin`)
- [x] A24. Given `--standalone --toc --title 안내 -o out/guide.html` / When 실행 / Then `<!DOCTYPE html>`, `<title>안내</title>`, 내장 `<style>`, 목차가 든 파일이 생성되고 불러오는 외부 리소스(`http`로 시작하는 `src`, `<link`, `<script`)가 없다(본문 `<a href>` 링크는 탐색용이라 허용). stdout 에 요약. 헤드리스 브라우저에서 콘솔 오류 없이 열리고 목차 링크가 제목으로 이동. (테스트 `test_cli.CliTest.test_standalone` + Chromium 화면 확인)
- [x] A25. Given 없는 파일 / When 실행 / Then stderr 에 "파일을 찾을 수 없습니다" 한국어 오류, 종료 코드 1, 트레이스백 없음. 인자 없음은 종료 코드 2. (테스트 `test_cli.CliTest.test_errors`)

## F8. 통계 (선택)
- [x] A26. Given `--stats` / When 실행 / Then 블록 종류별 개수·제목 수·링크/이미지 수·단어 수가 출력되고, 예제 문서의 값이 기대값과 같다. (테스트 `test_cli.CliTest.test_stats`)

## F9. AST 출력 (선택)
- [x] A27. Given `--ast` 와 목록 안 코드가 있는 입력 / When 실행 / Then `document > list > item > code` 구조가 들여쓰기 트리로 출력된다. (테스트 `test_cli.CliTest.test_ast`)

## 문서
- [x] A28. storyboard.html 이 외부 의존성 없이 열리고 태그가 닫혀 있으며 PRD 시나리오와 장면이 일치한다. (HTMLParser 태그 균형 검사 + Chromium 콘솔 오류 확인)
