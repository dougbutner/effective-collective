;; Sum, the Effective Collective currency.
;; A standard SIP-010 token. One SUM cannot be divided. Every verified member can claim 144 per day.

(impl-trait .sip-010-trait.sip-010-trait)

(define-constant ERR-NOT-VERIFIED (err u200))
(define-constant ERR-ALREADY-CLAIMED (err u201))
(define-constant ERR-NOT-COLLECTIVE (err u202))
(define-constant ERR-NOT-OWNER (err u203))

(define-constant SQUARE u144)
;; Days a claim keeps a member active, and the most days one claim can pay
(define-constant ACTIVE-WINDOW u30)

(define-fungible-token sum)

(define-map claimers
  principal
  {
    last: uint, ;; Day of the last claim
    missed: uint, ;; Total days spent inactive before the last claim
  }
)

;; Pays 144 SUM for each day since your last claim, up to 30 days. Also keeps your support active
(define-public (claim)
  (let (
      (day (today))
      ;; The first claim pays one day
      (claimer (default-to { last: (- day u1), missed: u0 } (map-get? claimers contract-caller)))
      (days (- day (get last claimer)))
      (paid (if (> days ACTIVE-WINDOW) ACTIVE-WINDOW days))
    )
    (asserts! (contract-call? .verify is-verified contract-caller) ERR-NOT-VERIFIED)
    (asserts! (> days u0) ERR-ALREADY-CLAIMED)
    (map-set claimers contract-caller { last: day, missed: (+ (get missed claimer) (- days paid)) })
    (ft-mint? sum (* paid SQUARE) contract-caller)
  )
)

;; Creates the SUM that projects collect
(define-public (mint (amount uint) (to principal))
  (begin
    (asserts! (is-eq contract-caller .collective) ERR-NOT-COLLECTIVE)
    (ft-mint? sum amount to)
  )
)

(define-public (burn (amount uint))
  (ft-burn? sum amount contract-caller)
)

(define-read-only (today)
  (/ stacks-block-time u86400)
)

;; Whether an account is verified and claimed within the window, and its inactive days up to today
(define-read-only (activity (account principal))
  (match (map-get? claimers account)
    claimer (let (
        (day (today))
        (end (+ (get last claimer) ACTIVE-WINDOW))
        (late (if (> day end) (- day end) u0))
      )
      {
        active: (and (is-eq late u0) (contract-call? .verify is-verified account)),
        missed: (+ (get missed claimer) late),
      }
    )
    { active: false, missed: u0 }
  )
)

;; SIP-010

(define-public (transfer (amount uint) (from principal) (to principal) (memo (optional (buff 34))))
  (begin
    (asserts! (or (is-eq from tx-sender) (is-eq from contract-caller)) ERR-NOT-OWNER)
    (try! (ft-transfer? sum amount from to))
    (match memo note (print note) 0x)
    (ok true)
  )
)

(define-read-only (get-name) (ok "Effective Collective Sum"))
(define-read-only (get-symbol) (ok "SUM"))
(define-read-only (get-decimals) (ok u0))
(define-read-only (get-balance (account principal)) (ok (ft-get-balance sum account)))
(define-read-only (get-total-supply) (ok (ft-get-supply sum)))
(define-read-only (get-token-uri) (ok none))
