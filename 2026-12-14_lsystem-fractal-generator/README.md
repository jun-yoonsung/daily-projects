# L-시스템 프랙탈 생성기 (lsys)

- **상태: 완료**
- 분류: 일반 (형식 문법 · 생성 예술 · 데이터 시각화 · Python CLI)
- 시작일: 2026-12-14
- 마지막 업데이트: 2026-12-14
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 23/23 + 선택 2/2 + 문서 1/1 = 26/26 충족) · [storyboard.html](storyboard.html)

## 프로젝트 설명
외부 의존성 없는 Python 으로 만든 **L-시스템(Lindenmayer system) 프랙탈 생성기**입니다. 규칙 파싱 → 병렬 다시 쓰기 확장 → 2D 거북이 해석 → SVG 출력을 모두 직접 구현했습니다.

- **규칙 파서**: `F=F+F-F` 결정적 규칙과 `F=(3)F[-F]F` 가중치 **확률 규칙**(같은 기호 여러 개, 비율로 선택). 공백 무시. `=` 누락·두 글자 기호·0 이하/숫자 아닌 가중치·결정적 규칙 중복·가중치/무가중치 혼합을 "규칙 n '…': 이유" 한국어 오류로 보고
- **확장기**: 규칙 없는 기호는 그대로, `random.Random(seed)` 로 시드 재현. 결정적 시스템은 다음 반복 길이를 **만들기 전에 정확히 예측**해 상한(기본 2,000,000자)을 넘으면 "(반복 k)" 와 함께 멈추고, 확률적 시스템은 조각을 붙이는 도중 상한을 넘는 즉시 멈춤 → 메모리 폭주 없음
- **거북이**: `F G A B` 그리며 전진, `f` 이동, `+`/`-` 좌/우 회전, `|` 180°, `[`/`]` 상태 저장/복원(분기 깊이 기록), 그 밖의 기호(X, Y …) 무시. 짝 없는 `]` 는 "위치 k: 짝이 없는 ']' 입니다"
- **SVG**: 경계 상자 + 5% 여백 자동 viewBox(y 축 뒤집기), 연속 선분을 path 하나로 병합(`M`/`L`), 좌표 소수 셋째 자리, 크기·선 색·굵기(`non-scaling-stroke`)·배경, **깊이별 색 그라데이션**
- **프리셋 13종**: koch, koch-snowflake, sierpinski, sierpinski-arrowhead, dragon, levy, hilbert, gosper, crystal, plant, weed, bush(확률적), algae
- **CLI**: `list` / `render`(SVG·ASCII 미리보기) / `expand` / `info`(반복별 길이·선분 수·경계 상자·최대 스택, JSON) / `gallery`(모든 프리셋 단일 HTML, 시드 비교 줄)

## 실행 방법
Python 3.10 이상(3.13 에서 테스트), 설치할 패키지 없음.

```bash
cd 2026-12-14_lsystem-fractal-generator

python3 -m lsys list                                         # 프리셋 목록
python3 -m lsys render koch-snowflake -n 4 -o snow.svg       # SVG 저장
python3 -m lsys render plant --gradient --bg "#fff" -o plant.svg
python3 -m lsys render bush -n 5 --seed 7 -o bush.svg        # 같은 시드 → 같은 그림
python3 -m lsys render --axiom F --rule "F=F+F-F-F+F" --angle 90 -n 3 -o custom.svg
python3 -m lsys render --file examples/my-plant.json -o my-plant.svg
python3 -m lsys render hilbert -n 3 --ascii --cols 40         # 터미널 미리보기
python3 -m lsys expand algae -n 5 --limit 10                  # 확장 문자열
python3 -m lsys info dragon -n 12 [--json]                    # 반복별 통계
python3 -m lsys gallery --seeds 4 -o gallery.html             # 갤러리 HTML

python3 -m unittest discover -s tests -v                      # 테스트 25개 (약 1초)
```

종료 코드: 0 정상, 1 정의/확장/해석/파일 오류, 2 사용법 오류(알 수 없는 프리셋, 인자 누락).

### 정의 파일(JSON)
```json
{"name": "my-plant", "axiom": "X", "rules": ["X=F[+X][-X]FX", "F=FF"],
 "angle": 25.7, "heading": 90, "iterations": 5}
```
`axiom`, `rules` 는 필수, 나머지는 선택(기본 각도 90, 방향 0, 보폭 1, 반복 3). CLI 의 `-n/--angle/--heading/--step` 이 파일 값을 덮어씁니다.

### 예제 (`examples/`)
| 파일 | 내용 |
|------|------|
| `gallery.html` | 프리셋 13종 + bush 시드 4개 비교 갤러리 (단일 HTML) |
| `koch-snowflake.svg` | 코흐 눈송이 n=4, 선분 768개 |
| `dragon.svg` | 드래곤 곡선 n=12, 선분 4,096개 |
| `plant.svg`, `bush-seed7.svg` | 깊이별 그라데이션 식물·확률적 덤불 |
| `my-plant.json` / `my-plant.svg` | JSON 정의 파일 예제와 결과 |

## 사용 기술
- Python 3 표준 라이브러리: `argparse`, `random`(시드별 독립 `Random`), `collections.Counter`(길이 예측), `str.translate`(결정적 확장 고속화), `xml`, `html`, `json`
- 테스트: `unittest` — 피보나치 길이·코흐 5^n·눈송이 3·4^n 닫힘·드래곤 2^n 자기 비중첩·힐베르트 8×8 격자 64점 정확히 한 번 방문·가중치 1:3 비율(10,000회)·SVG XML 파싱과 viewBox 포함 검사·path 병합·CLI 종료 코드/오류 메시지
- 화면 확인: 헤드리스 Chromium(Playwright)로 갤러리 카드 13개 SVG 렌더·콘솔 오류/외부 요청 0건

## 구조
```
lsys/
  grammar.py    규칙 파서, LSystem, expand_iter(길이 상한·시드)
  turtle.py     거북이 해석기 → Segment 목록·경계 상자·최대 스택
  svg.py        viewBox·path 병합·그라데이션 SVG
  presets.py    프리셋 13종
  ascii_art.py  선분 → 문자 격자
  gallery.py    단일 HTML 갤러리
  cli.py        명령줄
tests/          unittest 25개
examples/       결과 SVG·갤러리·JSON 정의 예제
```

## 알려진 문제 / 한계
- 3D 거북이·파라메트릭·문맥 의존 L-시스템은 범위 밖(PRD 비목표)
- 그라데이션은 "스택 깊이" 기준이라 `plant` 처럼 `[[X]…]` 가 겹치는 규칙은 가지 위치와 색이 직관과 다를 수 있음
- ASCII 미리보기는 대략적인 모양만 보여 줌(곡선이 촘촘하면 덩어리로 보임)

## TODO
- [x] PRD / 인수 기준 / 스토리보드 작성
- [x] 규칙 파서·확장기(시드·길이 상한)
- [x] 거북이 해석기·SVG(병합·그라데이션)
- [x] 프리셋 13종·CLI 5개 명령·통계·갤러리
- [x] (선택) ASCII 미리보기, 시드 비교 갤러리
- [ ] (아이디어) 선 굵기 감소 기호 `!`, 각도 무작위 흔들림 옵션

## 작업 기록
- 2026-12-14: 문서 3종 작성 → 파서·확장기·거북이·SVG·프리셋 13종·CLI·갤러리·ASCII 구현, 힐베르트 규칙 오타(FY/FX 순서) 테스트로 발견·수정, 테스트 25개·Chromium 화면 확인 통과, 상태 완료 (인수 기준 26/26)
