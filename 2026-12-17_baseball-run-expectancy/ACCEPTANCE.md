# 인수 기준 — 야구 득점 기대값(RE24) · 마르코프 체인 분석기 (runexp)

상태 표시: [ ] 미충족 / [x] 충족. **현황(2026-12-17): 필수 18/18 + 선택 3/3 + 문서 2/2 = 23/23 충족** (unittest 22개 통과 + 헤드리스 Chromium 화면 확인 1건 + README 출력 대조)
확인 명령은 프로젝트 폴더(`2026-12-17_baseball-run-expectancy`)에서 실행합니다.
테스트 전체 실행: `python3 -m unittest discover -s tests -v`

## F1. 상태·이벤트 모델 (필수)
- [x] A1. Given 24개 상태 × 8개 이벤트 / When 전이 계산 / Then 모든 결과가 유효 상태(아웃 0~3, 3아웃이면 주자 없음)이고, 주자 보존 불변식 (전 주자 + 1) = (후 주자 + 잔루) + 득점 + 이번 아웃 수 가 성립한다. (테스트 `test_runner_conservation`)
- [x] A2. Given 대표 상황 / When 이벤트 적용 / Then 규칙표대로다: `1_3`/0아웃 단타 → `12_`/0, 1점 · `1__`/0 땅볼 → `___`/2 (병살) · `1__`/1 땅볼 → 3아웃 0점 · `__3`/1 뜬공 → `___`/2, 1점 · `__3`/2 뜬공 → 3아웃 0점 · `1_3`/0 볼넷 → `123`/0, 0점 · `123`/0 볼넷 → `123`/0, 1점 · `123`/1 홈런 → `___`/1, 4점. (테스트 `test_event_rules`)

## F2. 데이터 생성 (필수)
- [x] A3. Given 같은 시드 / When `generate` 두 번 / Then CSV 바이트가 같고, 다른 시드면 다르다. (테스트 `test_generate_deterministic`)
- [x] A4. Given 생성된 데이터 / When `validate --strict` / Then 오류 0개, 모든 반이닝이 무사 `___` 로 시작해 3아웃으로 끝나며 경기당 반이닝 18개다. (테스트 `test_generated_valid`)

## F3. 데이터 검증 (필수)
- [x] A5. Given 헤더 누락 열·알 수 없는 이벤트·`4__` 같은 잘못된 주자·상태 불연속·3아웃으로 끝나지 않은 반이닝·무사 주자 없음으로 시작하지 않은 반이닝 / When `validate` / Then 각 오류가 줄 번호와 함께 한국어로 보고되고 종료 코드 1 이다. (테스트 `test_validate_errors`)
- [x] A6. Given 진루 규칙과 다른 기록(형식은 정상) / When `validate` 는 통과, `validate --strict` / Then 규칙 불일치 오류를 보고한다. (테스트 `test_validate_strict`)

## F4. RE24 행렬 (필수)
- [x] A7. Given 손으로 만든 작은 CSV(반이닝 3개) / When RE24 계산 / Then 각 상태 값과 표본 수가 손 계산과 같다(1e-12). (테스트 `test_matrix_handcalc`)
- [x] A8. Given 생성 데이터 / When `matrix` / Then 8행 × 3열 표와 표본 수가 출력되고, `--json` 은 24개 상태 키(`___,0` …)와 `re`, `n` 을 갖는 유효한 JSON 이다. 표본이 없는 상태는 `-`/`null`. (테스트 `test_cli_matrix`)

## F5. 타자별 RE24 (필수)
- [x] A9. Given 반이닝이 모두 무사 주자 없음에서 시작하는 데이터 / When 전 타자 RE24 합 / Then **총 득점 − 반이닝 수 × RE(`___`,0)** 과 1e-6 이내로 같다(망원 합 항등식). `___`,0 이 이닝 시작에만 나오는 데이터(무사 홈런 없음)에서는 이 값이 0 이다. (테스트 `test_player_re24_identity`)
  - 2026-12-17 수정: 처음에는 "합 = 0" 으로 적었으나, 무사 솔로 홈런 뒤에도 `___`,0 이 다시 나타나 RE(`___`,0) 이 '이닝당 평균 득점'과 달라지므로 일반적으로 0 이 아님을 구현 중 확인하고 올바른 항등식으로 고쳤습니다.
