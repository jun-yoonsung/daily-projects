# 테니스 승리 확률 계산기 (tennisprob)

- **상태: 완료**
- 분류: 스포츠 (확률 모델 · 동적 계획법 · 데이터 시각화 · Python CLI)
- 시작일: 2026-12-10
- 마지막 업데이트: 2026-12-10
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 24/24 + 선택 2/2 + 문서 2/2 = 28/28 충족) · [storyboard.html](storyboard.html)
- 예시 결과: [examples/report_seed3.html](examples/report_seed3.html) (승리 확률 흐름 리포트) · [examples/report_seed3.png](examples/report_seed3.png) (스크린샷)

## 프로젝트 설명
두 선수가 **자기 서브에서 포인트를 딸 확률**(pA, pB)만으로 게임 → 타이브레이크 → 세트 → 매치 승리 확률을
**시뮬레이션 없이 정확히** 계산하는 순수 Python CLI 입니다(포인트는 독립·동일 분포라고 가정).

- **정확 계산 엔진**: 계층별 메모이즈 재귀. 듀스, 타이브레이크 동점, 어드밴티지 세트 동점처럼 반복되는 상태는 기하급수 닫힌 형식으로 처리
  - 타이브레이크: 첫 포인트 후 2포인트마다 서브 교대, 7점/10점(슈퍼), 2점 차
  - 세트가 끝난 뒤 **다음 세트 첫 서버**까지 추적(TB 로 끝나면 TB 첫 리시버가 서브)
  - 형식: 1/3/5세트제, 마지막 세트 `tb`(7점 TB) / `super`(10점 TB) / `adv`(어드밴티지, 타이브레이크 없음)
- **스코어 상태 모델**: 입력 검증(AD-AD, 7-3 게임, 끝난 세트 등은 한국어 오류), 포인트 진행, 게임/세트/매치/브레이크 포인트 판별
- **실시간 확률(`live`)**: 임의 스코어에서 승리 확률 + **포인트 중요도**(이 포인트를 이길 때와 질 때의 확률 차)
- **몬테카를로(`simulate`)**: 같은 상태 모델로 N 경기 시뮬레이션 → 95% 신뢰구간과 정확값 비교, 평균 경기 길이, 세트 스코어 분포
- **선수 맞대결(`predict`)**: 가상 선수 CSV 의 서브/리턴 포인트 획득률을 Barnett–Clarke 결합식 `pA = f̄ + (fA − f̄) − (gB − ḡ)` 으로 합성
- **HTML 리포트(`report`)**: 시드 고정 1경기의 포인트별 승리 확률 흐름(인라인 SVG, 세트 경계, 중요 포인트 Top 5), 다크 모드 대응, 외부 요청 없음

> `samples/players.csv` 의 선수 이름·수치와 리포트 속 경기는 모두 **가상 데이터**입니다. 실제 선수/경기와 관계없습니다.

## 실행 방법
Python 3.8 이상(3.13 에서 테스트), 설치할 패키지 없음 (`requirements.txt` 는 비어 있음).

```bash
cd 2026-12-10_tennis-win-probability

python3 -m tennisprob prob --pa 0.65 --pb 0.62
# 형식: 3세트제, 마지막 세트 7점 타이브레이크, 첫 서버 A
# pA=0.650  pB=0.620
#
# 항목                                 A        B
# 서브 게임 보유율                0.8296   0.7759
# 7점 타이브레이크(A 먼저 서브)   0.5495   0.4505
# 세트(A 먼저 서브)               0.5990   0.4010
# 매치 승리 확률                  0.6466   0.3534

python3 -m tennisprob live --pa 0.65 --pb 0.62 --sets 1-0 --games 4-5 --points 30-40 --server A
# 스코어(A-B): 1-0 | 4-5 | 30-40 (A 서브, 세트 포인트 B)
# 이번 포인트를 A 가 딸 확률 0.650
# A 매치 승리 확률    0.7123
#  ├ A 가 이 포인트를 따면 0.7733
#  └ B 가 이 포인트를 따면 0.5990
# 포인트 중요도       0.1743

python3 -m tennisprob live --pa 0.65 --pb 0.62 --sets 1-1 --games 6-6 --points 5-6 --server B
# 스코어(A-B): 1-1 | 6-6 | TB 5-6 (B 서브, 매치 포인트 B)   → A 0.2023, 중요도 0.5323

python3 -m tennisprob simulate --pa 0.65 --pb 0.62 -n 20000 --seed 1
# 시뮬레이션 20,000경기 (시드 1)
# A 승률(시뮬레이션) 0.6464  95% CI [0.6398, 0.6530]
# A 승률(정확 계산)  0.6466  → CI 안 ✔
# 평균: 세트 2.48 · 게임 25.3 · 포인트 162.0
# 세트 스코어(A-B) 2-0 35.8%  2-1 28.8%  1-2 19.5%  0-2 15.9%

python3 -m tennisprob players                       # 가상 선수 9명 목록
python3 -m tennisprob predict 강서브 철벽리턴
# 추정 pA(강서브 서브)  0.6744
# 추정 pB(철벽리턴 서브)  0.6544
# 강서브 매치 승리 확률  0.5961   (철벽리턴 0.4039)

python3 -m tennisprob report --pa 0.65 --pb 0.62 --seed 3 -o out/report.html
# 경기 결과: B 승, 4-6 7-6(2) 5-7 (212포인트)
# 가장 중요한 포인트:
#   #212  1-1 | 5-6 | 30-40      중요도 0.426
#   ...
# 리포트 저장: out/report.html

python3 -m tennisprob table --pb 0.62 --from 0.55 --to 0.75 --step 0.05   # pA 민감도 표
python3 -m tennisprob prob --pa 0.65 --pb 0.62 --json                     # JSON 출력 (live 도 --json 지원)
python3 -m tennisprob prob --pa 1.2 --pb 0.6
# 오류: pA 는 0 보다 크고 1 보다 작아야 합니다 (입력: 1.2)   → 종료 코드 2
```

