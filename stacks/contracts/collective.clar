;; Claimable flow funding, for projects and for the six levels of community.
;;
;; Support is stored as a weight on the recipient, never as a stream of transfers. Each
;; recipient works out what it is owed when it collects, so the cost is the same for one
;; supporter or one million, and nothing runs daily.
;;
;; A weight pays out in two ways:
;;   1. Minting: 1 weight = 1 new SUM per day (when MINTS is true)
;;   2. Pot: the deposited POT token is divided by weight
;;
;; There are two layers with the same accounting. Elective support goes to projects.
;; Social support (`social: true`) goes to areas and leaders, who pass it on to projects.

;; Choose these two before deploying
(define-constant MINTS true)
(define-constant POT .pot-token)

(define-constant ERR-CLAIM-FIRST (err u300))
(define-constant ERR-NOT-VERIFIED (err u301))
(define-constant ERR-NOT-OWNER (err u302))
(define-constant ERR-NOT-ASCENDING (err u303))
(define-constant ERR-EMPTY-WEIGHT (err u304))
(define-constant ERR-TOO-HEAVY (err u305))
(define-constant ERR-MUST-WEIGH-144 (err u306))
(define-constant ERR-NO-SUCH-RECIPIENT (err u307))
(define-constant ERR-RECIPIENT-CLOSED (err u308))
(define-constant ERR-NOTHING-TO-RESUME (err u309))
(define-constant ERR-ALREADY-PAUSED (err u310))
(define-constant ERR-ALREADY-IN-SYNC (err u311))
(define-constant ERR-NOTHING-HAS-SUPPORT (err u312))
(define-constant ERR-NOTHING-TO-COLLECT (err u313))
(define-constant ERR-AREA-NOT-OPEN (err u314))
(define-constant ERR-AREA-ALREADY-OPEN (err u315))
(define-constant ERR-ALREADY-FOUNDER (err u316))
(define-constant ERR-PARENT-MUST-BE-HIGHER (err u317))
(define-constant ERR-NOT-INSIDE-EACH-OTHER (err u318))
(define-constant ERR-NO-LIST (err u319))
(define-constant ERR-SIX-LEVELS (err u320))

;; Total weight of a full list
(define-constant SQUARE u144)
;; Fixed-point scale of the pot index, 2^32
(define-constant SCALE u4294967296)
;; Above every id
(define-constant END u340282366920938463463374607431768211455)

;; Levels: 0 community, 1 city, 2 county, 3 state, 4 nation, 5 world.
;; Weight is highest where people live
(define-constant DEFAULT-WEIGHTS (list u48 u36 u24 u18 u12 u6))
(define-constant WORLD u5)
(define-constant WORLD-ID u1)
;; Verified members needed to open an area
(define-constant FOUNDERS u4)

(define-data-var project-count uint u0)
(define-data-var node-count uint WORLD-ID)

;; What a recipient has been given and has not collected
(define-map streams
  { social: bool, id: uint }
  {
    owner: principal,
    open: bool, ;; Closed streams stop earning
    weight: uint, ;; Sum of all supporters' weights
    day: uint, ;; Last day SUM was settled
    owed: int, ;; Uncollected SUM. Below zero after late syncs, repaid by later flow
    paid: uint, ;; Pot index already settled
    pot: uint, ;; Uncollected pot tokens
  }
)

(define-map pools
  bool
  {
    total: uint, ;; Weight of all open streams
    index: uint, ;; Pot tokens per unit of weight, all time, fixed-point
  }
)

(define-map supporters
  { social: bool, member: principal }
  {
    live: bool, ;; Counted in the recipients' weights
    missed: uint, ;; Inactive days already accounted for
    shares: (list 144 { id: uint, weight: uint }),
  }
)

;; A node is anything that can receive social support: an area itself, or a leader standing in it
(define-map nodes
  uint
  {
    area: uint, ;; An area's own id, or the area a leader stands in
    parent: uint, ;; Next area up. Can skip levels, for places without a county for example
    level: uint,
    open: bool,
  }
)

