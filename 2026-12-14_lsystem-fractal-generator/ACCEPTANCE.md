# 인수 기준 — L-시스템 프랙탈 생성기 (lsys)

상태 표시: [ ] 미충족 / [x] 충족. **현황(2026-12-14): 필수 23/23 + 선택 2/2 + 문서 1/1 = 26/26 충족** (unittest 25개 통과 + 헤드리스 Chromium 으로 갤러리 카드 13/13·SVG 렌더·storyboard 장면 7개·콘솔 오류/외부 요청 없음 확인, HTMLParser 태그 균형 검사 통과)
확인 명령은 프로젝트 폴더(`2026-12-14_lsystem-fractal-generator`)에서 실행합니다.
테스트 전체 실행: `python3 -m unittest discover -s tests -v`

## F1. 규칙 파서 (필수)
- [x] A1. Given 규칙 `["F=F+F-F", " X = F[+X]-X "]` / When 파싱 / Then `F`, `X` 각각 결정적 규칙 1개가 만들어지고 공백은 무시된다. (테스트 `test_grammar.ParseTest.test_deterministic`)
- [x] A2. Given `["F=(1)F[+F]F", "F=(3)F[-F]F"]` / When 파싱 / Then `F` 에 가중치 1·3 규칙 2개가 생기고 확률 0.25/0.75 로 정규화된다. (테스트 `test_grammar.ParseTest.test_stochastic`)
- [x] A3. Given `FF+F`(= 없음), `=F`(기호 없음), `FG=F`(두 글자 기호), `F=(0)F`, `F=(abc)F`, 같은 기호 결정적 규칙 중복, 가중치/무가중치 혼합 / When 파싱 / Then 각각 몇 번째 규칙인지와 이유가 담긴 한국어 `LSystemError`. (테스트 `test_grammar.ParseTest.test_errors`)

## F2. 확장기 (필수)
- [x] A4. Given 조류 성장 `A=AB, B=A`, 공리 `A` / When n=0..7 확장 / Then 길이가 피보나치 수 1,2,3,5,8,13,21,34 이고 n=4 결과는 `ABAABABA`. (테스트 `test_grammar.ExpandTest.test_algae`)
- [x] A5. Given 규칙이 없는 기호(`+ - [ ]` 등) / When 확장 / Then 그대로 유지된다. 코흐 곡선 `F=F+F-F-F+F` n=3 의 `F` 개수는 5^3=125. (테스트 `test_grammar.ExpandTest.test_identity_and_count`)
- [x] A6. Given 확률 규칙과 시드 7 / When 두 번 확장 / Then 결과가 같고, 시드 8 과는 다르다. 10,000 회 단일 기호 확장에서 가중치 1:3 규칙 선택 비율이 0.75±0.02. (테스트 `test_grammar.ExpandTest.test_seed_reproducible`)
- [x] A7. Given `F=FF` 공리 `F`, 최대 길이 1000 / When n=10 확장 / Then 결과(1024)가 만들어지기 전에 "최대 길이(1000)를 넘습니다 (반복 10)" 오류. (테스트 `test_grammar.ExpandTest.test_max_length`)

## F3. 거북이 해석기 (필수)
- [x] A8. Given `F+F+F+F`, 각도 90, 시작 방향 0, 보폭 1 / When 해석 / Then 선분 4개로 단위 정사각형을 그리고 끝점이 시작점(0,0)으로 돌아온다(오차 1e-9). (테스트 `test_turtle.TurtleTest.test_square`)
- [x] A9. Given `F[+F]F` / When 해석 / Then `]` 뒤에 위치·방향이 `[` 시점으로 복원되어 세 번째 선분이 (1,0)→(2,0), 최대 스택 깊이 1, 분기 선분의 depth 는 1. (테스트 `test_turtle.TurtleTest.test_brackets`)
- [x] A10. Given `fFfF`, `F|F`, `FXYF` / When 해석 / Then `f` 는 선분 없이 이동, `|` 는 180° 회전(되돌아옴), X·Y 는 무시된다. G·A·B 도 그리는 기호. (테스트 `test_turtle.TurtleTest.test_moves`)
- [x] A11. Given `F]F` / When 해석 / Then "위치 2: 짝이 없는 ']'" 한국어 오류. `[F` 처럼 닫히지 않은 `[` 는 오류 없이 그린다. (테스트 `test_turtle.TurtleTest.test_unbalanced`)

