; 고차 함수·클로저·연관 리스트
(define (compose f g) (lambda (x) (f (g x))))
(define (square x) (* x x))
(define inc (lambda (x) (+ x 1)))

(display "compose: ") (write ((compose square inc) 4)) (newline)
(display "map: ") (write (map square '(1 2 3 4 5))) (newline)
(display "map 두 리스트: ") (write (map + '(1 2 3) '(10 20 30))) (newline)
(display "filter odd?: ") (write (filter odd? '(1 2 3 4 5 6 7))) (newline)
(display "reduce +: ") (write (reduce + 0 '(1 2 3 4 5 6 7 8 9 10))) (newline)
(display "fold-right cons: ") (write (fold-right cons '() '(a b c))) (newline)

; 갇힌 상태를 가진 클로저: 카운터 두 개는 서로 독립
(define (make-counter)
  (let ((n 0))
    (lambda () (set! n (+ n 1)) n)))
(define c1 (make-counter))
(define c2 (make-counter))
(c1) (c1) (c2)
(display "counters: ") (write (list (c1) (c2))) (newline)

; 은행 계좌 (SICP 3.1)
(define (make-account balance)
  (define (withdraw amount)
    (if (>= balance amount)
        (begin (set! balance (- balance amount)) balance)
        "잔액 부족"))
  (define (deposit amount)
    (set! balance (+ balance amount))
    balance)
  (lambda (m . args)
    (cond ((eq? m 'withdraw) (apply withdraw args))
          ((eq? m 'deposit) (apply deposit args))
          (else (error "알 수 없는 요청" m)))))
(define acc (make-account 100))
(display "withdraw 30: ") (write (acc 'withdraw 30)) (newline)
(display "deposit 50: ") (write (acc 'deposit 50)) (newline)
(display "withdraw 500: ") (write (acc 'withdraw 500)) (newline)

; 연관 리스트로 메모이제이션한 피보나치
(define memo '())
(define (mfib n)
  (cond ((< n 2) n)
        ((assv n memo) => cdr)
        (else
         (let ((v (+ (mfib (- n 1)) (mfib (- n 2)))))
           (set! memo (cons (cons n v) memo))
           v))))
(display "mfib 80: ") (write (mfib 80)) (newline)

; quasiquote 로 데이터 만들기
(define name 'scheme)
(define versions '(5 6 7))
(display "quasiquote: ") (write `(lang ,name rnrs ,@versions (latest ,(apply max versions)))) (newline)
