# 야구 득점 기대값(RE24) · 마르코프 체인 분석기 (runexp)

- **상태: 완료**
- 분류: 스포츠 (야구 · 세이버메트릭스 · 확률 모델 · Python CLI)
- 시작일: 2026-12-17
- 마지막 업데이트: 2026-12-17
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 18/18 + 선택 3/3 + 문서 2/2 = 23/23 충족) · [storyboard.html](storyboard.html)
- 예시 결과: [examples/report_seed7.html](examples/report_seed7.html) (HTML 리포트) · [examples/report_seed7.png](examples/report_seed7.png) (스크린샷)

## 프로젝트 설명
아웃 카운트(0~2) × 주자 배치(8가지) = **24개 상태**별 득점 기대값(RE24)을 직접 계산하고, 이론값과 대조하는 **외부 의존성 없는 Python CLI** 입니다.

- **상태·이벤트 모델**: 단타·2루타·3루타·홈런·볼넷·삼진·땅볼 아웃(병살 포함)·뜬공 아웃(희생 플라이 포함) 8종의 결정적 진루 규칙 ([PRD §6](PRD.md))
- **가상 리그 데이터 생성(`generate`)**: 6개 팀 × 9명 가상 타자(개인별 이벤트 확률), 시드로 바이트까지 재현되는 타석 단위 CSV
- **데이터 검증(`validate`)**: 열·값 형식, 반이닝 시작 상태, 타석 간 상태 연속성, 3아웃 종료, `--strict` 시 진루 규칙 일치 — 줄 번호가 붙은 한국어 오류를 모두 보고
- **RE24 행렬(`matrix`)**: 상태별 "반이닝 종료까지 평균 득점"과 표본 수
- **타자 RE24(`players`)**: 타석마다 RE(후) − RE(전) + 득점을 합산한 기여도 순위, 리그 합계 항등식(총 득점 − 반이닝 수 × RE(`___`,0)) 확인
- **마르코프 체인(`markov`)**: 24개 전이 상태 + 3아웃 흡수 상태. 기대 득점은 (I − Q)E = r 을 부분 피벗 가우스 소거로 정확히 풀고, 무득점 확률도 선형 방정식으로, 이닝 득점 분포는 (상태, 누적 득점) 전방 DP 로 계산
- **몬테카를로(`simulate`)**: 같은 규칙으로 이닝을 반복해 95% 신뢰구간과 정확값 비교
- (선택) **타순 기대 득점(`lineup`)**: (주자, 아웃, 타순 위치) 216상태 체인에서 이닝 기대 득점과 "다음 이닝 선두 타자" 흡수 확률을 함께 풀고 9이닝 동안 전파 → 타순 변경 효과 비교 + 경기 시뮬레이션 대조
- (선택) **HTML 리포트(`report`)**: RE24 히트맵, 마르코프 vs 데이터 비교 표, 득점 분포, 타자 RE24 막대 그래프(인라인 SVG), 다크 모드, 외부 요청 없음

> `data/league.csv` 와 리포트의 팀·선수 이름·기록은 모두 **가상 데이터**입니다. 실제 리그·선수와 관계없습니다.
> 진루 규칙은 단순화 모델이므로(도루·실책·주루사 없음, 단타 때 2루 주자는 항상 득점 등) 실제 리그의 RE24 와 수치가 다를 수 있습니다.

## 실행 방법
Python 3.8 이상(3.13 에서 테스트), 설치할 패키지 없음 (`requirements.txt` 는 비어 있음).

```bash
cd 2026-12-17_baseball-run-expectancy
python3 -m runexp generate --games 300 --seed 7 -o data/league.csv   # 가상 데이터 생성
python3 -m runexp validate data/league.csv --strict                  # 검증
python3 -m runexp matrix data/league.csv                             # RE24 행렬 (--json)
python3 -m runexp players data/league.csv --top 10 --min-pa 100      # 타자 RE24 (--team, --json)
python3 -m runexp markov --from data/league.csv                      # 정확값 vs 데이터 (--probs, --state, --json)
python3 -m runexp simulate --from data/league.csv --state "1__,0" -n 50000 --seed 1
python3 -m runexp lineup --from data/league.csv --team 가람 --sim 20000 --seed 2
python3 -m runexp lineup --from data/league.csv --team 가람 --order 3,4,1,2,5,6,7,8,9
python3 -m runexp report data/league.csv -o out/report.html
python3 -m unittest discover -s tests -v                             # 테스트 22개
```

확률을 직접 지정할 수도 있습니다: `--probs "1B=.15,2B=.045,3B=.005,HR=.025,BB=.09,K=.2,GO=.245,FO=.24"` (합 1, 아웃 확률 ≥ 0.05).
종료 코드: 0 정상 · 1 데이터 검증 실패 · 2 사용자 입력 오류.