;; Founders of areas that are not open yet
(define-map founders uint (list 4 principal))

;; The projects each node funds
(define-map lists uint (list 144 { id: uint, weight: uint }))

;; ---------- Projects ----------

;; Title and link are only kept in events, which cost less than storage.
;; `uri` links to the proposal, for example ipfs://
(define-public (add-project (title (string-utf8 128)) (uri (string-ascii 256)))
  (let ((id (+ (var-get project-count) u1)))
    (var-set project-count id)
    (open-stream false id contract-caller)
    (print { event: "project", id: id, owner: contract-caller, title: title, uri: uri })
    (ok id)
  )
)

;; Updates the title or link, or hands the project to a new owner
(define-public (set-project (id uint) (owner principal) (title (string-utf8 128)) (uri (string-ascii 256)))
  (begin
    (try! (change-owner false id owner))
    (print { event: "project", id: id, owner: owner, title: title, uri: uri })
    (ok true)
  )
)

;; Stops earning for good. What was already earned can still be collected
(define-public (close-project (id uint))
  (let (
      (stream (unwrap! (map-get? streams { social: false, id: id }) ERR-NO-SUCH-RECIPIENT))
      (pool (get-pool false))
    )
    (asserts! (is-eq contract-caller (get owner stream)) ERR-NOT-OWNER)
    (asserts! (get open stream) ERR-RECIPIENT-CLOSED)
    (map-set streams { social: false, id: id }
      (merge (settle stream (get index pool) (today)) { open: false })
    )
    (map-set pools false (merge pool { total: (- (get total pool) (get weight stream)) }))
    (print { event: "closed", id: id })
    (ok true)
  )
)

;; Pays a project's owner everything it is owed, elective and social. Anyone can call it
(define-public (collect (id uint))
  (let (
      (key { social: false, id: id })
      (stream (settle (unwrap! (map-get? streams key) ERR-NO-SUCH-RECIPIENT)
        (get index (get-pool false)) (today)
      ))
      (owner (get owner stream))
      (sum (if (> (get owed stream) 0) (to-uint (get owed stream)) u0))
      (pot (get pot stream))
    )
    (asserts! (or (> sum u0) (> pot u0)) ERR-NOTHING-TO-COLLECT)
    (map-set streams key (merge stream { owed: (- (get owed stream) (to-int sum)), pot: u0 }))
    (and (> sum u0) (try! (contract-call? .sum mint sum owner)))
    (and (> pot u0) (try! (as-contract? ((with-ft POT "*" pot))
      (try! (contract-call? POT transfer pot current-contract owner none))
    )))
    (print { event: "collected", id: id, sum: sum, pot: pot })
    (ok { sum: sum, pot: pot })
  )
)

;; ---------- Community ----------

;; Proposes a community, city, county, state or nation. It opens when four verified members found it
(define-public (propose-area (level uint) (parent uint) (owner principal) (title (string-utf8 128)))
  (let (
      (up (try! (get-open-node parent)))
      (id (+ (var-get node-count) u1))
    )
    (asserts! (contract-call? .verify is-verified contract-caller) ERR-NOT-VERIFIED)
    (asserts! (and (is-eq (get area up) parent) (< level (get level up))) ERR-PARENT-MUST-BE-HIGHER)
    (var-set node-count id)
    (map-set nodes id { area: id, parent: parent, level: level, open: false })
    (map-set founders id (list contract-caller))
    (open-stream true id owner)
    (print { event: "area", id: id, parent: parent, level: level, owner: owner, title: title })
    (ok id)
  )
)

;; Joins as a founder of a proposed area
(define-public (found-area (id uint))
  (let (
      (node (unwrap! (map-get? nodes id) ERR-AREA-NOT-OPEN))
      (list-before (unwrap! (map-get? founders id) ERR-AREA-ALREADY-OPEN))
      (list-after (unwrap! (as-max-len? (append list-before contract-caller) u4) ERR-AREA-ALREADY-OPEN))
      (opens (is-eq (len list-after) FOUNDERS))
    )
    (asserts! (contract-call? .verify is-verified contract-caller) ERR-NOT-VERIFIED)
    (asserts! (is-none (index-of? list-before contract-caller)) ERR-ALREADY-FOUNDER)
    (if opens
      (begin
        (map-set nodes id (merge node { open: true }))
        (map-delete founders id)
      )
      (map-set founders id list-after)
    )
    (print { event: "founder", id: id, founder: contract-caller, opens: opens })
    (ok opens)
  )
)

