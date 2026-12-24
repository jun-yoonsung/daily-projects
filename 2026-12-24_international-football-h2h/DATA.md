# DATA — A매치 맞대결 분석기

## 1. 원본
| 항목 | 내용 |
|------|------|
| 이름 | International football results from 1872 to 2026 (Mart Jürisoo) |
| 주소 | https://github.com/martj42/international_results |
| 사용 파일 | `results.csv`, `shootouts.csv`, `goalscorers.csv` (`former_names.csv`·`LICENSE` 는 참고용) |
| 라이선스 | **CC0 1.0 Universal** — 저장소 `LICENSE` 원문 확인. 저작권 포기(퍼블릭 도메인), 재배포·가공 자유, 출처 표기 의무 없음(그래도 화면과 문서에 출처를 밝힘) |
| 받은 날짜 | 2026-12-24 |
| 버전 | 커밋 `ca84241bb3eed854a1956a2fab442fe4daad40dd` (`git ls-remote` HEAD), `results.csv` sha256 앞 16자리 `c1773d3e75629cea` |
| 받는 방법 | `https://raw.githubusercontent.com/martj42/international_results/<커밋>/<파일>` (tools/build_data.py 가 커밋 고정으로 받음) |

보조 데이터: 한국어 나라 이름 — npm `i18n-iso-countries@7.14.0`(MIT) `langs/ko.json`. 영어 이름으로 짝을 맞추고, 축구 전용 이름(잉글랜드·스코틀랜드·동독 등)과 옛 표기(폴랜드→폴란드, 포르투칼→포르투갈 등)는 `tools/build_data.py` 의 수동 표로 고침. 한국어 이름이 없는 83팀(대부분 CONIFA 지역 팀)은 영어 이름 그대로 표시.

## 2. 내용과 규모 (정제 후)
- **경기 50,093건**, 1872-11-30 ~ 2026-11-17, 팀 337, 대회 227, 개최국 표기 ~300.
- 남자 성인 A매치만(원본 설명). 올림픽·B팀·U-23·리그 선발팀 제외. 2026 FIFA 월드컵(결승 2026-07-19) 포함.
- 승부차기 733건 연결(원본 734건 중 1건은 results.csv 에 같은 날짜·대진이 없어 제외: 2011-06-29 Saare County–Åland Islands). 이 중 37건은 두 경기 합산 동점 뒤 승부차기라 그 경기 점수는 비기지 않음.
- 득점 기록 47,914건(자책골 포함). **전체 골의 약 33% 만 기록**되어 있고 주로 월드컵·대륙 선수권·예선 경기이며 친선 경기는 거의 없음 → 최다 득점자는 "득점 기록이 있는 경기 기준" 으로만 표시하고 팀별 기록 범위(기록 수/전체 득점, 예: 대한민국 502/1,788)를 함께 표시.

### 원본 열
| 파일 | 열 | 설명 |
|------|----|------|
| results.csv | date, home_team, away_team | 경기일, 홈·원정 팀(현재 이름으로 통일: 1882년 Ireland → Northern Ireland) |
| | home_score, away_score | 연장 포함 최종 점수(승부차기 제외) |
| | tournament, city, country, neutral | 대회 이름, 도시, 개최국(당시 이름), 중립 경기 여부 |
| shootouts.csv | date, home_team, away_team, winner, first_shooter | 승부차기 승자 |
| goalscorers.csv | date, home_team, away_team, team, scorer, minute, own_goal, penalty | 득점 팀·선수·분·자책·PK |

## 3. 웹 데이터 (data/, 합계 약 1.5MB, gzip 약 0.4MB)
| 파일 | 내용 |
|------|------|
| `meta.json` | 출처·커밋·라이선스, 경기 수·기간, 대회 목록 `[이름, K 등급]`, 개최국 `[영어, 한국어]`, 도시 목록, 열 설명 |
| `teams.json` | 팀 `{en, ko, n(경기 수), first, last}` — 배열 순서가 팀 번호 |
| `matches.json` | `{base, stride: 9, rows}` 평탄 정수 배열. 한 경기 = [이전 경기와의 날짜 차(일), 홈, 원정, 홈 득점, 원정 득점, 대회, 개최국, 도시, 중립 + 2×승부차기 승자(1 홈/2 원정)] |
| `scorers.json` | 팀 번호 → `{top: [[선수, 골, PK 골, 첫 해, 마지막 해] ×≤10], cov: [득점 기록 수, 전체 득점]}` (자책골은 순위에서 제외) |
| `model.json` | 확률 모델 매개변수와 시간 순 검증 결과 (`tools/fit_model.mjs` 생성) |

## 4. 정제 과정 (`tools/build_data.py`)
1. 커밋 고정 원본과 i18n 패키지를 `tools/_raw/`(커밋 안 함)에 받는다.
2. 점수 없는 행(예정 경기)·같은 팀끼리 경기는 제외하도록 했으나 이번 버전에는 해당 행 0건.
3. 날짜 → 원본 순서로 안정 정렬, 팀·대회·개최국·도시를 번호로 바꾸고 날짜는 차이로 저장.
4. 승부차기를 (날짜, 홈, 원정)으로 경기와 연결.
5. 점수 범위(0–40)·중립 값(TRUE/FALSE) 이상이면 즉시 중단.
6. 대회 이름으로 K 등급: 월드컵 본선 60 / 대륙 선수권 본선(유로·코파·아프리카·아시안컵·골드컵 등) 50 / 이름에 "qualification" 또는 "Nations League" 40 / 친선 20 / 그 밖의 대회 30.

## 5. 결측·이상값
- 점수 결측 0건, 점수 최댓값 확인(0–40 범위 안).
- 같은 날 같은 대진이 두 번 있는 경우 1건(1974-02-17 Tahiti–New Caledonia) — 원본 그대로 둠.
- 승부차기 짝 없는 1건 제외(위).
- 득점자 이름 없음(NA) 44건은 득점자 표에서 제외.

## 6. 자동 검증 (`tools/validate_data.py`)
행 수·팀 수·기간·정렬, 필수 값·범위, **모든 경기가 원본과 1:1 일치(다중집합 대조)**, 전체 득점 합계(147,189), 팀별 경기 수, 승부차기 수·승자, 표본 맞대결 4쌍(한국–일본 73경기 38승 21무 14패 등) 원본 재계산, **파이썬 독립 Elo 구현과 core.js Elo 전체 팀 일치**, 대한민국 득점자 원본 대조, 모델 시간 순 분할·기준 모델 대비 성능, 웹 데이터 10MB 이하.

## 7. 알려진 한계
- Elo 는 World Football Elo 방식을 따른 **자체 계산**(초기 1500, 홈 +100)이라 eloratings.net·FIFA 랭킹과 수치가 다르다. 경기 수가 적은 팀·초기 경기의 레이팅은 불안정하다.
- 팀 이름 승계는 원본 기준(소련 → 러시아로 기록 등). 독일은 서독 기록을 포함, 동독은 별도 팀.
- CONIFA 등 비FIFA 지역 팀 경기도 포함.
- 득점 기록은 일부 경기만 있음(위 2절).
- 데이터는 2026-11-17 경기까지. 이후 경기는 원본 갱신 후 스크립트를 다시 실행해야 반영된다.
