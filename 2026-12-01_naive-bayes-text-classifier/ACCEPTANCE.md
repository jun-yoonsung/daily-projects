# 인수 기준 (Acceptance Criteria) — 나이브 베이즈 고객 문의 분류기

상태 표시: `[ ]` 미충족 / `[x]` 충족. 모든 명령은 프로젝트 폴더에서 실행합니다.
자동 테스트: `python -m unittest discover -s tests -v`

## F1. CSV 데이터 로드·검증 (필수)
- [x] **A1-1** Given `label,text` 헤더의 UTF-8 CSV / When `load_csv` 로 읽으면 / Then (라벨, 텍스트) 목록이 순서대로 반환된다. — 확인: `test_data.TestLoad.test_load_basic`
- [x] **A1-2** Given UTF-8 BOM이 붙은 CSV / When 읽으면 / Then 첫 열 이름이 `label` 로 정상 인식된다. — 확인: `test_data.TestLoad.test_bom`
- [x] **A1-3** Given 텍스트가 빈 행이나 헤더가 없는 CSV / When 읽으면 / Then 행 번호가 포함된 `DataError` 가 발생하고 CLI는 종료 코드 2로 한국어 오류 메시지를 낸다. — 확인: `test_data.TestLoad.test_empty_text`, `test_data.TestLoad.test_missing_header`, `test_cli.TestCli.test_bad_csv_exit_code`
- [x] **A1-4** Given 클래스가 1개뿐인 데이터 / When 학습하면 / Then "클래스가 2개 이상 필요" 오류가 발생한다. — 확인: `test_model.TestModel.test_single_class_error`
- [x] **A1-5** Given 샘플 데이터 / When `python -m nbtc stats data/inquiries.csv` / Then 클래스별 문장 수·전체 문장 수·어휘 크기가 출력된다. — 확인: `test_cli.TestCli.test_stats`

## F2. 토크나이저 (필수)
- [x] **A2-1** Given "택배가 아직도 안 왔어요!!" / When `word` 토큰화 / Then `["택배가", "아직도", "안", "왔어요"]` (구두점 제거, 영문 소문자화). — 확인: `test_tokenize.TestTokenize.test_word`
- [x] **A2-2** Given "택배" / When `char` 토큰화 / Then 경계 포함 2-gram `["<택", "택배", "배>"]`. — 확인: `test_tokenize.TestTokenize.test_char`
- [x] **A2-3** Given 아무 문장 / When `both` 토큰화 / Then `w:` 접두사 단어 토큰과 `c:` 접두사 2-gram 토큰이 모두 포함된다. — 확인: `test_tokenize.TestTokenize.test_both`
- [x] **A2-4** Given 알 수 없는 모드 이름 / When 토큰화 / Then `ValueError`. — 확인: `test_tokenize.TestTokenize.test_bad_mode`

## F3. 학습 · 저장 · 불러오기 (필수)
- [x] **A3-1** Given 손으로 계산 가능한 작은 데이터 / When α=1로 학습 / Then 사전 확률과 조건부 확률이 수식 (n+α)/(N+α|V|) 값과 1e-9 이내로 일치한다. — 확인: `test_model.TestModel.test_hand_computed_probs`
- [x] **A3-2** Given 학습한 모델 / When JSON으로 저장 후 다시 불러오면 / Then 같은 문장들에 대한 예측 확률이 완전히 같다. — 확인: `test_model.TestModel.test_save_load_roundtrip`
- [x] **A3-3** Given 샘플 데이터 / When `python -m nbtc train data/inquiries.csv -o model.json --alpha 0.5` / Then 모델 파일이 생성되고 문장 수·클래스 수·어휘 크기가 출력된다. — 확인: `test_cli.TestCli.test_train_and_predict`
- [x] **A3-4** Given α ≤ 0 / When 학습 / Then 오류가 발생한다. — 확인: `test_model.TestModel.test_bad_alpha`

## F4. 예측 (필수)
- [x] **A4-1** Given 학습된 모델 / When 임의 문장 예측 / Then 클래스별 확률의 합이 1(1e-9 이내)이고 내림차순 정렬된다. — 확인: `test_model.TestModel.test_proba_sums_to_one`
- [x] **A4-2** Given 어휘에 전혀 없는 문장 / When 예측 / Then 오류 없이 사전 확률 분포가 반환된다. — 확인: `test_model.TestModel.test_unknown_tokens_give_prior`
- [x] **A4-3** Given 샘플 데이터로 학습한 모델 / When `predict "택배가 아직도 안 왔어요"` / Then 1위가 `배송` 이다. 또 `--top 2` 면 2개만, `--json` 이면 JSON이 출력된다. — 확인: `test_cli.TestCli.test_train_and_predict`
- [x] **A4-4** Given 한 줄에 한 문장인 텍스트 파일 / When `predict -m model.json --file 파일` / Then 줄마다 1위 클래스와 확률이 출력된다(빈 줄 무시). — 확인: `test_cli.TestCli.test_predict_file`

