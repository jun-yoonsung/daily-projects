# K-means 색상 팔레트 추출기 (palettex)

- **상태: 완료**
- 분류: 일반 (간단한 ML · 이미지 처리 · 데이터 시각화 · Python CLI)
- 시작일: 2026-12-09
- 마지막 업데이트: 2026-12-09
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 19/19 + 선택 2/2 + 문서 2/2 = 23/23 충족) · [storyboard.html](storyboard.html)
- 예시 결과: [examples/sunset_report.html](examples/sunset_report.html) (HTML 리포트) · [examples/sunset_k5.png](examples/sunset_k5.png) (5색 양자화)

## 프로젝트 설명
외부 라이브러리 없이 **순수 Python 표준 라이브러리**(zlib, struct, random …)만으로 이미지에서 대표색을 뽑는 CLI 입니다.
PNG 를 직접 디코딩하고, **K-means(k-means++ 초기화, 시드 고정)** 와 **median cut** 두 방식으로 팔레트를 만들어 오차(MSE)로 비교하며,
양자화(포스터화) PNG 와 단일 파일 HTML 리포트를 만듭니다.

- **이미지 입출력**: PNG 디코더(8비트 그레이/그레이+알파/RGB/RGBA, 필터 0~4 복원, 청크 CRC 검사) · PPM(P3/P6, 주석 허용) 리더 · PNG 인코더(줄별 적응형 필터)
  - 16비트·인터레이스·팔레트 PNG, JPEG 등은 이유를 밝힌 한국어 오류로 거부
- **K-means**: 고유 색 + 개수(가중치)로 압축해 계산 → 가중 k-means++ 초기화 → Lloyd 반복(배정이 더 이상 바뀌지 않을 때까지, 최대 `--max-iter`), 빈 군집은 가장 먼 점으로 재배치
- **median cut**: 범위가 가장 넓은 채널의 가중 중앙값에서 상자를 나누고 상자 평균색을 대표색으로 사용
- **샘플링**: 픽셀이 `--max-pixels`(기본 20,000)보다 많으면 시드 고정 무작위 샘플로 군집화하고, 비율·MSE 는 **전체 픽셀**로 계산
- **k > 고유 색 수**면 k 를 줄이고 경고 출력, 투명 픽셀은 `--alpha-threshold` 로 제외(기본: 알파 0 만 제외)
- **출력**: 표(터미널이면 24비트 ANSI 색 견본) / JSON / CSS 변수 / GIMP `.gpl`, 양자화 PNG, 엘보 곡선, HTML 리포트(이미지는 data URI, 인라인 SVG, 다크 모드 대응, 외부 요청 없음)

예제 이미지 `samples/sunset.png` 는 `sample` 명령이 만든 **가상 합성 이미지**(노을 그라디언트·해·산·바다 + 잡음)입니다. 실제 사진이 아닙니다.

## 실행 방법
Python 3.8 이상(3.13 에서 테스트), 설치할 패키지 없음 (`requirements.txt` 는 비어 있음).

```bash
cd 2026-12-09_kmeans-color-palette

python3 -m palettex sample samples/sunset.png --seed 1
# 예제 이미지 저장: samples/sunset.png (160x100, 고유 색 566개)

python3 -m palettex extract samples/sunset.png -k 5 --seed 7
# 알고리즘: kmeans (k-means++, 시드 7) · 반복 9회 · 샘플 16,000 / 전체 16,000 픽셀
#  #  견본  HEX      RGB              비율
#  1        #2f4168  ( 47,  65, 104)   31.1%
#  2        #3c2a3f  ( 60,  42,  63)   24.8%
#  3        #e78353  (231, 131,  83)   15.8%
#  4        #714861  (113,  72,  97)   14.3%
#  5        #b06155  (176,  97,  85)   14.0%
# MSE: 362.1

python3 -m palettex extract samples/sunset.png -k 5 --seed 7 --algo mediancut   # ... MSE: 675.1
python3 -m palettex extract samples/sunset.png -k 5 --format json               # json | css | gpl

python3 -m palettex elbow samples/sunset.png --max-k 6
#  k         SSE      MSE
#  1  99,487,015   6217.9  ██████████████████████████████
#  2  22,962,747   1435.2  ██████▉
#  3  13,852,244    865.8  ████▏
#  4   8,549,250    534.3  ██▌
#  5   5,796,797    362.3  █▋
#  6   4,572,232    285.8  █▍

python3 -m palettex quantize samples/sunset.png -k 5 --seed 7 -o out/sunset_k5.png
# 양자화 이미지 저장: out/sunset_k5.png (160x100, 5색, MSE 362.1)

python3 -m palettex report samples/sunset.png -k 5 --seed 7 -o out/report.html
# 리포트 저장: out/report.html

python3 -m palettex extract samples/sunset.png -k 3 --format css
# :root {
#   --color-1: #373757; /* 59.3% */
#   --color-2: #dc7b53; /* 21.7% */
#   --color-3: #8a525c; /* 19.0% */
# }

python3 -m palettex extract samples/sunset.png -k 0     # 오류: k 는 1 이상 64 이하여야 합니다 (입력: 0)  → 종료 코드 2
```

