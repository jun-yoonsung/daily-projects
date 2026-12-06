# 기호 미분기 (Symbolic Differentiator)

- **상태: 완료**
- 분류: 일반 (알고리즘 · Python CLI)
- 시작일: 2026-12-06
- 마지막 업데이트: 2026-12-06
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 22/22 + 선택 2/2 + 문서 1/1 = 25/25 충족) · [storyboard.html](storyboard.html)

## 프로젝트 설명
외부 라이브러리 없이 **순수 Python** 으로 수식을 파싱해 식 트리를 만들고, 미분 규칙을 재귀 적용한 뒤 간소화해서
사람이 읽을 수 있는 도함수를 출력하는 CLI 입니다. 결과는 중앙 차분 수치 미분과 자동 대조해 스스로 검증할 수 있습니다.

- **파서**: 수(정수·소수·`1.5e2`·`.5`), 변수, `+ - * / ^`, 단항 `±`, 괄호, `sin cos tan exp ln sqrt`, 상수 `pi`·`e`,
  암묵적 곱(`2x`, `3(x+1)`, `(x+1)(x-1)`). `^` 는 오른쪽 결합, `-x^2 = -(x^2)`, `2^-x` 허용.
- **오류**: 위치를 `^` 로 짚는 한국어 메시지 + 종료 코드 2 (괄호 불일치, 피연산자 누락, 알 수 없는 문자/함수, 0으로 나누기, ln·sqrt 정의역 등).
- **간소화**: 상수 폴딩(정확한 경우만), 0·1 항등, 같은 항 계수 합치기(`2x+3x → 5*x`, `x-x → 0`),
  곱의 계수 모으기·같은 밑 지수 합치기(`x*x → x^2`), 몫 약분(`x^3/x → x^2`, `6x/(4x^2) → 3/(2*x)`), `ln(exp(u))`, `sqrt(u)^2` 등.
- **미분**: 합·차·곱·몫, 거듭제곱(상수 지수·상수 밑·일반 `f^g`), 연쇄 법칙, n계 도함수, 편미분(`-x y`).
- **평가·검증**: `--at x=1,y=pi/2` 대입, `check` 로 7개 점에서 기호값/수치값/상대오차 표와 통과 판정(정의역 밖 점은 건너뜀).
- **선택 기능**: `taylor` 테일러 전개, `--latex` LaTeX 출력, 모든 명령 `--json`.

## 실행 방법
```bash
cd 2026-12-06_symbolic-differentiator
python3 -m symdiff diff "x^2*sin(x)"                 # = 2*x*sin(x) + x^2*cos(x)
python3 -m symdiff diff "x^3*y^2" -x y -n 2           # = 2*x^3
python3 -m symdiff diff "ln(x)/x" --at x=1            # = (1 - ln(x))/x^2, x=1 에서 값: 1
python3 -m symdiff simplify "x*x*2"                   # 2*x^2
python3 -m symdiff eval "x^2+y" --at x=3,y=1          # 10
python3 -m symdiff check "exp(sin(x))"                # 통과 (7/7 점, 허용 오차 1e-05)
python3 -m symdiff taylor "sin(x)" -n 5               # x - 0.166666666667*x^3 + 0.00833333333333*x^5
python3 -m symdiff diff "x^2/sqrt(x)" --latex         # LaTeX 출력
python3 -m symdiff diff -- "-x^2"                     # '-' 로 시작하는 식은 -- 뒤에

# 테스트 (표준 라이브러리 unittest, 30개)
python3 -m unittest discover -s tests -v
```
종료 코드: 0 성공 · 1 `check` 실패 · 2 입력/평가 오류.

### 라이브러리로 쓰기
```python
from symdiff import parse, derivative, to_str, evaluate
d = derivative(parse("x^x"))
print(to_str(d))                 # x^x*(ln(x) + 1)
print(evaluate(d, {"x": 2.0}))   # 6.772588722239781
```

## 사용 기술
- Python 3.10+ 표준 라이브러리만 (`dataclasses`, `fractions`, `argparse`, `unittest`)
- 구조: `symdiff/parser.py`(토크나이저 + 재귀 하강 파서) · `expr.py`(불변 노드·출력·LaTeX·평가) · `simplify.py`(고정점 간소화)
  · `diff.py`(미분 규칙·테일러) · `numeric.py`(중앙 차분 검증) · `cli.py`
- 테스트: 고정 시드 무작위 식 생성기로 출력→재파싱 라운드트립, 간소화 값 보존, 무작위 식 60개 기호/수치 미분 대조

## 알려진 한계
- 완전한 정규형은 아닙니다. `x*y` 와 `y*x` 는 다른 항으로 취급되고, `(x+1)^2` 를 전개하거나 분수끼리 통분하지 않습니다.
  예: `d/dx [x^2/sqrt(x)]` 는 `(2*x*sqrt(x) - x^2/(2*sqrt(x)))/x` 로 나옵니다(값은 정확, 더 줄일 수 있음).
- `exp(ln(u)) → u` 간소화는 u > 0 인 정의역에서만 원식과 같습니다.
- 여러 글자 이름(`xy`)은 하나의 변수로 읽습니다. `x*y` 는 `x*y` 또는 `x y` 로 쓰세요.

## TODO
- [x] PRD / 인수 기준 / 스토리보드 작성
- [x] 파서·오류 위치 표시
- [x] 간소화·미분·n계·편미분
- [x] 평가·수치 검증(check)·CLI·JSON
- [x] (선택) 테일러 전개, LaTeX 출력
- [ ] (향후 아이디어) 항 정렬로 교환법칙 인식, 분수 통분, 그래디언트(모든 변수 편미분) 일괄 출력

## 작업 기록
- 2026-12-06: PRD·인수 기준·스토리보드 작성 → 파서·간소화·미분·평가·수치 검증·CLI·테일러·LaTeX 구현, 테스트 30개 통과, 인수 기준 25/25 충족, 완료
