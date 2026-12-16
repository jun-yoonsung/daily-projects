# 인수 기준 — 지하철 최단 경로 탐색기 (metroute)

상태 표시: [ ] 미충족 / [x] 충족. **현황(2026-12-16): 필수 16/16 + 선택 2/2 + 문서 2/2 = 20/20 충족** (node:test 20개 통과 + 헤드리스 Chromium 으로 storyboard 화면·오류 없음 확인)
확인 명령은 프로젝트 폴더(`2026-12-16_metro-route-planner`)에서 실행합니다. 테스트 전체: `npm test` (= `node --test tests/*.test.js`)

## F1. 데이터 로드 · 검증 (필수)
- [x] A1. Given 기본 데이터 `data/garam.json` / When 로드 / Then 오류 없이 노선 5개 이상·역 30개 이상이 로드된다. (테스트 `data: 기본 데이터 로드`)
- [x] A2. Given 구간 수 불일치·0 이하 시간·한 노선 내 중복 역·역 2개 미만 노선·중복 노선 id 가 섞인 데이터 / When 검증 / Then 각 문제가 한국어 오류 메시지로 모두 보고되고(첫 오류에서 멈추지 않음) 로드가 거부된다. (테스트 `data: 검증 오류 목록`)

## F2. 확장 그래프 (필수)
- [x] A3. Given 노선 2개가 한 역에서 만나는 데이터 / When 그래프 구성 / Then 정점 수 = Σ(노선별 역 수), 환승 간선은 그 역에서 양방향 2개이고 비용은 역별 환승 시간(없으면 기본값)이다. (테스트 `graph: 정점·간선 수`)
- [x] A4. Given 순환선 / When 그래프 구성 / Then 끝역↔첫역 간선이 있어 반대 방향이 더 짧으면 그쪽으로 간다. (테스트 `graph: 순환선`)

## F3. 경로 탐색 (필수)
- [x] A5. Given 손으로 계산한 작은 노선망 / When `time`·`transfers`·`stops` 기준 / Then 기준마다 기대한 서로 다른 경로와 비용이 나온다. (테스트 `route: 기준별 손계산`)
- [x] A6. Given 시드 고정 무작위 노선망 200개 × 무작위 역 쌍 / When 다익스트라 / Then 세 기준 모두 확장 그래프 Floyd–Warshall(사전식 튜플)의 최적 비용과 같고, 반환 경로의 실제 비용 합이 보고된 비용과 같다. (테스트 `random: Floyd 대조`)
- [x] A7. Given 출발역 = 도착역 / When 탐색 / Then 0분·환승 0·구간 없음 결과("이미 도착")가 나온다. (테스트 `route: 같은 역`)

## F4. 경로 안내 (필수)
- [x] A8. Given `route 강변 시청` / When 실행 / Then 노선 구간별 "탑승역 → 하차역 (n정거장, m분, ○○ 방면)" 과 환승 줄, 총 시간·환승·정거장 요약이 출력되고, 구간 분 + 환승 분 합 = 총 시간이다. (테스트 `cli: route 텍스트`)

## F5. 출발 시각 (필수)
- [x] A9. Given `--depart 23:50` 으로 20분 이상 걸리는 경로 / When 실행 / Then 구간별 시각이 출력되고 자정을 넘긴 도착은 `(+1)` 이 붙는다. 잘못된 시각 `25:00` 은 종료 코드 2. (테스트 `cli: depart`)

## F6. 역 이름 (필수)
- [x] A10. Given `시청역`, ` 시청 ` / When 역 찾기 / Then `시청` 으로 인식된다. (테스트 `names: 정규화`)
- [x] A11. Given 모르는 역 `시정` / When `route` / Then "찾을 수 없습니다" 와 편집 거리 기반 제안 `시청` 이 출력되고 종료 코드 2. (테스트 `cli: 모르는 역`)

## F7. 우회 · 경로 없음 (필수)
- [x] A12. Given `--avoid 중앙광장` / When 원래 최단 경로가 중앙광장을 지나는 쌍 / Then 결과 경로에 중앙광장이 없고(환승·통과 모두) 비용은 원래 이상이다. (테스트 `route: 우회`)
- [x] A13. Given 출발역을 avoid 에 넣음 → 종료 코드 2 / 연결이 끊긴 두 역 → "경로 없음" 종료 코드 1. (테스트 `cli: 우회 오류·경로 없음`)

## F8. JSON (필수)
- [x] A14. Given `route ... --json` / When 실행 / Then `JSON.parse` 가능하고 `totalMinutes`, `transfers`, `stops`, `legs`, `transferSteps`, `mode` 필드가 있으며 legs 의 분 합 + 환승 분 합 = totalMinutes. (테스트 `cli: json`)

## F9. 조회 명령 (필수)
- [x] A15. Given `lines` / `stations --line 2` / `info 중앙광장` / When 실행 / Then 노선 목록(역 수·순환 여부·총 소요), 해당 노선 역 순서, 환승역의 노선·인접역·환승 시간이 출력된다. (테스트 `cli: 조회 명령`)

## F12. 데이터 파일 지정 (필수)
- [x] A16. Given `--data tests/fixtures/tiny.json route ...` / When 실행 / Then 해당 데이터로 계산되고, 없는 파일·깨진 JSON 은 한국어 오류와 종료 코드 1. (테스트 `cli: --data`)

## F10. reach (선택)
- [x] A17. Given `reach 시청 --within 10` / When 실행 / Then 출발역 포함 10분 이내 역들이 시간순으로 출력되고, 각 역 시간은 `route` 최단 시간과 같다. (테스트 `cli: reach`)

## F11. validate (선택)
- [x] A18. Given 연결이 끊긴 데이터 / When `validate` / Then 서로 닿지 않는 역 묶음이 보고되고 종료 코드 1, 정상 데이터는 "문제 없음" 종료 코드 0. (테스트 `cli: validate`)

## 문서
- [x] D1. storyboard.html 이 외부 의존성(script src, link href, http URL) 없이 열리고 태그 짝이 맞는다. (테스트 `docs: storyboard`)
- [x] D2. README 에 상태·분류·실행 방법·가상 데이터 명시·TODO·작업 기록이 있다. (화면 확인)
