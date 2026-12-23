;; Garden Fund: buys, conserves and regenerates land.
;; Holds STX and any SIP-010 token sent to it. Money leaves only through a grant that enough
;; stewards approve. To receive daily support, hand a project over to this contract.

(use-trait sip-010-trait .sip-010-trait.sip-010-trait)

(define-constant ERR-NOT-OPERATOR (err u400))
(define-constant ERR-NOT-STEWARD (err u401))
(define-constant ERR-BAD-THRESHOLD (err u402))
(define-constant ERR-DUPLICATE-STEWARD (err u403))
(define-constant ERR-ALREADY-APPROVED (err u404))
(define-constant ERR-NO-SUCH-GRANT (err u405))
(define-constant ERR-BAD-GRANT (err u406))
(define-constant ERR-WRONG-TOKEN (err u407))
(define-constant ERR-NOT-PROPOSER (err u408))

(define-data-var council { stewards: (list 20 principal), threshold: uint } { stewards: (list), threshold: u2 })
(define-data-var grant-count uint u0)

(define-map grants
  uint
  {
    to: principal,
    token: (optional principal), ;; None for STX
    amount: uint,
    approvals: (list 20 principal), ;; The first is the steward who proposed it
  }
)

(define-read-only (get-council) (var-get council))
(define-read-only (get-grant (id uint)) (map-get? grants id))

;; Chooses who approves grants, and how many approvals one needs. At least two
(define-public (set-stewards (stewards (list 20 principal)) (threshold uint))
  (begin
    (asserts! (contract-call? .verify is-operator contract-caller) ERR-NOT-OPERATOR)
    (asserts! (and (>= threshold u2) (<= threshold (len stewards))) ERR-BAD-THRESHOLD)
    (try! (fold check-unique stewards (ok (list))))
    (var-set council { stewards: stewards, threshold: threshold })
    (print { event: "stewards", stewards: stewards, threshold: threshold })
    (ok true)
  )
)

;; Proposes a payment, with your approval
(define-public (propose (to principal) (token (optional principal)) (amount uint) (purpose (string-utf8 256)))
  (let ((id (+ (var-get grant-count) u1)))
    (asserts! (is-steward contract-caller) ERR-NOT-STEWARD)
    (asserts! (and (> amount u0) (not (is-eq to current-contract))) ERR-BAD-GRANT)
    (var-set grant-count id)
    (map-set grants id { to: to, token: token, amount: amount, approvals: (list contract-caller) })
    (print {
      event: "grant", id: id, steward: contract-caller,
      to: to, token: token, amount: amount, purpose: purpose,
    })
    (ok id)
  )
)

;; Approves a token grant, and pays it when it has enough approvals
(define-public (approve (id uint) (token <sip-010-trait>))
  (let ((grant (unwrap! (map-get? grants id) ERR-NO-SUCH-GRANT)))
    (asserts! (is-eq (get token grant) (some (contract-of token))) ERR-WRONG-TOKEN)
    (if (try! (add-approval id grant))
      (as-contract? ((with-ft (contract-of token) "*" (get amount grant)))
        (try! (contract-call? token transfer (get amount grant) current-contract (get to grant) none))
      )
      (ok false)
    )
  )
)

;; Approves an STX grant, and pays it when it has enough approvals
(define-public (approve-stx (id uint))
  (let ((grant (unwrap! (map-get? grants id) ERR-NO-SUCH-GRANT)))
    (asserts! (is-none (get token grant)) ERR-WRONG-TOKEN)
    (if (try! (add-approval id grant))
      (as-contract? ((with-stx (get amount grant)))
        (try! (stx-transfer? (get amount grant) current-contract (get to grant)))
      )
      (ok false)
    )
  )
)

;; Withdraws a grant. For the steward who proposed it, or the operator
(define-public (cancel (id uint))
  (let ((grant (unwrap! (map-get? grants id) ERR-NO-SUCH-GRANT)))
    (asserts!
      (or
        (is-eq (some contract-caller) (element-at? (get approvals grant) u0))
        (contract-call? .verify is-operator contract-caller)
      )
      ERR-NOT-PROPOSER
    )
    (map-delete grants id)
    (print { event: "cancelled", id: id })
    (ok true)
  )
)

;; Adds or updates a plot of land in the public registry. The latest event for an id is its current state
(define-public (set-plot (id uint) (title (string-utf8 128)) (uri (string-ascii 256)) (square-meters uint))
  (begin
    (asserts! (contract-call? .verify is-operator contract-caller) ERR-NOT-OPERATOR)
    (print { event: "plot", id: id, title: title, uri: uri, square-meters: square-meters })
    (ok true)
  )
)

(define-private (is-steward (account principal))
  (is-some (index-of? (get stewards (var-get council)) account))
)

;; Returns whether the grant should be paid now. Approvals from stewards who have since left don't count
(define-private (add-approval
    (id uint)
    (grant {
      to: principal, token: (optional principal), amount: uint, approvals: (list 20 principal),
    })
  )
  (let (
      (current (filter is-steward (get approvals grant)))
      (paid (>= (+ (len current) u1) (get threshold (var-get council))))
    )
    (asserts! (is-steward contract-caller) ERR-NOT-STEWARD)
    (asserts! (is-none (index-of? (get approvals grant) contract-caller)) ERR-ALREADY-APPROVED)
    (if paid
      (map-delete grants id)
      (map-set grants id
        (merge grant {
          approvals: (unwrap! (as-max-len? (append (get approvals grant) contract-caller) u20) ERR-BAD-GRANT),
        })
      )
    )
    (print { event: "approved", id: id, steward: contract-caller, paid: paid })
    (ok paid)
  )
)

(define-private (check-unique
    (steward principal)
    (result (response (list 20 principal) uint))
  )
  (let ((seen (try! result)))
    (asserts! (is-none (index-of? seen steward)) ERR-DUPLICATE-STEWARD)
    (ok (unwrap! (as-max-len? (append seen steward) u20) ERR-DUPLICATE-STEWARD))
  )
)
