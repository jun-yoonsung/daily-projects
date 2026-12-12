; 8-퀸 (SICP 2.42): flatmap·filter·enumerate-interval
(define (enumerate-interval lo hi)
  (if (> lo hi) '() (cons lo (enumerate-interval (+ lo 1) hi))))

(define (flatmap proc seq)
  (fold-right append '() (map proc seq)))

(define empty-board '())
(define (adjoin-position row k rest) (cons row rest))

(define (safe? k positions)
  (let ((new (car positions)))
    (let loop ((rest (cdr positions)) (dist 1))
      (cond ((null? rest) #t)
            ((or (= (car rest) new)
                 (= (abs (- (car rest) new)) dist)) #f)
            (else (loop (cdr rest) (+ dist 1)))))))

(define (queens board-size)
  (define (queen-cols k)
    (if (= k 0)
        (list empty-board)
        (filter
         (lambda (positions) (safe? k positions))
         (flatmap
          (lambda (rest-of-queens)
            (map (lambda (new-row) (adjoin-position new-row k rest-of-queens))
                 (enumerate-interval 1 board-size)))
          (queen-cols (- k 1))))))
  (queen-cols board-size))

(define solutions (queens 8))
(display "8-퀸 해의 개수: ") (display (length solutions)) (newline)
(display "첫 번째 해: ") (write (car solutions)) (newline)
(for-each
 (lambda (n)
   (display n) (display "-퀸: ") (display (length (queens n))) (newline))
 '(4 5 6))