;; Stands as a leader in an area
(define-public (add-leader (area uint))
  (let (
      (up (try! (get-open-node area)))
      (id (+ (var-get node-count) u1))
    )
    (asserts! (contract-call? .verify is-verified contract-caller) ERR-NOT-VERIFIED)
    (asserts! (is-eq (get area up) area) ERR-AREA-NOT-OPEN)
    (var-set node-count id)
    (map-set nodes id up)
    (open-stream true id contract-caller)
    (print { event: "leader", id: id, area: area, leader: contract-caller })
    (ok id)
  )
)

;; Hands an area or leader over, for example to newly elected leaders
(define-public (set-owner (id uint) (owner principal))
  (begin
    (try! (change-owner true id owner))
    (print { event: "owner", id: id, owner: owner })
    (ok true)
  )
)

;; Publishes the projects a node funds, with weights that add up to 144.
;; Anyone can call `route` before a change, so earlier support follows the earlier list
(define-public (set-list (id uint) (shares (list 144 { id: uint, weight: uint })))
  (begin
    (asserts!
      (is-eq contract-caller
        (get owner (unwrap! (map-get? streams { social: true, id: id }) ERR-NO-SUCH-RECIPIENT))
      )
      ERR-NOT-OWNER
    )
    (asserts! (is-eq (try! (weigh shares)) SQUARE) ERR-MUST-WEIGH-144)
    (map-set lists id shares)
    (print { event: "list", id: id, shares: shares })
    (ok true)
  )
)

;; Passes everything a node received on to its projects. Anyone can call it.
;; Only whole multiples of 144 move and the rest waits, so nothing is lost to rounding
(define-public (route (id uint))
  (let (
      (key { social: true, id: id })
      (shares (unwrap! (map-get? lists id) ERR-NO-LIST))
      (stream (settle (unwrap! (map-get? streams key) ERR-NO-SUCH-RECIPIENT)
        (get index (get-pool true)) (today)
      ))
      (sum (if (> (get owed stream) 0) (/ (to-uint (get owed stream)) SQUARE) u0))
      (pot (/ (get pot stream) SQUARE))
    )
    (asserts! (or (> sum u0) (> pot u0)) ERR-NOTHING-TO-COLLECT)
    (map-set streams key
      (merge stream {
        owed: (- (get owed stream) (to-int (* sum SQUARE))),
        pot: (- (get pot stream) (* pot SQUARE)),
      })
    )
    (try! (fold credit shares (ok { sum: sum, pot: pot })))
    (print { event: "routed", id: id, sum: (* sum SQUARE), pot: (* pot SQUARE) })
    (ok true)
  )
)

;; ---------- Support ----------

;; Sets your elective list: up to 144 weight in total, each unit worth 1 SUM per day.
;; Sorted by id, without repeats. An empty list withdraws all support
(define-public (support-projects (shares (list 144 { id: uint, weight: uint })))
  (begin
    (asserts! (<= (try! (weigh shares)) SQUARE) ERR-TOO-HEAVY)
    (set-support false contract-caller shares)
  )
)

;; Sets where your social support goes: one id per level, community first and world last.
;; 0 skips a level, and its weight goes up to the next level that is set, in the end to the world.
;; `weights` adds up to 144, one per level, or is empty for the default 48, 36, 24, 18, 12, 6
(define-public (support-community (ids (list 6 uint)) (weights (list 6 uint)))
  (let ((chosen (if (is-eq (len weights) u0) DEFAULT-WEIGHTS weights)))
    (asserts! (and (is-eq (len ids) u6) (is-eq (len chosen) u6)) ERR-SIX-LEVELS)
    (asserts! (is-eq (fold + chosen u0) SQUARE) ERR-MUST-WEIGH-144)
    (set-support true contract-caller
      (get shares (try! (fold place-level chosen
        (ok { ids: ids, level: u0, carry: u0, up: u0, shares: (list) })
      )))
    )
  )
)

