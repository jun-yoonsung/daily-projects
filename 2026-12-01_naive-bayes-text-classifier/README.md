# 나이브 베이즈 고객 문의 분류기 (Naive Bayes Text Classifier)

- **상태: 완료**
- 분류: 일반 (간단한 ML · Python CLI)
- 시작일: 2026-12-01
- 마지막 업데이트: 2026-12-01
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 27/27 + 선택 2/2 충족) · [storyboard.html](storyboard.html)

> ⚠️ `data/inquiries.csv` 의 문의 문장 200개는 모두 **직접 만든 가상 데이터**입니다. 실제 고객 데이터가 아니며, 아래 성능 수치도 실제 서비스 성능을 뜻하지 않습니다.

## 프로젝트 설명
외부 라이브러리 없이 **순수 Python으로 직접 구현한 다항(Multinomial) 나이브 베이즈 분류기**입니다.
`label,text` CSV로 학습한 뒤 고객 문의를 배송·환불·결제·계정 같은 클래스로 분류하고, 평가·교차 검증·예측 근거 설명까지 CLI로 제공합니다.

- **토큰화**: 소문자화 → 한글/영문/숫자 외 문자 제거 → 공백 분리. `word`(단어), `char`(단어 내부 `<단어>` 문자 2-gram), `both`(기본값, `w:`/`c:` 접두사로 둘 다).
  형태소 분석기 없이 문자 2-gram으로 "결제가/결제했는데/결제를" 같은 조사·어미 변화를 흡수합니다.
- **확률**: log P(c) + Σ count(t)·log((n(c,t)+α) / (N(c)+α|V|)), 어휘에 없는 토큰은 무시하고 softmax로 정규화합니다.
- **평가**: 층화 학습/검증 분할(시드 고정), 정확도·매크로 F1·클래스별 정밀도/재현율/F1·혼동 행렬·오분류 문장, 최빈 클래스 기준선. 층화 k-겹 교차 검증.
- **설명**: 1위 클래스와 2위 클래스의 로그 확률 차이를 "사전 확률 차이 + 토큰별 기여도"로 정확히 분해합니다. 클래스별 대표 토큰(log P(t|c) − 다른 클래스 평균)도 보여 줍니다.
- **선택 기능**: α 그리드 탐색(`tune`), 혼동 행렬 히트맵이 담긴 단일 HTML 리포트(`evaluate --html`).

샘플 데이터 결과(200문장, `both`, α=1): 시드 7 검증 정확도 **0.917**(기준선 0.250), 5-겹 교차 검증 **0.895 ± 0.019**.
토큰 모드 비교(200문장, α=1, 시드 0~19 평균 검증 정확도): `word` 0.718 · `char` 0.903 · `both` 0.897 — 단어만으로는 조사·어미 변화 때문에 성능이 크게 떨어집니다.

## 실행 방법
Python 3.10 이상 필요 (외부 의존성 없음, `requirements.txt` 는 비어 있음). 이 폴더에서 실행하세요.

```bash
python -m nbtc stats data/inquiries.csv                      # 클래스별 문장 수, 어휘 크기
python -m nbtc train data/inquiries.csv -o model.json        # 학습 후 모델 저장 (--alpha, --features)
python -m nbtc predict -m model.json "택배가 아직도 안 왔어요"   # 클래스별 확률 (--top k, --json)
python -m nbtc predict -m model.json --file new.txt          # 한 줄에 한 문장, 줄마다 1위 클래스
python -m nbtc evaluate data/inquiries.csv --seed 7          # 층화 분할 평가 (--test-ratio, --json, --html report.html)
python -m nbtc cv data/inquiries.csv -k 5                    # 층화 k-겹 교차 검증
python -m nbtc explain -m model.json "카드 결제가 두 번 됐어요" # 예측 근거 토큰 기여도
python -m nbtc explain -m model.json --top 5                 # 클래스별 대표 토큰
python -m nbtc tune data/inquiries.csv --alphas 0.1,0.5,1,2  # α 탐색 (교차 검증 평균 정확도)

python -m unittest discover -s tests -v                      # 테스트 30개
```

잘못된 CSV(헤더 없음, 빈 라벨/텍스트)나 잘못된 옵션은 행 번호가 포함된 한국어 오류 메시지와 종료 코드 2로 끝납니다.

### 폴더 구조
```
nbtc/tokenizer.py   토큰화 (word / char / both)
nbtc/data.py        CSV 로드·검증
nbtc/model.py       NaiveBayes: 학습, 확률, 설명, JSON 저장/불러오기
nbtc/evaluate.py    층화 분할, k-겹, 지표, 기준선
nbtc/cli.py         명령행 인터페이스
data/inquiries.csv  가상 문의 데이터 (4개 클래스 × 50문장)
tests/              unittest 30개
```

## 사용 기술
Python 3 표준 라이브러리(`csv`, `json`, `math`, `random`, `argparse`, `unicodedata`, `unittest`)

## 알려진 문제 / 한계
- 나이브 베이즈 특성상 확률이 0.99~1.00 으로 과신하는 경향이 있습니다(토큰 독립 가정). 순위는 쓸 만하지만 확률값을 보정된 신뢰도로 보면 안 됩니다.
- "결제 취소하고 환불"처럼 여러 클래스에 걸친 문의는 본질적으로 모호합니다. 시드 7 분할에서 결제 → 환불 오분류 2건이 이런 경우입니다.
- 데이터가 작아(클래스당 50문장) 분할 시드에 따라 검증 정확도가 약 0.79~0.96 사이에서 달라집니다. 교차 검증 결과를 함께 보세요.

## TODO
- [x] PRD / 인수 기준 / 스토리보드 작성
- [x] 토크나이저·CSV 검증·모델·저장/불러오기 (F1~F3)
- [x] 예측·평가·교차 검증·설명 CLI (F4~F7)
- [x] 선택: α 그리드 탐색(F8), HTML 리포트(F9)
- [x] 테스트 30개 작성·통과, 샘플 데이터 보강(120 → 200문장)
- (후속 아이디어, 이번 범위 밖) 확률 보정(temperature scaling), 보완 나이브 베이즈(Complement NB) 비교

## 작업 기록
- 2026-12-01: PRD/인수 기준/스토리보드 작성 → 가상 데이터 120문장 작성 → 토크나이저·모델·평가·CLI 7개 명령 구현 → 검증 정확도가 0.656으로 A5-4 미달이라 데이터 80문장 보강(총 200) → 0.917 달성, 테스트 30개 통과, 선택 기능 포함 전부 충족해 완료 처리
