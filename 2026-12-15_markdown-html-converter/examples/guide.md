# mdconv 사용 안내

이 문서는 **mdconv** 로 HTML 로 바꿔 볼 수 있는 *예제 문서*입니다. 외부 라이브러리 없이 Python 표준 라이브러리만 씁니다.

## 설치

설치할 패키지가 없습니다. Python 3.10 이상이면 됩니다.

```bash
python3 -m mdconv examples/guide.md --standalone --toc -o out/guide.html
```

## 문법 요약

| 문법 | 입력 | 결과 |
|:-----|:-----|:----:|
| 강조 | `*기울임*` | *기울임* |
| 굵게 | `**굵게**` | **굵게** |
| 취소선 | `~~취소~~` | ~~취소~~ |
| 코드 | `` `x` `` | `x` |
| 파이프 | `a \| b` | a \| b |

### 목록

1. 첫 번째 단계
2. 두 번째 단계
   - 하위 항목 A
   - 하위 항목 B
3. 세 번째 단계

### 작업 목록

- [x] 블록 파서
- [x] 인라인 파서
- [ ] 각주 (비목표)

## 인용과 링크

> 좋은 문서는 짧고 분명하다.
> > 중첩 인용도 됩니다.

자세한 규칙은 [CommonMark](https://commonmark.org "CommonMark 명세") 와 <https://github.github.com/gfm/> 를 참고하세요.
줄 끝 공백 두 칸은  
강제 줄바꿈이 됩니다.

![작은 점](data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7)

## 안전성

입력의 `<script>` 는 글자로 보입니다: <script>alert(1)</script>
위험한 링크도 막힙니다: [누르지 마세요](javascript:alert(1))

---

끝.
