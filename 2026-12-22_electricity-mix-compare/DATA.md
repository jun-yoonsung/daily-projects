# DATA — 전력 믹스 비교기

## 데이터 이름과 출처
- **Our World in Data — Energy dataset (legacy release)**, `owid-energy-data.csv`
  - 저장소: https://github.com/owid/energy-data
  - 받은 파일(커밋 고정): https://raw.githubusercontent.com/owid/energy-data/9fb7950cb2a07a07ae5576f19ff075e48471dd69/owid-energy-data.csv
  - 커밋: `9fb7950cb2a07a07ae5576f19ff075e48471dd69` (저장소 README: 2026-04-27 마지막 갱신 후 보관됨)
  - 받은 날짜: 2026-12-22
- 이 서비스가 쓰는 전력 지표의 원출처(OWID 코드북 기준): **Ember — Yearly Electricity Data (2026)**, 일부 이전 연도는 **Energy Institute — Statistical Review of World Energy**, 인구는 OWID 인구 자료.
- 한국어 국가 이름: npm 패키지 **i18n-iso-countries@7.14.0** 의 `langs/ko.json` (MIT 라이선스). 대한민국·북한·미국·영국은 흔히 쓰는 이름으로 고쳐 씀.
- 검색 별칭: `src/logic.js` 의 `ALIASES`(직접 작성한 짧은 목록, 2026-12-23). "한국·남한·US·UK·EU·대만·체코·튀르키예" 처럼 공식 국명과 다른 흔한 이름을 코드에 연결한다. 데이터 값은 바꾸지 않고 검색에만 쓰며, 모든 별칭이 실제 데이터의 코드를 가리키는지 자동 테스트로 확인한다.

## 라이선스와 조건
- OWID README 원문: "All visualizations, data, and code produced by Our World in Data are completely open access under the Creative Commons BY license … provided the source and authors are credited." 제3자 데이터는 원 저작자의 조건을 따른다고 명시.
- Ember 사이트 원문: "All content is released under a Creative Commons Attribution Licence (CC-BY-4.0)."
- 따라서 재배포·가공 가능, **출처 표기 필수**. 웹사이트 바닥글과 인용 문구에 OWID 권장 표기 "Ember (2026); Energy Institute – Statistical Review of World Energy — with major processing by Our World in Data" 를 넣는다.
- 개인 정보 없음, 로그인·API 키 필요 없음.

## 기간·행 수·열
- 기간: 1985–2025 (2000–2023 은 약 211–213개국, 1985–1999 는 약 81개국, 2024 는 196개국, 2025 는 90개국)
- 정제 결과: 국가 214 + 지역 9(세계, 아시아, 유럽, 유럽연합(27), 남아메리카, 아프리카, 오세아니아, OECD, 고소득 국가), (국가·지역, 연도) 6,926행
- 웹 데이터 약 2.0MB (첫 화면 `index.json` 약 21KB)

| 파일 | 내용 |
|---|---|
| `data/meta.json` | 데이터 이름·커밋·라이선스·인용, 연도 범위, 연도별 포함 국가 수, 발전원 목록, 단위 |
| `data/index.json` | `[{code, ko, en, kind, first, last}]` 국가/지역 목록 |
| `data/c/<코드>.json` | 열 지향 시계열: `years`, `gen`(총발전량 TWh), `ci`(탄소 집약도 gCO₂e/kWh), `pc`(1인당 kWh), `dem`(수요 TWh), `imp`(순수입 TWh), `pop`, 발전원 9종 TWh(`coal gas oil nuclear hydro wind solar bio other`), 묶음 TWh(`fossil renew lowc`, 원본 합계 열) |
| `data/y/<연도>.json` | 1990–2025 각 해 `{코드: {gen, ci, pc, 발전원별·묶음 비중 %}}` |

발전원 정의: `bio` = 바이오에너지(biofuel_electricity), `other` = 바이오를 뺀 기타 재생(지열·조력 등). 재생 = 수력+풍력+태양광+바이오+기타 재생, 저탄소 = 재생+원자력.

## 정제 과정 (`tools/build_data.py`)
1. 커밋 고정 CSV 를 `tools/.cache/` 로 내려받는다(커밋하지 않음).
2. ISO 코드가 있는 국가 행과 위 9개 지역 행만 남긴다(OWID 의 EI/EIA/Shift 별 지역 집계, 소득 그룹 등은 버림).
3. 1985년 이후, `electricity_generation` 이 있는 해만 남긴다.
4. '기타 재생(바이오 제외)' 열이 비어 있으면(예: 대한민국) '기타 재생(바이오 포함) − 바이오' 로 채운다. 화석·재생·저탄소 묶음은 구성 요소 합이 아니라 원본 합계 열(`fossil_electricity`, `renewables_electricity`, `low_carbon_electricity`)을 쓴다 — 구성 요소 하나가 비어도 합계는 있는 경우가 많기 때문.
5. 값은 원본 그대로 반올림만(TWh 소수 3자리, 집약도·1인당 1자리). 비중은 발전량/총발전량×100 으로 다시 계산.

## 결측·이상값 처리
- 발전원 값이 비어 있으면 `null` 로 두고 화면에서 "자료 없음" 으로 표시(0 으로 바꾸지 않음).
- 총발전량이 없는 해는 제외.
- 탄소 집약도가 없는 나라·해는 순위에서 빠지고, 포함 국가 수에 반영.

## 자동 검증 (`tools/validate_data.py`)
- 코드 중복, 필수 값, 한국어 이름 누락(5개 이하)
- 원본에서 전력 데이터가 있는 (국가, 연도) 집합 = 정제 결과 집합
- 모든 행의 총발전량이 원본과 0.001TWh 안에서 같음, 음수 없음, 탄소 집약도 0–1500
- 다시 계산한 비중이 원본 비중 열과 ±0.1%p (발전원 9종 + 묶음 3종), 묶음 = 구성 요소 합(모두 있을 때)
- 발전원 합 = 총발전량(2% 또는 0.05TWh 허용)
- 연도 요약 파일 = 국가 파일, 포함 국가 수 = meta.coverage
- 표본: 대한민국 2024 총발전량 625.38TWh, 탄소 집약도 415.5gCO₂e/kWh, 저탄소 249.47TWh, 기타 재생 0 (원본 CSV 에서 직접 확인)
- 용량 10MB 이하, index.json 60KB 미만

## 알려진 한계
- 원본 저장소는 2026-04-27 기준으로 더 이상 갱신되지 않는다. OWID 의 새 카탈로그는 1차 에너지 측정 방식이 바뀌었으나, 이 서비스가 쓰는 전력 지표는 영향이 적다.
- 2025년 값은 90개국만 있다. 나라마다 마지막 연도가 다르므로 비교·순위는 항상 연도를 명시한다.
- 탄소 집약도는 Ember 의 수명 주기(lifecycle) 기준 gCO₂e/kWh 로, 굴뚝 배출만 센 수치와 다르다.
- 작은 섬나라 등은 추정치가 많고 값이 거칠다(예: 총발전량 1TWh 미만). 순위에는 최소 발전량 필터를 둔다.
