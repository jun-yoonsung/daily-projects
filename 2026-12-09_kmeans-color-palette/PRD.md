# PRD — K-means 색상 팔레트 추출기 (palettex)

- 작성일: 2026-12-09
- 분류: 일반 (간단한 ML · 이미지 처리 · 데이터 시각화 · Python CLI)

## 1. 배경 / 문제 정의
디자인 시안·사진·일러스트에서 "대표 색 몇 개"를 뽑아 테마 색상표를 만들고 싶을 때가 많다. 보통은 온라인 서비스나
Pillow·scikit-learn 같은 큰 라이브러리를 쓰는데, 내부에서 무슨 일이 일어나는지(픽셀 → 군집 → 대표색) 보이지 않고
결과가 실행마다 달라지기도 한다. 이 프로젝트는 **외부 라이브러리 없이 순수 Python** 으로 PNG 를 직접 읽고,
**K-means(k-means++ 초기화)** 와 **median cut** 두 방식으로 팔레트를 뽑아 비교하며, 결과를 재현 가능하게(시드 고정) 보여 준다.

## 2. 목표 / 비목표
### 목표
- 표준 라이브러리(zlib, struct)만으로 PNG(8비트 RGB/RGBA/그레이, 비인터레이스, 필터 0~4)와 PPM(P3/P6)을 읽는다.
- 시드 고정 k-means++ 초기화 + Lloyd 반복으로 k 개 대표색을 구하고, 비율·HEX·RGB 를 출력한다.
- median cut 방식과 비교(같은 k 에서 평균 제곱 오차 MSE)한다.
- 팔레트로 이미지를 양자화(포스터화)해 PNG 로 저장한다.
- 원본·양자화 이미지·색상 견본·비율 막대·엘보 곡선을 담은 **단일 HTML 리포트**를 만든다.
- k=2..N 에 대한 오차(SSE) 곡선(엘보)을 출력해 k 선택을 돕는다.

### 비목표 (이번 범위에서 하지 않음)
- JPEG/GIF/WebP 디코딩, 16비트·팔레트(인덱스) PNG·인터레이스 PNG (명확한 한국어 오류로 거부)
- Lab 등 지각 색공간 변환(선택 기능으로만 고려), GPU/병렬 처리
- GUI·웹 서버, 이미지 편집 기능

## 3. 대상 사용자
- 디자인 테마 색을 뽑고 싶은 개발자/디자이너
- K-means 동작(초기화, 수렴, 엘보)을 눈으로 확인하고 싶은 학습자

## 4. 핵심 기능 (우선순위)
| ID | 기능 | 우선순위 |
|----|------|----------|
| F1 | PNG 디코더(컬러 타입 0/2/4/6, 8비트, 필터 0~4, CRC 검사) + PPM(P3/P6) 리더 | 필수 |
| F2 | PNG 인코더(RGB 8비트) — 양자화 결과 저장, 디코더와 왕복 일치 | 필수 |
| F3 | K-means: 시드 고정 k-means++ 초기화, Lloyd 반복(최대 반복·허용 오차), 빈 군집 재배치, 샘플링(최대 픽셀 수) | 필수 |
| F4 | Median cut: 가장 범위가 넓은 채널 기준 상자 분할, 상자 평균색 | 필수 |
| F5 | 팔레트 출력: 비율 내림차순, HEX/RGB/비율(%), 표·JSON, MSE | 필수 |
| F6 | 양자화 PNG 저장(`quantize`) | 필수 |
| F7 | 엘보 곡선(`elbow`): k 별 SSE/MSE 표 + 텍스트 막대 | 필수 |
| F8 | HTML 리포트(`report`): 원본/양자화 이미지(data URI), 견본, 비율 막대, 두 알고리즘 비교, 엘보 SVG — 외부 의존성 없음 | 필수 |
| F9 | 예제 이미지 생성기(`sample`): 그라디언트·도형으로 만든 가상 PNG | 필수 |
| F10 | 한국어 오류 메시지 + 종료 코드 2 (파일 없음, 형식 불가, k 범위 오류 등) | 필수 |
| F11 | 투명 픽셀(알파 < 임계값) 제외 옵션 `--alpha-threshold` | 선택 |
| F12 | CSS 변수 / GIMP .gpl 팔레트 내보내기 `--format css|gpl` | 선택 |

## 5. 사용자 시나리오
1. 사용자가 `python3 -m palettex sample samples/sunset.png` 로 예제 이미지를 만든다.
2. `python3 -m palettex extract samples/sunset.png -k 5 --seed 7` 로 대표색 5개(HEX·비율) 표를 본다.
3. 같은 명령을 다시 실행하면 완전히 같은 결과가 나온다(재현성). `--algo mediancut` 으로 바꿔 MSE 를 비교한다.
4. k 를 정하기 어려우면 `elbow samples/sunset.png --max-k 8` 로 오차 곡선을 보고 꺾이는 지점을 고른다.
5. `quantize samples/sunset.png -k 5 -o out/sunset_k5.png` 로 포스터화 이미지를 저장한다.
6. `report samples/sunset.png -k 5 -o out/report.html` 로 HTML 리포트를 만들어 브라우저에서 본다.
7. 지원하지 않는 파일(예: JPEG)을 넣으면 "지원하지 않는 형식" 한국어 오류와 종료 코드 2 를 받는다.

## 6. 입력 · 출력 · 데이터 구조
- 입력: `.png` / `.ppm` 파일 경로, 옵션 `-k`(1~64), `--seed`, `--algo kmeans|mediancut`, `--max-pixels`(샘플링 상한, 기본 20000), `--max-iter`, `--format table|json`
- 내부 이미지: `Image(width, height, pixels: list[tuple[int,int,int]], alpha: list[int] | None)`
- 팔레트: `list[Swatch(rgb: (r,g,b), count: int, ratio: float)]`, 결과 `Result(palette, mse, iterations, algo)`
- 출력: 터미널 표(색 견본은 ANSI 24비트 색 블록, `--no-color` 로 끔), JSON, PNG, HTML

## 7. 기술 스택과 선택 이유
- Python 3.8+ 표준 라이브러리만(zlib, struct, random, json, base64, argparse): 설치 없이 실행, 내부 동작이 투명함
- 테스트: unittest — 디코더는 직접 만든 PNG(모든 필터 유형)와 왕복으로, K-means 는 알려진 군집 데이터와 무차별 비교로 검증
- 리포트: 인라인 CSS + 인라인 SVG 단일 HTML (CDN 없음)

## 8. 일정
- 1일차(2026-12-09): 문서 → PNG/PPM 입출력 → K-means/median cut → CLI(extract/quantize/elbow/sample/report) → 테스트·검증
- 2일차(필요 시): 선택 기능(F11, F12), 성능 개선
- 3일차(필요 시): 마무리·문서 정리

## 9. 리스크 / 제약
- 순수 Python 이라 큰 이미지는 느림 → `--max-pixels` 샘플링으로 군집화, 양자화(전체 픽셀 할당)는 색 캐시로 가속
- RGB 유클리드 거리는 지각 차이와 다름 → 비목표로 명시
- k 가 이미지의 고유 색 수보다 크면 군집이 비게 됨 → 고유 색 수로 k 를 줄이고 경고 출력