;; Restarts your saved list after a pause
(define-public (resume (social bool))
  (let ((saved (unwrap! (map-get? supporters { social: social, member: contract-caller }) ERR-NOTHING-TO-RESUME)))
    (asserts! (not (get live saved)) ERR-NOTHING-TO-RESUME)
    (set-support social contract-caller (get shares saved))
  )
)

;; Takes back what flowed while a member was inactive, and pauses them if they still are.
;; Anyone can call this. Being late loses nothing, the exact days are deducted
(define-public (sync (social bool) (member principal))
  (let (
      (key { social: social, member: member })
      (saved (unwrap! (map-get? supporters key) ERR-ALREADY-PAUSED))
      (now (contract-call? .sum activity member))
      (missed (- (get missed now) (get missed saved)))
      (shares (get shares saved))
    )
    (asserts! (get live saved) ERR-ALREADY-PAUSED)
    (asserts! (or (not (get active now)) (> missed u0)) ERR-ALREADY-IN-SYNC)
    (try! (retarget social shares (if (get active now) shares (list)) missed))
    (map-set supporters key { live: (get active now), missed: (get missed now), shares: shares })
    (print { event: "synced", social: social, member: member, live: (get active now) })
    (ok true)
  )
)

;; Divides pot tokens between all recipients of a layer, by weight
(define-public (fund (social bool) (amount uint))
  (let ((pool (get-pool social)))
    (asserts! (> (get total pool) u0) ERR-NOTHING-HAS-SUPPORT)
    (try! (contract-call? POT transfer amount tx-sender current-contract none))
    (map-set pools social
      (merge pool { index: (+ (get index pool) (/ (* amount SCALE) (get total pool))) })
    )
    (print { event: "funded", social: social, from: tx-sender, amount: amount })
    (ok true)
  )
)

;; ---------- Reading ----------

;; What a recipient could collect or pass on right now, with its weight and owner
(define-read-only (get-stream (social bool) (id uint))
  (match (map-get? streams { social: social, id: id })
    stream (some (settle stream (get index (get-pool social)) (today)))
    none
  )
)

(define-read-only (get-support (social bool) (member principal))
  (map-get? supporters { social: social, member: member })
)

(define-read-only (get-node (id uint)) (map-get? nodes id))
(define-read-only (get-list (id uint)) (map-get? lists id))
(define-read-only (get-pool (social bool))
  (default-to { total: u0, index: u0 } (map-get? pools social))
)

;; ---------- Accounting ----------

(define-private (today)
  (/ stacks-block-time u86400)
)

(define-private (open-stream (social bool) (id uint) (owner principal))
  (map-set streams { social: social, id: id } {
    owner: owner,
    open: true,
    weight: u0,
    day: (today),
    owed: 0,
    paid: (get index (get-pool social)),
    pot: u0,
  })
)

(define-private (change-owner (social bool) (id uint) (owner principal))
  (let (
      (key { social: social, id: id })
      (stream (unwrap! (map-get? streams key) ERR-NO-SUCH-RECIPIENT))
    )
    (asserts! (is-eq contract-caller (get owner stream)) ERR-NOT-OWNER)
    (ok (map-set streams key (merge stream { owner: owner })))
  )
)

;; Brings a stream up to date, without saving it
(define-private (settle
    (stream {
      owner: principal, open: bool, weight: uint, day: uint, owed: int, paid: uint, pot: uint,
    })
    (index uint)
    (day uint)
  )
  (if (get open stream)
    (merge stream {
      day: day,
      owed: (if MINTS
        (+ (get owed stream) (to-int (* (get weight stream) (- day (get day stream)))))
        (get owed stream)
      ),
      paid: index,
      pot: (+ (get pot stream) (/ (* (- index (get paid stream)) (get weight stream)) SCALE)),
    })
    stream
  )
)

