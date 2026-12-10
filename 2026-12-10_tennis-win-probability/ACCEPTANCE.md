# 인수 기준 — 테니스 승리 확률 계산기 (tennisprob)

상태 표시: [ ] 미충족 / [x] 충족. **현황(2026-12-10): 필수 24/24 + 선택 2/2 + 문서 2/2 = 28/28 충족** (unittest 24개 통과 + 헤드리스 Chromium 화면 확인 1건)
확인 명령은 프로젝트 폴더(`2026-12-10_tennis-win-probability`)에서 실행합니다.
테스트 전체 실행: `python3 -m unittest discover -s tests -v`

## F1. 게임 확률 (필수)
- [x] A1. Given p=0.6 / When 0-0 에서 서버 게임 승리 확률 / Then 0.735729 (±1e-6, 알려진 값)이다. (테스트 `test_game_known_values`)
- [x] A2. Given p=0.5 / When 0-0, 30-30, 40-40 / Then 모두 0.5 이고, 40-0 에서는 0.9375(= 1 − 0.5³ + 0.5³·0.5)이다. (테스트 `test_game_known_values`)
- [x] A3. Given 임의 p 와 포인트 스코어 / When 게임 확률 / Then p·P(a+1,b) + (1−p)·P(a,b+1) 과 같다(듀스 포함). (테스트 `test_game_recursion`)

## F2. 타이브레이크 (필수)
- [x] A4. Given pA=pB / When 7점 TB 0-0 / Then 0.5 이다. (테스트 `test_tiebreak_symmetry`)
- [x] A5. Given 임의 pA, pB / When 7점·10점 TB 확률 / Then 닫힌 형식 없이 포인트 200개까지 전방 DP 로 따로 구현한 값(서버 공식도 별도 작성)과 1e-9 이내로 일치한다(무작위 40쌍 × 첫 서버 2 × 7·10점). (테스트 `test_tiebreak_vs_enumeration`)

## F3. 세트 (필수)
- [x] A6. Given pA=pB / When 세트 0-0 / Then 0.5 이다(타이브레이크·어드밴티지 세트 모두). (테스트 `test_set_symmetry`)
- [x] A7. Given 세트 결과 분포 / When 확률 합 / Then 1 이고, (승자, 다음 세트 첫 서버) 쌍으로 나온다. (테스트 `test_set_distribution`)

## F4. 매치 (필수)
- [x] A8. Given pA=pB / When 3세트·5세트, 마지막 세트 tb/super/adv / Then 0.5 이다. (테스트 `test_match_symmetry`)
- [x] A9. Given pA > pB / When 3세트 vs 5세트 / Then 5세트 승률이 더 크다(강자에게 유리). (테스트 `test_match_longer_favors_stronger`)
- [x] A10. Given A 와 B 를 맞바꾼 입력 / When 매치 확률 / Then P_A(pa,pb) + P_A(pb,pa) = 1 이다(첫 서버를 함께 바꿔도 동일 조건). (테스트 `test_match_swap`)

## F5. 스코어 상태 (필수)
- [x] A11. Given 0-0 에서 A 가 연속 4포인트 / When `apply_point` / Then 게임 1-0, 서버가 B 로 바뀐다. (테스트 `test_state_game_and_server`)
- [x] A12. Given 6-6 / When 타이브레이크 진행 / Then 첫 포인트 후, 이후 2포인트마다 서버가 바뀌고 7-5 로 세트가 끝나면 다음 세트 첫 서버는 TB 첫 리시버다. (테스트 `test_state_tiebreak_serving`)
- [x] A13. Given 잘못된 스코어(AD-AD, 게임 8-3, 세트 2-0 인데 3세트제 경기 진행 중, 타이브레이크가 아닌데 정수 포인트 등) / When 상태 생성 / Then 한국어 `ScoreError` 가 난다. (테스트 `test_state_validation`)
- [x] A14. **마팅게일 일관성**: Given 무작위 진행으로 만든 상태 수천 개(형식 6종) / When 정확 확률 / Then P(s) = p_server_wins·P(s+서버득점) + … 이 1e-9 이내로 성립하고, 종료 상태는 0 또는 1 이다. (테스트 `test_martingale_consistency`)

