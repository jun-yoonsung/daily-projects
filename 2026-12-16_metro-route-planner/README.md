# 지하철 최단 경로 탐색기 (metroute)

- **상태: 완료**
- 분류: 일반 (그래프 알고리즘 · Node.js CLI)
- 시작일: 2026-12-16
- 마지막 업데이트: 2026-12-16
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 16/16 + 선택 2/2 + 문서 2/2 = 20/20 충족) · [storyboard.html](storyboard.html)

> ⚠️ 내장 노선 데이터 `data/garam.json` 은 **가상 도시 "가람시"의 가상 데이터**입니다. 역 이름·소요 시간·환승 시간은 모두 지어낸 값이며 실제 지하철과 무관합니다.

## 프로젝트 설명
외부 의존성 없이 Node.js 표준 라이브러리만으로 만든 **지하철 경로 탐색 CLI** 입니다.

- **(역, 노선) 확장 그래프** (`src/graph.js`): 정점 = `역|노선`. 같은 노선 인접 역끼리 양방향 이동 간선, 같은 역의 서로 다른 노선끼리 환승 간선(역별 환승 시간, 없으면 기본값). 순환선은 끝역↔첫역 연결. "역 = 정점" 그래프로는 표현할 수 없는 환승 비용을 정확히 반영합니다.
- **사전식 비용 다익스트라**: 간선마다 [시간, 환승, 정거장] 벡터를 더하고, 기준별 비교 순서만 바꿉니다.
  - `time`: 시간 → 환승 → 정거장 / `transfers`: 환승 → 시간 → 정거장 / `stops`: 정거장 → 시간 → 환승
  - 출발역·도착역이 환승역이어도 출발 노선을 자유롭게 고르도록 **다중 출발**(그 역의 모든 노선 정점 비용 0)·첫 도착 정점 확정 시 종료
  - 자체 이진 힙
- **경로 안내** (`src/route.js`): 노선 구간별 "탑승역 → 하차역 (n정거장, m분, ○○ 방면)", 환승 줄, 요약. `--depart` 로 구간별 시각·자정 넘김 `(+1)`. 비시간 기준이면 최단 시간 경로와 차이도 표시
- **역 이름 처리** (`src/network.js`): 공백·"역" 접미사 무시, 모르는 역은 편집 거리 기반 "혹시: ○○?" 제안
- **우회** `--avoid`, **도달권** `reach --within N`, **데이터 검증** `validate`(모든 문제를 모아 보고 + 연결 요소 검사), 다른 데이터 `--data`, `--json`
- 터미널이면 노선 색(■) 표시, 파이프/`--json`/`NO_COLOR`/`--no-color` 면 색 없음

## 실행 방법
Node.js 18 이상(22 에서 테스트), 설치할 패키지 없음.

```bash
cd 2026-12-16_metro-route-planner

node bin/metroute.js lines                                   # 노선 목록
node bin/metroute.js stations --line 2                       # 노선 역 순서(누적 분)
node bin/metroute.js info 중앙광장                            # 환승역 정보
node bin/metroute.js route 강변 시청 --depart 08:40           # 최단 시간 + 시각
node bin/metroute.js route 나루터 숲마을 --mode transfers      # 최소 환승
node bin/metroute.js route 강변 시청 --avoid 중앙광장 --json   # 우회, JSON
node bin/metroute.js reach 시청 --within 10                   # 10분 도달권
node bin/metroute.js validate tests/fixtures/bad.json         # 데이터 검사
node bin/metroute.js --data tests/fixtures/tiny.json route P T

npm test                                                     # 테스트 20개 (약 1초)
```

종료 코드: 0 성공 · 1 경로 없음/데이터 문제 · 2 사용법·역 이름·시각 오류.

### 노선 데이터 형식
```json
{ "city": "가람시", "defaultTransfer": 4, "transfers": { "중앙광장": 3 },
  "lines": [ { "id": "2", "name": "2호선", "color": "#2e8b57", "loop": true,
               "stations": ["중앙광장", "시청", "대학로"], "times": [2, 3, 4] } ] }
```
`times[i]` 는 `stations[i]` ↔ `stations[i+1]` 소요 분(순환선은 역 수만큼, 마지막이 끝역→첫역).

## 사용 기술
- Node.js 표준 라이브러리(`fs`, `path`, `child_process`), `node:test`
- 검증: 시드 고정 무작위 노선망 200개 × 3기준에서 확장 그래프 **Floyd–Warshall(사전식 튜플)** 과 최적 비용 대조(1,500건 이상 + 끊긴 쌍), 반환 경로의 간선 비용 재계산, 무작위 우회 300건, 변이 시험(환승 간선을 일부 무시하도록 망가뜨리면 대조 테스트 실패 확인), 헤드리스 Chromium 스토리보드 확인

## 알려진 문제 / 한계
- 시간표·배차 간격·급행·방향별 다른 소요 시간은 반영하지 않음(PRD 비목표)
- 같은 비용의 경로가 여러 개면 그중 하나만 보여줌(어느 것인지는 데이터 순서에 따름)

## TODO
- [x] PRD / 인수 기준 / 스토리보드
- [x] 데이터 로드·검증, 확장 그래프, 3기준 다익스트라
- [x] 경로 안내·출발 시각·우회·JSON·조회 명령
- [x] reach · validate (선택)
- [x] 테스트 20개(Floyd 무작위 대조 포함)
- [ ] (확장 아이디어) k-최단 경로(Yen 알고리즘)로 대안 경로 여러 개 보여주기
- [ ] (확장 아이디어) 배차 간격을 반영한 대기 시간 모델

## 작업 기록
- 2026-12-16: PRD·인수 기준·스토리보드 작성 → 가람시 가상 노선(6개 노선·30개 역, 순환선 포함) → 로더/검증·확장 그래프·사전식 다익스트라·경로 안내·CLI 6개 명령 구현, 테스트 20개 통과, 스토리보드를 실제 출력으로 갱신, 완료 처리 (20/20)