;; Checks that a list is sorted and has no empty lines, and returns its total weight
(define-private (weigh (shares (list 144 { id: uint, weight: uint })))
  (ok (get total (try! (fold weigh-line shares (ok { last: u0, total: u0 })))))
)

(define-private (weigh-line
    (share { id: uint, weight: uint })
    (result (response { last: uint, total: uint } uint))
  )
  (let ((at (try! result)))
    (asserts! (> (get id share) (get last at)) ERR-NOT-ASCENDING)
    (asserts! (> (get weight share) u0) ERR-EMPTY-WEIGHT)
    (ok { last: (get id share), total: (+ (get total at) (get weight share)) })
  )
)

;; Replaces a member's list
(define-private (set-support (social bool) (member principal) (next (list 144 { id: uint, weight: uint })))
  (let (
      (key { social: social, member: member })
      (now (contract-call? .sum activity member))
      (missed (get missed now))
    )
    (asserts! (get active now) ERR-CLAIM-FIRST)
    (try! (match (map-get? supporters key)
      saved (if (get live saved)
        (retarget social (get shares saved) next (- missed (get missed saved)))
        (retarget social (list) next u0)
      )
      (retarget social (list) next u0)
    ))
    (map-set supporters key { live: true, missed: missed, shares: next })
    (print { event: "support", social: social, member: member, shares: next })
    (ok true)
  )
)

;; Moves a supporter from one list to another. Both are sorted, so one pass finds the
;; differences, and unchanged lines are never loaded.
;; `missed`: days the supporter was inactive while still counted, taken back from each recipient
(define-private (retarget
    (social bool)
    (before (list 144 { id: uint, weight: uint }))
    (next (list 144 { id: uint, weight: uint }))
    (missed uint)
  )
  (let (
      (pool (get-pool social))
      (total (get total (try! (fold retarget-line (concat before next)
        (ok {
          social: social, before: before, next: next, missed: missed,
          b: u0, n: u0, total: (get total pool), index: (get index pool), day: (today),
        })
      ))))
    )
    (ok (or (is-eq total (get total pool)) (map-set pools social (merge pool { total: total }))))
  )
)

;; One step of that pass. The list it runs over only sets the number of steps
(define-private (retarget-line
    (step { id: uint, weight: uint })
    (result (response {
      social: bool,
      before: (list 144 { id: uint, weight: uint }),
      next: (list 144 { id: uint, weight: uint }),
      missed: uint, b: uint, n: uint, total: uint, index: uint, day: uint,
    } uint))
  )
  (let (
      (at (try! result))
      (b (default-to { id: END, weight: u0 } (element-at? (get before at) (get b at))))
      (n (default-to { id: END, weight: u0 } (element-at? (get next at) (get n at))))
      (id (if (< (get id b) (get id n)) (get id b) (get id n)))
      (weight-b (if (is-eq id (get id b)) (get weight b) u0))
      (weight-n (if (is-eq id (get id n)) (get weight n) u0))
      (moved (merge at {
        b: (if (is-eq id (get id b)) (+ (get b at) u1) (get b at)),
        n: (if (is-eq id (get id n)) (+ (get n at) u1) (get n at)),
      }))
    )
    (if (or (is-eq id END) (and (is-eq weight-b weight-n) (is-eq (get missed at) u0)))
      (ok moved)
      (let (
          (key { social: (get social at), id: id })
          (stream (unwrap! (map-get? streams key) ERR-NO-SUCH-RECIPIENT))
          (settled (settle stream (get index at) (get day at)))
          (weight (- (+ (get weight stream) weight-n) weight-b))
        )
        (asserts! (or (get open stream) (<= weight-n weight-b)) ERR-RECIPIENT-CLOSED)
        (map-set streams key
          (merge settled {
            weight: weight,
            owed: (if (and MINTS (get open stream))
              (- (get owed settled) (to-int (* (get missed at) weight-b)))
              (get owed settled)
            ),
          })
        )
        (ok (if (get open stream)
          (merge moved { total: (- (+ (get total at) weight-n) weight-b) })
          moved
        ))
      )
    )
  )
)