## F4. SVG 출력 (필수)
- [x] A12. Given 프리셋 렌더 결과 / When SVG 생성 / Then `xml.etree` 로 파싱되는 올바른 XML 이며 `viewBox` 가 경계 상자+여백을 포함하고, 모든 path 좌표가 viewBox 안에 있다. (테스트 `test_svg.SvgTest.test_wellformed_viewbox`)
- [x] A13. Given 연속으로 그려지는 선분 4개(정사각형) / When SVG 생성 / Then path 하나(`M` 1개 + `L` 4개)로 병합되고, `f` 로 끊긴 경우 `M` 이 새로 시작된다. (테스트 `test_svg.SvgTest.test_path_merge`)
- [x] A14. Given `--width 400 --stroke "#123456" --bg "#ffffff" --stroke-width 2` 와 `--gradient` / When SVG 생성 / Then 해당 속성이 반영되고, 그라데이션 모드에서는 깊이별로 다른 색의 path 가 생긴다. 선분이 0개인 그림도 올바른 SVG. (테스트 `test_svg.SvgTest.test_style_options`)

## F5. 프리셋 (필수)
- [x] A15. Given 내장 프리셋 / When `list` / Then 10종 이상이 이름·설명·권장 반복 수와 함께 나오고, 모든 프리셋이 권장 반복 수에서 오류 없이 렌더된다. (테스트 `test_presets.PresetTest.test_all_render`)
- [x] A16. Given 코흐 눈송이 n=4 / When 해석 / Then 선분 3·4^4=768개, 닫힌 도형(끝점=시작점, 오차 1e-6). 드래곤 곡선 n=10 은 선분 2^10=1024개. (테스트 `test_presets.PresetTest.test_known_counts`)
- [x] A17. Given 힐베르트 곡선 n=3(보폭 1) / When 해석 / Then 선분 63개가 8×8 격자 64점을 정확히 한 번씩 방문한다(자기 교차 없음). (테스트 `test_presets.PresetTest.test_hilbert_visits_grid`)

## F6. CLI (필수)
- [x] A18. Given `python3 -m lsys render koch-snowflake -n 4 -o out/snow.svg` / When 실행 / Then 종료 코드 0, 파일 생성, stdout 에 선분 수·파일 크기 요약. (테스트 `test_cli.CliTest.test_render_preset`)
- [x] A19. Given `render --axiom F --rule "F=F+F-F-F+F" --angle 90 -n 2 -o x.svg` 와 `--file def.json` / When 실행 / Then 사용자 정의 규칙으로 렌더된다(선분 25개). JSON 의 필수 키 누락은 한국어 오류·종료 코드 1. (테스트 `test_cli.CliTest.test_custom_rules`)
- [x] A20. Given `expand algae -n 4` / When 실행 / Then `ABAABABA` 출력. `--limit 5` 이면 앞 5글자와 "… (총 8자)". (테스트 `test_cli.CliTest.test_expand`)
- [x] A21. Given 잘못된 규칙 / 없는 프리셋 / 짝 없는 `]` / When 실행 / Then 각각 종료 코드 1 / 2 / 1 과 stderr 한국어 오류(트레이스백 없음). (테스트 `test_cli.CliTest.test_errors`)

## F7. 통계 (필수)
- [x] A22. Given `info koch -n 3` 과 `--json` / When 실행 / Then 반복 0..3 의 길이 표, 선분 수, 경계 상자, 최대 스택 깊이가 나오고 JSON 은 파싱 가능하며 `iterations[-1].length` 가 실제 확장 길이와 같다. (테스트 `test_cli.CliTest.test_info`)

## F8. 갤러리 (필수)
- [x] A23. Given `gallery -o out/gallery.html` / When 실행 / Then 모든 프리셋의 인라인 SVG 카드(이름·규칙·반복 수·선분 수)가 들어 있고, 외부 리소스(`http`, `<script src`, `<link`) 없이 열린다. 헤드리스 브라우저에서 콘솔 오류 없이 카드 수가 프리셋 수와 같다. (테스트 `test_cli.CliTest.test_gallery` + Chromium 화면 확인)

## F9. ASCII 미리보기 (선택)
- [x] A24. Given `render hilbert -n 2 --ascii --cols 40` / When 실행 / Then 파일 없이 터미널에 선분을 래스터화한 문자 그림(최대 40열)이 나오고, 빈 그림이 아니다. (테스트 `test_cli.CliTest.test_ascii`)

## F10. 시드 비교 (선택)
- [x] A25. Given `gallery --seeds 4` / When 실행 / Then 확률적 프리셋마다 시드 4개 그림을 나란히 보여 주는 줄이 추가되고 서로 다른 그림이다. (테스트 `test_cli.CliTest.test_gallery_seeds`)

## 문서
- [x] A26. storyboard.html 이 외부 의존성 없이 열리고 태그가 닫혀 있으며 PRD 시나리오와 장면이 일치한다. (HTMLParser 태그 균형 검사 + Chromium 콘솔 오류 확인)