공통 옵션: `-k`(1~64, 기본 5), `--seed`(기본 0), `--max-pixels`(기본 20000), `--max-iter`(기본 100), `--alpha-threshold`(기본 1).
`elbow` 는 시드를 따로 주지 않으면 0 을 써서, 위 예시의 k=5 값(362.3)이 시드 7 의 `extract` 결과(362.1)와 조금 다릅니다.

### 테스트 / 검증
```bash
python3 -m unittest discover -s tests -v          # 20개
python3 tools/check_html.py storyboard.html        # HTML 태그 짝·외부 의존성 검사

# 리포트 화면 확인 (Node + Playwright 필요)
python3 -m palettex report samples/sunset.png -k 5 --seed 7 -o out/report.html
python3 -c "from palettex.imageio import read_image; import json; im=read_image('samples/sunset.png'); json.dump([list(p) for p in im.pixels[::397]], open('out/probe.json','w'))"
node tools/check_report.js out/report.html out/probe.json
```
- PNG: 필터 0~4 를 줄마다 섞어 직접 인코딩한 이미지 복원, 컬러 타입 0/4/6, 왕복, 손상·미지원 형식 오류
- K-means: 재현성, 잡음 섞인 3군집 복원(채널당 오차 6 이내), Lloyd 고정점(중심 = 소속 평균, 각 점은 최근접 중심), **무차별 최적 2분할과 SSE 일치**(무작위 25건)
- 화면: 헤드리스 Chromium 이 디코딩한 리포트 속 원본 PNG 픽셀이 palettex 디코더 값과 일치 → 인코더/디코더 교차 검증

## 사용 기술
Python 3 표준 라이브러리(zlib · struct · random · collections · argparse · json · base64 · html), unittest, 검증용 Node.js + Playwright(Chromium)

## 폴더 구조
```
palettex/imageio.py   PNG/PPM 읽기, PNG 쓰기
palettex/cluster.py   K-means, median cut, 양자화, 엘보
palettex/report.py    HTML 리포트
palettex/sample.py    가상 예제 이미지 생성
palettex/cli.py       명령줄 (extract / quantize / elbow / report / sample)
tests/                unittest 20개
tools/                HTML 검사, 리포트 화면 확인 스크립트
samples/, examples/   가상 예제 이미지, 예시 결과
```

## 알려진 문제 / 한계
- 거리는 RGB 유클리드 거리라 사람이 느끼는 색 차이와 다를 수 있음(Lab 변환은 비목표)
- 순수 Python 이라 고유 색이 수만 개인 큰 사진은 군집화가 수 초 걸릴 수 있음(`--max-pixels` 로 조절)
- K-means 는 지역 최적해라 시드에 따라 결과가 달라질 수 있음(같은 시드면 항상 동일)

## TODO
- [x] PRD / 인수 기준 / 스토리보드 작성
- [x] PNG 디코더·인코더, PPM 리더
- [x] K-means(k-means++) · median cut · 양자화 · 엘보
- [x] CLI 5개 명령, 한국어 오류
- [x] HTML 리포트 + 화면 확인
- [x] 선택: 알파 임계값, CSS/GPL 내보내기
- [ ] (추가 아이디어) Lab 색공간 거리 옵션, 여러 번 초기화(n_init) 중 최선 선택

## 작업 기록
- 2026-12-09: 문서(PRD·인수 기준·스토리보드) 작성 → PNG/PPM 입출력, K-means·median cut, CLI·리포트 구현, 테스트 20개·화면 확인 통과, 인수 기준 23/23 충족, 완료 처리