;; Records social funds passed on by an area or leader: `sum` and `pot` per unit of weight
(define-private (credit
    (share { id: uint, weight: uint })
    (result (response { sum: uint, pot: uint } uint))
  )
  (let (
      (unit (try! result))
      (key { social: false, id: (get id share) })
      (stream (unwrap! (map-get? streams key) ERR-NO-SUCH-RECIPIENT))
    )
    (asserts! (get open stream) ERR-RECIPIENT-CLOSED)
    (map-set streams key
      (merge stream {
        owed: (+ (get owed stream) (to-int (* (get sum unit) (get weight share)))),
        pot: (+ (get pot stream) (* (get pot unit) (get weight share))),
      })
    )
    (ok unit)
  )
)

;; ---------- Levels ----------

(define-private (get-open-node (id uint))
  (let ((node (unwrap! (map-get? nodes id) ERR-AREA-NOT-OPEN)))
    (asserts! (get open node) ERR-AREA-NOT-OPEN)
    (ok node)
  )
)

;; Adds one level to a social list, or carries its weight up when it is skipped.
;; `up`: the area directly above the last one chosen, 0 before the first
(define-private (place-level
    (weight uint)
    (result (response {
      ids: (list 6 uint), level: uint, carry: uint, up: uint,
      shares: (list 6 { id: uint, weight: uint }),
    } uint))
  )
  (let (
      (at (try! result))
      (level (get level at))
      (carry (+ (get carry at) weight))
      (choice (default-to u0 (element-at? (get ids at) level)))
      (id (if (and (is-eq choice u0) (is-eq level WORLD)) WORLD-ID choice))
      (moved (merge at { level: (+ level u1), carry: carry }))
    )
    (if (is-eq id u0)
      (ok moved)
      (let ((node (try! (get-open-node id))))
        (asserts! (is-eq (get level node) level) ERR-NOT-INSIDE-EACH-OTHER)
        ;; Areas must contain each other, so nobody supports two cities at once.
        ;; Everything is inside the world
        (asserts!
          (or
            (is-eq (get up at) u0)
            (is-eq (get area node) WORLD-ID)
            (is-eq (get area node) (get up (fold climb LADDER { up: (get up at), level: level })))
          )
          ERR-NOT-INSIDE-EACH-OTHER
        )
        (ok (merge moved {
          carry: u0,
          up: (get parent node),
          shares: (if (is-eq carry u0)
            (get shares at)
            (insert-share (get shares at) { id: id, weight: carry })
          ),
        }))
      )
    )
  )
)

;; Goes up from an area until it reaches a level. Only areas that were skipped are loaded
(define-constant LADDER (list u0 u1 u2 u3))
(define-private (climb (step uint) (at { up: uint, level: uint }))
  (match (map-get? nodes (get up at))
    node (if (< (get level node) (get level at)) (merge at { up: (get parent node) }) at)
    at
  )
)

;; Lists are stored by id
(define-private (insert-share
    (shares (list 6 { id: uint, weight: uint }))
    (share { id: uint, weight: uint })
  )
  (let ((spot (get spot (fold count-below shares { id: (get id share), spot: u0 }))))
    (unwrap-panic (as-max-len?
      (concat
        (append (default-to (list) (slice? shares u0 spot)) share)
        (default-to (list) (slice? shares spot (len shares)))
      )
      u6
    ))
  )
)

(define-private (count-below (share { id: uint, weight: uint }) (at { id: uint, spot: uint }))
  (if (< (get id share) (get id at)) (merge at { spot: (+ (get spot at) u1) }) at)
)

;; The world is open from the start. Whoever deploys keeps its list, until `set-owner`
(map-set nodes WORLD-ID { area: WORLD-ID, parent: u0, level: WORLD, open: true })
(open-stream true WORLD-ID tx-sender)
