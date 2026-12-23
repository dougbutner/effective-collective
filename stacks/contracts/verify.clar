;; One person, one account, by social verification.
;; Three verified members vouch for each new one. No name, birth date, government ID or
;; biometric data is stored. The operator is whoever set up the contracts.

(define-constant ERR-NOT-OPERATOR (err u100))
(define-constant ERR-ALREADY-JOINED (err u101))
(define-constant ERR-TOO-YOUNG (err u102))
(define-constant ERR-NOT-VERIFIED (err u103))
(define-constant ERR-NOT-PENDING (err u104))
(define-constant ERR-ALREADY-VOUCHED (err u105))
(define-constant ERR-ONE-VOUCH-PER-DAY (err u106))
(define-constant ERR-TOO-MANY-STRIKES (err u107))
(define-constant ERR-NOT-A-MEMBER (err u108))

(define-constant PENDING u1)
(define-constant VERIFIED u2)
(define-constant REVOKED u3)
(define-constant VOUCHES-NEEDED u3)
(define-constant MAX-STRIKES u3)

(define-data-var operator principal tx-sender)

(define-map members
  principal
  {
    status: uint,
    strikes: uint, ;; People this member vouched for who were later revoked
    vouched: uint, ;; Day this member last vouched for someone
    vouchers: (list 3 principal),
  }
)

(define-read-only (is-verified (account principal))
  (match (map-get? members account)
    member (is-eq (get status member) VERIFIED)
    false
  )
)

(define-read-only (is-operator (account principal))
  (is-eq account (var-get operator))
)

(define-read-only (get-member (account principal))
  (map-get? members account)
)

;; Asks to become a member
(define-public (join (is-12-or-older bool))
  (begin
    (asserts! is-12-or-older ERR-TOO-YOUNG)
    (asserts! (insert-member contract-caller PENDING) ERR-ALREADY-JOINED)
    (print { event: "joined", account: contract-caller })
    (ok true)
  )
)

;; States that you know the candidate, and that this is their only account.
;; One vouch per day slows down anyone building a ring of fake accounts
(define-public (vouch (candidate principal))
  (let (
      (from (unwrap! (map-get? members contract-caller) ERR-NOT-VERIFIED))
      (to (unwrap! (map-get? members candidate) ERR-NOT-PENDING))
      (vouchers (get vouchers to))
      (day (/ stacks-block-time u86400))
      (verified (is-eq (+ (len vouchers) u1) VOUCHES-NEEDED))
    )
    (asserts! (is-eq (get status from) VERIFIED) ERR-NOT-VERIFIED)
    (asserts! (< (get strikes from) MAX-STRIKES) ERR-TOO-MANY-STRIKES)
    (asserts! (< (get vouched from) day) ERR-ONE-VOUCH-PER-DAY)
    (asserts! (is-eq (get status to) PENDING) ERR-NOT-PENDING)
    (asserts! (is-none (index-of? vouchers contract-caller)) ERR-ALREADY-VOUCHED)
    (map-set members contract-caller (merge from { vouched: day }))
    (map-set members candidate
      (merge to {
        status: (if verified VERIFIED PENDING),
        vouchers: (unwrap! (as-max-len? (append vouchers contract-caller) u3) ERR-NOT-PENDING),
      })
    )
    (print { event: "vouched", voucher: contract-caller, candidate: candidate, verified: verified })
    (ok verified)
  )
)

;; Verifies founding members without vouches
(define-public (seed (accounts (list 50 principal)))
  (begin
    (asserts! (is-operator contract-caller) ERR-NOT-OPERATOR)
    (fold seed-one accounts (ok true))
  )
)

;; Removes a duplicate or false account, and gives a strike to everyone who vouched for it
(define-public (revoke (account principal))
  (let (
      (member (unwrap! (map-get? members account) ERR-NOT-A-MEMBER))
    )
    (asserts! (is-operator contract-caller) ERR-NOT-OPERATOR)
    (asserts! (not (is-eq (get status member) REVOKED)) ERR-NOT-A-MEMBER)
    (map-set members account (merge member { status: REVOKED }))
    (map strike (get vouchers member))
    (print { event: "revoked", account: account })
    (ok true)
  )
)

;; Hands the operator role to another account
(define-public (set-operator (account principal))
  (begin
    (asserts! (is-operator contract-caller) ERR-NOT-OPERATOR)
    (print { event: "operator", account: account })
    (ok (var-set operator account))
  )
)

(define-private (insert-member (account principal) (status uint))
  (map-insert members account { status: status, strikes: u0, vouched: u0, vouchers: (list) })
)

(define-private (seed-one (account principal) (result (response bool uint)))
  (begin
    (try! result)
    (asserts! (insert-member account VERIFIED) ERR-ALREADY-JOINED)
    (print { event: "seeded", account: account })
    (ok true)
  )
)

(define-private (strike (account principal))
  (match (map-get? members account)
    member (map-set members account (merge member { strikes: (+ (get strikes member) u1) }))
    false
  )
)
