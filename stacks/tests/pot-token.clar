;; Stands in for the token divided by weight. For tests only: anyone can create it
(impl-trait .sip-010-trait.sip-010-trait)
(define-fungible-token pot)

(define-public (transfer (amount uint) (from principal) (to principal) (memo (optional (buff 34))))
  (begin
    (asserts! (is-eq from tx-sender) (err u4))
    (ft-transfer? pot amount from to)
  )
)
(define-public (faucet (amount uint)) (ft-mint? pot amount tx-sender))
(define-read-only (get-name) (ok "Pot"))
(define-read-only (get-symbol) (ok "POT"))
(define-read-only (get-decimals) (ok u6))
(define-read-only (get-balance (account principal)) (ok (ft-get-balance pot account)))
(define-read-only (get-total-supply) (ok (ft-get-supply pot)))
(define-read-only (get-token-uri) (ok none))