## F6. 실시간 확률 (필수)
- [x] A15. Given `live --pa 0.65 --pb 0.62 --sets 1-0 --games 5-4 --points 40-0 --server A` / When 실행 / Then 매치 승리 확률·이 포인트 중요도·스코어 표기가 출력되고 확률이 0.95 이상이다. (테스트 `test_cli_live`)
- [x] A16. Given 경기 종료 스코어(`--sets 2-0`) / When `live` / Then "경기가 이미 끝났습니다" 와 확률 1(또는 0) 을 출력한다. (테스트 `test_cli_live_finished`)

## F7. 몬테카를로 (필수)
- [x] A17. Given 같은 시드 / When 두 번 시뮬레이션 / Then 결과가 같다. (테스트 `test_simulate_deterministic`)
- [x] A18. Given 형식 3종, N=20,000 / When 시뮬레이션 / Then 승률이 정확값 ± 4·표준오차 안이다. (테스트 `test_simulate_matches_exact`)
- [x] A19. Given `simulate ... -n 5000 --seed 1` / When 실행 / Then 시뮬레이션 승률·95% CI·정확값·평균 세트/게임/포인트·세트 스코어 분포가 출력된다. (테스트 `test_cli_simulate`)

## F8. 선수·예측 (필수)
- [x] A20. Given `samples/players.csv` / When `players` / Then 8명 이상의 이름·서브·리턴 획득률 표가 나온다. (테스트 `test_cli_players`)
- [x] A21. Given 두 선수 / When `predict` / Then 결합식으로 계산한 pA, pB 가 수동 계산과 1e-9 이내로 같고 매치 확률이 출력된다. 같은 선수끼리면 0.5 다. (테스트 `test_predict_formula`)

## F9. HTML 리포트 (필수)
- [x] A22. Given `report --pa 0.65 --pb 0.62 --seed 3 -o r.html` / When 실행 / Then 파일에 SVG 폴리라인(포인트 수+1 개 좌표), 세트 경계선, 중요 포인트 Top 5 표, 최종 스코어가 있고 `http(s)://` 외부 참조가 없다. (테스트 `test_cli_report`)
- [x] A23. Given 생성된 리포트 / When 헤드리스 브라우저로 열기 / Then 콘솔 오류·외부 요청 없이 SVG 가 렌더링된다. (화면 확인: `node tools/check_report.js out/report.html` — 라이트/다크 모두 콘솔 오류 0·외부 요청 0, 폴리라인 213점·길이 2118px, 강조점 5개·표 5행 확인, 스크린샷 `examples/report_seed3.png`)

## F10. 오류 처리 (필수)
- [x] A24. Given `--pa 1.2`, `--pa 0`, `--best-of 4`, 없는 CSV, 없는 선수 이름, `--points 50-0` / When 실행 / Then 한국어 오류와 종료 코드 2. (테스트 `test_cli_errors`)

## 선택
- [x] A25. (F11) Given `table --pb 0.62 --from 0.55 --to 0.75 --step 0.05` / When 실행 / Then 5행, pA 증가에 따라 매치 확률이 단조 증가한다. (테스트 `test_cli_table`)
- [x] A26. (F12) Given `prob ... --json`, `live ... --json` / When 실행 / Then 유효한 JSON(`match`, `set`, `game_a` … / `win_prob`, `importance`)이다. (테스트 `test_cli_json`)

## 문서
- [x] D1. storyboard.html 이 외부 의존성 없이 태그가 모두 닫힌 단일 HTML 이다. (`python3 tools/check_html.py storyboard.html`)
- [x] D2. README 의 실행 예시 출력이 실제 실행 결과와 일치한다. (수동 대조)
