; 기본 예제: 재귀·꼬리 재귀·정확수·문자열
(define (fact n)
  (if (= n 0) 1 (* n (fact (- n 1)))))

(define (fib n)                      ; 꼬리 재귀 반복 과정
  (let loop ((a 0) (b 1) (k n))
    (if (= k 0) a (loop b (+ a b) (- k 1)))))

(define (show label value)
  (display label) (display " = ") (write value) (newline))

(show "(fact 30)" (fact 30))
(show "(fib 10)" (fib 10))
(show "(fib 100)" (fib 100))
(show "(/ 1 3)" (/ 1 3))
(show "(+ 1/3 1/6)" (+ 1/3 1/6))
(show "(exact->inexact 2/3)" (exact->inexact 2/3))
(show "(sqrt 144)" (sqrt 144))
(show "(expt 2 64)" (expt 2 64))
(show "(string-append ...)" (string-append "Hello, " "Scheme" "!"))
(show "(symbol->string 'abc)" (symbol->string 'abc))

; 꼬리 재귀: 백만 번 돌아도 스택이 자라지 않는다
(define (count-up n acc)
  (if (= n 0) acc (count-up (- n 1) (+ acc 1))))
(show "(count-up 300000 0)" (count-up 300000 0))

; 가변 인자
(define (average first . rest)
  (/ (apply + first rest) (+ 1 (length rest))))
(show "(average 1 2 3 4)" (average 1 2 3 4))