### 실행 예시 (실제 출력)
```
$ python3 -m runexp matrix data/league.csv
RE24 행렬 (반이닝 종료까지 평균 득점, 괄호는 표본 수)
주자          0아웃          1아웃          2아웃
___   0.396 ( 5603)  0.217 ( 3976)  0.087 ( 3290)
1__   0.662 ( 1469)  0.422 ( 1696)  0.187 ( 1683)
_2_   0.941 (  254)  0.575 (  360)  0.306 (  382)
__3   1.333 (   33)  1.095 (  148)  0.239 (  301)
12_   1.096 (  468)  0.679 (  797)  0.410 (  957)
1_3   4.000 (    1)  1.467 (   15)  0.240 (   25)
_23   2.032 (   93)  1.392 (  120)  0.576 (  139)
123   2.212 (   52)  1.500 (  110)  0.840 (  131)

$ python3 -m runexp players data/league.csv --top 5 --min-pa 100
타자 RE24 순위 (RE24 = Σ[RE(후) − RE(전) + 득점])
순위  타자    팀    타석    RE24  RE24/PA
   1  조정우  바다   504  +49.62  +0.0984
   2  한하준  가람   463  +24.77  +0.0535
   3  정지호  바다   493  +24.24  +0.0492
   4  한지환  다온   438  +22.81  +0.0521
   5  조승현  가람   446  +18.86  +0.0423
리그 전체 합계: +1.287 = 총 득점 2,137 − 반이닝 5,400 × RE(___,0) 0.3955 (✓)

$ python3 -m runexp simulate --from data/league.csv --state "1__,0" -n 50000 --seed 1
시작 상태: 무사 1__ · 이닝 50,000개 (시드 1) · 확률: data/league.csv 리그 빈도 (타석 22,103개)
평균 득점   시뮬레이션 0.6538  95% CI [0.6433, 0.6642]
            정확값     0.6513  → CI 안 ✓
P(득점≥1)   시뮬레이션 0.3099  정확값 0.3087  (|z| = 0.55)
득점 분포   0점 69.0% · 1점 11.6% · 2점 10.7% · 3점 5.0% · 4점+ 3.7%

$ python3 -m runexp lineup --from data/league.csv --team 가람 --sim 20000 --seed 2   (일부)
가람 타순 9이닝 기대 득점 (정확): 4.2136
시뮬레이션 20,000경기 평균: 4.1819 ± 0.0410 (|z| = 1.51) ✓
```

관찰: 리그 빈도로 만든 마르코프 값과 데이터 RE24 는 표본이 많은 상태에서 대체로 ±0.01 수준으로 맞고(`___,0` 0.401 vs 0.396),
표본이 적은 상태(`1_3,0` n=1)나 타자 이질성이 큰 상태(`12_,0`·`12_,1` 약 −0.1)에서 차이가 큽니다. 반면 같은 확률로 돌린 시뮬레이션은 정확값과 신뢰구간 안에서 일치합니다.

## 구조
```
runexp/model.py     상태 표기·8종 이벤트 진루 규칙
runexp/data.py      가상 로스터·경기 생성, CSV 파싱·검증
runexp/analysis.py  RE24 행렬, 타자 RE24, 이벤트 빈도, 팀 타순
runexp/linalg.py    부분 피벗 가우스-조르당 소거(여러 우변)
runexp/markov.py    확률 검증, 정확 기대 득점·무득점 확률·득점 분포
runexp/sim.py       이닝·경기 몬테카를로
runexp/lineup.py    216상태 타순 체인 (선택)
runexp/report.py    단일 HTML 리포트 (선택)
runexp/cli.py       명령줄 인터페이스
tests/test_runexp.py  인수 기준 테스트 22개
tools/check_html.py   HTML 태그 균형·외부 참조 검사
tools/check_report.js 헤드리스 Chromium 리포트 렌더링 확인
```

## 사용 기술
Python 3 표준 라이브러리(argparse, csv, json, random, unittest), 흡수 마르코프 체인, 가우스 소거, 동적 계획법, 몬테카를로. 리포트 확인에만 Node.js + Playwright(사전 설치된 Chromium) 사용.

## TODO
- [x] PRD / 인수 기준 / 스토리보드 작성
- [x] 상태·이벤트 모델, 데이터 생성·검증
- [x] RE24 행렬, 타자 RE24
- [x] 마르코프 체인 정확 계산, 몬테카를로 검증
- [x] (선택) 타순 기대 득점, HTML 리포트
- [ ] (후속 아이디어) 도루·실책·주자별 확률적 진루, 희생 번트 손익 계산, 타순 전체 탐색(9! 대신 휴리스틱)

## 알려진 문제
- 없음. (모델 한계는 위 설명과 PRD §9 참고)

## 작업 기록
- 2026-12-17: PRD·인수 기준·스토리보드 작성 → 모델·생성기·검증기·RE24·타자 RE24·마르코프·시뮬레이션·타순·리포트·CLI 구현, 테스트 22개 + Chromium 화면 확인 통과. 구현 중 "리그 RE24 합 = 0" 기준이 무사 홈런 때문에 일반적으로 성립하지 않음을 발견해 올바른 항등식으로 인수 기준(A9)을 수정. 상태 완료 (23/23).