공통 옵션: `--best-of 1|3|5`(기본 3), `--final-set tb|super|adv`(기본 tb), `--first A|B`(첫 서버, 기본 A).
`live` 의 포인트는 일반 게임이면 `0/15/30/40/AD`(예: `40-AD`), 6-6 타이브레이크면 정수(예: `5-6`)로 씁니다. 스코어는 항상 **A-B 순서**입니다.

### 테스트 / 검증
```bash
python3 -m unittest discover -s tests -v          # 24개 (약 6초)
python3 tools/check_html.py storyboard.html        # HTML 태그 짝·외부 의존성 검사

# 리포트 화면 확인 (Node + Playwright 필요) — 라이트/다크 스크린샷 out/report-*.png
python3 -m tennisprob report --pa 0.65 --pb 0.62 --seed 3 -o out/report.html
node tools/check_report.js out/report.html out/report.png
```
- 알려진 값: p=0.6 게임 0.735729, p=0.5 의 40-0 → 0.9375
- 타이브레이크: 닫힌 형식 없이 200포인트 전방 DP 로 **따로 구현한 값**과 1e-9 이내 일치
- **마팅게일 일관성**: 6가지 형식의 무작위 경기 36개, 3,000개 이상 상태에서 `P(s) = x·P(s+A) + (1−x)·P(s+B)` 성립 → 상태 모델(서브 순서·세트 간 서버 승계)과 확률 엔진이 서로 맞음
- 대칭성(pA=pB → 0.5), A/B 교환 합 = 1, 첫 서버와 무관(iid 모델의 알려진 성질), 5세트가 강자에게 유리
- 몬테카를로 20,000경기 × 형식 3종이 정확값 ± 4 표준오차 안

## 사용 기술
Python 3 표준 라이브러리(functools.lru_cache · dataclasses · random · argparse · csv · json · html · unicodedata), unittest, 검증용 Node.js + Playwright(Chromium)

## 폴더 구조
```
tennisprob/engine.py   정확 확률 엔진 (게임·타이브레이크·세트 분포·매치)
tennisprob/state.py    스코어 상태 모델, 입력 검증, 실시간 확률·중요도
tennisprob/sim.py      몬테카를로 시뮬레이션
tennisprob/players.py  선수 CSV, Barnett–Clarke 결합식
tennisprob/report.py   승리 확률 흐름 HTML 리포트
tennisprob/cli.py      명령줄 (prob / live / simulate / players / predict / report / table)
tests/                 unittest 24개
tools/                 HTML 검사, 리포트 화면 확인 스크립트
samples/, examples/    가상 선수 CSV, 예시 리포트
```

## 알려진 문제 / 한계
- 포인트가 독립·동일 분포라는 가정은 현실과 다름(중요한 포인트의 집중력, 모멘텀, 체력 등은 반영하지 않음)
- 결합식은 단순 선형 보정이라 극단적인 조합에서는 [0.01, 0.99] 로 잘림
- 노애드 스코어링·복식·프로 세트 등 변형 규칙은 지원하지 않음(PRD 비목표)
- 터미널 글꼴에 따라 한글이 섞인 표의 열 정렬이 조금 어긋날 수 있음(동아시아 문자 폭 2 기준으로 맞춤)

## TODO
- [x] PRD / 인수 기준 / 스토리보드 작성
- [x] 정확 확률 엔진(게임·TB·세트·매치, 마지막 세트 규칙 3종)
- [x] 스코어 상태 모델·검증·실시간 확률·포인트 중요도
- [x] 몬테카를로 검증, 선수 맞대결 예측, HTML 리포트 + 화면 확인
- [x] 선택: 민감도 표(`table`), JSON 출력
- [ ] (추가 아이디어) 정확한 세트 스코어 분포(시뮬레이션 없이), 포인트별 실제 경기 기록 CSV 를 읽어 흐름 차트 그리기

## 작업 기록
- 2026-12-10: 문서(PRD·인수 기준·스토리보드) 작성 → 엔진·상태 모델·CLI 7개 명령·리포트 구현, 테스트 24개·화면 확인 통과, 인수 기준 28/28 충족, 완료 처리