- [x] A10. Given 생성 데이터 / When `players --top 5 --min-pa 30` / Then 5행이 RE24 내림차순이고 모두 PA ≥ 30, 각 행 RE24/PA = RE24 ÷ PA 다. `--json` 도 유효하다. (테스트 `test_cli_players`)

## F6. 마르코프 체인 (필수)
- [x] A11. Given 임의 이벤트 확률 / When 정확 기대 득점 E / Then 모든 상태에서 E(s) = Σ p_e·(득점 + E(s')) 가 1e-9 이내로 성립한다. (테스트 `test_markov_bellman`)
- [x] A12. Given 임의 확률 / When 이닝 득점 분포 / Then 합이 1(1e-9)이고 평균이 E(s) 와 1e-6 이내, P(득점≥1) = 1 − P(0) 이다. (테스트 `test_markov_distribution`)
- [x] A13. Given 홈런 확률 h, 삼진 1−h 만 있는 모델 / When 계산 / Then E(`___`,0) = 3h/(1−h), E(`123`,2) = h·(4 + h/(1−h)) 와 1e-9 이내로 같다. 삼진 확률 1 이면 모든 상태 0. (테스트 `test_markov_closed_form`)
- [x] A14. Given `markov --from data.csv` / When 실행 / Then 24개 상태의 정확 기대 득점·P(득점≥1)·데이터 RE24·차이 표와 무사 주자 없음 득점 분포가 출력되고, `--probs` 직접 지정과 `--json` 도 동작한다. (테스트 `test_cli_markov`)

## F7. 몬테카를로 (필수)
- [x] A15. Given 같은 시드 / When 시뮬레이션 두 번 / Then 결과가 같다. (테스트 `test_simulate_deterministic`)
- [x] A16. Given 상태 3개, N=20,000 / When 시뮬레이션 / Then 평균 득점과 P(득점≥1)이 정확값 ± 4·표준오차 안이다. (테스트 `test_simulate_matches_markov`)
- [x] A17. Given `simulate --from data.csv --state "1__,0" -n 5000 --seed 1` / When 실행 / Then 시뮬레이션 평균·95% CI·정확값·P(득점≥1)·득점 분포가 출력된다. (테스트 `test_cli_simulate`)

## F8. 오류 처리 (필수)
- [x] A18. Given 확률 합 0.9, 음수 확률, 알 수 없는 이벤트 키, 아웃 확률 < 0.05, `--state "4__,0"`·`"1__,3"`, 없는 CSV / When 실행 / Then 한국어 오류와 종료 코드 2. (테스트 `test_cli_errors`)

## 선택
- [x] A19. (F9) Given 9명 모두 같은 확률 / When `lineup` 9이닝 기대 득점 / Then 9 × E(`___`,0) 와 1e-9 이내로 같다. (테스트 `test_lineup_uniform`)
- [x] A20. (F9) Given 생성 데이터의 한 팀 / When `lineup --team` 과 `--sim` / Then 정확값과 시뮬레이션 평균이 ± 4·표준오차 안이고, `--order` 로 순서를 바꾸면 값이 바뀐다. (테스트 `test_cli_lineup`)
- [x] A21. (F10) Given `report data.csv -o r.html` / When 실행 / Then 24칸 히트맵 표, 마르코프 비교 표, 타자 막대 SVG 가 있고 `http(s)://` 외부 참조가 없다. 헤드리스 브라우저에서 콘솔 오류 없이 렌더링된다. (테스트 `test_cli_report` + 화면 확인 `node tools/check_report.js out/report.html` — 라이트/다크 모두 콘솔 오류 0·외부 요청 0, 히트맵 24칸·비교 표 24행·막대 15개, 가로 스크롤 없음, 스크린샷 `examples/report_seed7.png`)

## 문서
- [x] D1. storyboard.html 이 외부 의존성 없이 태그가 모두 닫힌 단일 HTML 이다. (`python3 tools/check_html.py storyboard.html`)
- [x] D2. README 의 실행 예시 출력이 실제 실행 결과와 일치한다. (README 의 matrix·players·simulate·lineup 예시 줄을 실제 실행 결과와 스크립트로 대조, 불일치 0줄)