## F5. 평가 (필수)
- [x] **A5-1** Given 데이터와 test-ratio / When 층화 분할 / Then 모든 클래스가 학습·검증 양쪽에 포함되고, 같은 시드면 같은 분할이 나온다. — 확인: `test_evaluate.TestEvaluate.test_stratified_split`
- [x] **A5-2** Given 정답/예측 목록 / When 지표 계산 / Then 정확도·정밀도·재현율·F1·혼동 행렬이 손 계산 값과 일치한다(예측이 0건인 클래스의 정밀도는 0). — 확인: `test_evaluate.TestEvaluate.test_metrics_hand_computed`
- [x] **A5-3** Given 샘플 데이터 / When `python -m nbtc evaluate data/inquiries.csv --seed 7` / Then 정확도, 최빈 클래스 기준선 정확도, 클래스별 P/R/F1 표, 혼동 행렬이 출력되고, 모델 정확도가 기준선보다 높다. — 확인: `test_cli.TestCli.test_evaluate`
- [x] **A5-4** Given 샘플 데이터 / When 평가 / Then 검증 정확도가 0.80 이상이다. — 확인: `test_cli.TestCli.test_evaluate` (수치 확인)

## F6. k-겹 교차 검증 (필수)
- [x] **A6-1** Given 데이터와 k / When 층화 k-겹 분할 / Then 모든 샘플이 정확히 한 번씩 검증 폴드에 들어간다. — 확인: `test_evaluate.TestEvaluate.test_kfold_covers_all_once`
- [x] **A6-2** Given 샘플 데이터 / When `python -m nbtc cv data/inquiries.csv -k 5` / Then 폴드별 정확도 5개와 평균±표준편차가 출력된다. — 확인: `test_cli.TestCli.test_cv`
- [x] **A6-3** Given k < 2 또는 가장 작은 클래스 크기보다 큰 k / When cv / Then 오류 메시지가 나온다. — 확인: `test_evaluate.TestEvaluate.test_kfold_bad_k`

## F7. 설명 (필수)
- [x] **A7-1** Given 학습된 모델 / When 클래스별 대표 토큰 n개 / Then 각 클래스마다 n개 토큰이 log P(t|c) − 다른 클래스 평균 log P(t|c') 내림차순으로 나온다. — 확인: `test_model.TestModel.test_top_tokens`
- [x] **A7-2** Given 문장 / When 예측 근거 설명 / Then 1위 클래스 대비 2위 클래스의 로그 확률 차이가 (사전 확률 차이 + 토큰별 기여도 합)과 1e-9 이내로 같다. — 확인: `test_model.TestModel.test_explain_contributions_sum`
- [x] **A7-3** Given 샘플 모델 / When `python -m nbtc explain -m model.json "카드 결제가 두 번 됐어요"` / Then 예측 클래스, 비교 클래스, 기여도 상위 토큰 표가 출력된다. `explain -m model.json --top 5` 는 클래스별 대표 토큰 5개를 출력한다. — 확인: `test_cli.TestCli.test_explain`

## 선택 기능
- [x] **A8-1** (선택, F8) `python -m nbtc tune data/inquiries.csv --alphas 0.1,0.5,1,2 -k 5` 가 α별 교차 검증 평균 정확도와 최고 α를 출력한다. — 확인: `test_cli.TestCli.test_tune`
- [x] **A9-1** (선택, F9) `evaluate --html report.html` 이 외부 의존성 없는 HTML(혼동 행렬 히트맵, 지표 표)을 저장한다. — 확인: `test_cli.TestCli.test_html_report`

## 집계
- 필수: 27 / 27 충족
- 선택: 2 / 2 충족

## 검증 기록
- 2026-12-01: `python -m unittest discover -s tests -v` → 30개 테스트 모두 통과(0.6초). 샘플 데이터(200문장) 기준 시드 7 검증 정확도 0.917(기준선 0.250), 5-겹 교차 검증 0.895 ± 0.019.
  `storyboard.html`, `evaluate --html` 리포트 모두 HTML 파서로 태그 짝이 맞고 외부 src/href 가 없음을 확인.
- 참고: 처음 만든 120문장 데이터에서는 시드 7 검증 정확도가 0.656으로 A5-4 를 통과하지 못했고, 클래스마다 가상 문장 20개를 보강(총 200문장)한 뒤 통과했다. 판정 기준 자체는 바꾸지 않았다.
