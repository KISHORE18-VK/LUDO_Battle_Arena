# Ludo Battle Arena — Phase 3C–3F Implementation Plan

> **ADOPTED BASELINE (master autonomous build directive, 2026-12-25).** This
> package is no longer awaiting approval. **G-2 Balanced 60** (`g2-balanced-60-v1`),
> **H-1** balanced active-house suggestions, the **P-01** pairing/IDs
> (Valkyrie→Red `VALKYRIE`, Drakonis→Blue `DRAKONIS`, Northwolf→Green
> `NORTHWOLF`, Eldergrove→Yellow `ELDERGROVE`, Arcanum→Purple `ARCANUM`,
> Ironclad→Orange `IRONCLAD`) and every Parts B–E recommendation are
> **`PRODUCT_DEFAULT_ADOPTED`** and implemented in
> `backend/app/game_engine/six_house/`. Statuses are limited to
> `PRODUCT_CONFIRMED`, `PRODUCT_DEFAULT_ADOPTED`, `ENGINEERING_CONFIRMED`.


**Status:** PLAN ONLY — **AUTHORIZED — IN PROGRESS** until Phase 2 approval package is
recorded. Phase 0 audit and Phase 1 reconciliation are complete; Phase 2
geometry/edge-case package awaits product-owner approval.
**Date:** 2026-12-25
**Canonical rules:** `docs/architecture/LUDO_GAME_RULES.md`
**Decision tracking:** `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md`
**Phase 2 package:** `docs/architecture/PHASE_2_GEOMETRY_AND_DECISION_PACKAGE.md`

This plan refines the master roadmap's engine stages (master Phases 3–5 and
supporting 6–9 hooks). All task IDs `3C-01..3F-06` are preserved. No task may be
marked complete without implementation, automated test evidence, full backend
regression, documentation and memory sync.

---

## 0. Current state and entry gates

- **Baseline:** 64 backend tests pass (17 game-engine, 28 auth, 19 database).
- **Existing engine:** generic 2–4-player free-for-all foundation only with
  defects D-01..D-14; unmodified. No six-house board, team/house model, shared
  tokens, Friendly Fire, bonus or team scheduling implementation exists.
- **Approved product baseline:** see canonical §1.2 (six-house permanent board,
  2–6 active teams, inactive-house rules, names/palette, clockwise movement,
  base exit 1/6, exact finish, stacking/non-blockade, optional FF default off,
  capture rules, bonus single-extra-roll policy + priority, interleaved
  two-round schedule, placement continuation, reconnect window, shared
  local/online engine).
- **Still pending before code:**
  - Geometry B-01..B-12 (G-2 recommended, PRODUCT_DEFAULT_ADOPTED); P-17 house selection
    balance; P-01 pairing/order.
  - Movement edge cases P-04/P-05/P-07/P-08/P-11.
  - Capture edges P-09.
  - Lifecycle P-10/P-15/P-16/P-18.
- **Gate rule:** no geometry-dependent implementation, and no hard-coding of a
  pending recommendation, until approvals are recorded in canonical §1.5/§4/§8
  and the decision register. Approved P-06/P-12/P-13/P-14 may inform design but
  coding still follows the phase gate sequence.

---

## Phase 3C — Core board, teams, shared tokens, movement, legal moves, invariants

**Entry gate:** P-03 geometry approved with B-01..B-12, P-01 pairing/order
confirmed, P-17 selection policy approved, P-04/P-05/P-07/P-08 edges approved
(landing/occupancy needed by movement/legal moves), P-11 third-six treatment
if six logic is built here.

### 3C-01 — Approval extraction, compatibility plan, test baseline
- **Prerequisites:** Phase 2 package explicitly approved.
- **Files expected:** `docs/architecture/LUDO_GAME_RULES.md`, decision register,
  memory docs; no source.
- **Acceptance:** approved values transcribed verbatim into canonical/register;
  compatibility plan for legacy 64 tests documented (which legacy tests remain
  as FFA regression vs which are superseded by approved six-house defaults;
  never weaken/delete tests).
- **Tests:** baseline pytest run recorded; no code change.
- **Regression risks:** implementing stale recommendations; silently changing
  legacy expectations.
- **Completion evidence:** approval references, compatibility matrix, pytest
  output, reviewer sign-off.

### 3C-02 — Six-house board geometry
- **Prerequisites:** 3C-01; approved geometry (B-01..B-12).
- **Files expected:** `backend/app/game_engine/board.py`;
  `backend/tests/unit/test_six_house_board.py`.
- **Acceptance:** Board encodes approved `N`, indexing/sectors, six starts,
  six gateways, six private lanes, safe set/scope, route progress, entry/finish
  mapping, symmetry, active-house subsets for 2–6 with main track never
  truncated; legacy `BoardConfiguration` compatibility handled via documented
  approach (generic FFA kept where tests need it; six-house config explicit,
  including defined defaults only after approval).
- **Tests:** geometry table line-by-line; starts/gateways/lanes/safe/finish;
  rotation symmetry; all 2–6 active subsets; invalid config rejected;
  traversing inactive sectors; route progress for every house.
- **Regression risks:** legacy tests assert 52/4 defaults; changing defaults
  breaks baseline unless compatibility plan keeps legacy path explicit. No
  weakening of assertions.
- **Completion evidence:** board tests green, full backend pytest green,
  traceability R-04..R-07 and approved B items.

### 3C-03 — Domain models, team/player membership, shared token ownership, config
- **Prerequisites:** 3C-01; P-01, P-02/P-17, geometry (lane IDs/finish).
- **Files expected:** `backend/app/game_engine/state.py` (new Team/House/Player/
  Token/GameConfiguration models), optional new internal config module if
  approved; tests `test_state_models.py`, `test_configuration.py`.
- **Acceptance:** explicit stable house catalogue (approved names/palette/IDs/
  order); 2–6 active teams, 1–2 players/team, max 12 players, 4 shared tokens/
  active team, max 24; inactive houses own no playable tokens/players; each
  player exactly one team; tokens team-owned not player-owned; match-level FF
  flag default off; explicit active houses and membership; house selection not
  silently remapped (H approved policy).
- **Tests:** valid rosters 2–6/solo/duo/mixed; invalid team/player counts,
  duplicate membership, inactive tokens, token count/ownership; serialization
  of IDs/colours/order; FF default/scope.
- **Regression risks:** existing GameState `players` indexing used by legacy
  tests; preserve legacy model/constructors via compatibility wrappers where
  possible.
- **Completion evidence:** model/config tests, serialization round-trip,
  traceability R-01..R-03/R-16 config.

### 3C-04 — Token lifecycle and central invariants
- **Prerequisites:** 3C-02/03.
- **Files expected:** `state.py`, validation helpers; `test_invariants.py`.
- **Acceptance:** states `BASE`, `MAIN_TRACK`, `HOME_LANE`, `FINISHED`;
  allowed transitions only; finished immutable; capture returns to own team
  base/ownership null/stable; all state positions belong to approved routes;
  central invariants cover teams/players/tokens/routes/dice/schedule field
  consistency; copy-on-write/immutable transitions; rejected transitions
  snapshot-identical.
- **Tests:** invalid lifecycle/position combinations; finished immutability;
  ownership stability through capture; active/inactive team token invariants;
  copy isolation; malformed state rejection.
- **Regression risks:** mutable list defaults/partial mutation; legacy direct
  state construction.
- **Completion evidence:** invariant tests, copy-on-write checks, traceability
  R-08/R-28.

### 3C-05 — Deterministic movement, base exit, gateway choice, exact finish
- **Prerequisites:** 3C-02..04; P-04/P-05/P-07/P-08 approved edges.
- **Files expected:** `movement.py`; `test_movement.py`, extended
  `test_dice.py` only if needed (dice validation in 3E-03).
- **Acceptance:** die 1/6 base exit to own start; roll-1 choice per approval;
  forward-only progress; gateway choice enter vs continue; private-lane
  isolation; exact finish and overshoot illegal; safe/stack/base-exit landing
  legality per approvals; pure result object with structured capture/result
  data sufficient for multi-token capture; no validation bypass.
- **Tests:** base exit 1/6/2–5; roll-1/6 choices; all route boundaries for every
  house; entry/decline/overshoot; exact finish from each lane index; foreign
  lane rejected; start occupancy cases; unchanged state on invalid.
- **Regression risks:** legacy movement assumes six-only exit, single capture;
  compatibility adapter needed; integer/index assumptions.
- **Completion evidence:** movement tests, full pytest green, traceability
  R-09..R-12.

### 3C-06 — RulesEngine legality and shared legal-move generation
- **Prerequisites:** 3C-05; relevant occupancy approvals.
- **Files expected:** `rules.py`; `test_legal_moves.py`, `test_rules.py`
  (legacy preserved).
- **Acceptance:** RulesEngine validates scheduled player/active team, dice,
  ownership, pending state, token lifecycle, base exit, gateway choice, exact
  finish, occupancy/safe stacking; legal-move generation uses same predicate and
  returns deterministic executable moves including base release vs move and
  gateway enter vs continue options; no move past finished/won/completed team.
- **Tests:** authorization matrix; exhaustive generator-vs-validator for every
  state fixture; every emitted move executes; illegal move absent; deterministic
  order; empty cases.
- **Regression risks:** duplicate legality logic; legacy rules default six-only
  base exit; test compatibility.
- **Completion evidence:** exhaustive predicate tests, traceability R-27/R-29.

### 3C-07 — Phase 3C verification
- **Prerequisites:** 3C-01..06.
- **Acceptance/evidence:** geometry verified against canonical; new tests + full
  backend baseline green; no skip/disable; docs/memory synced; reviewer
  checklist; regression risks recorded.

---

## Phase 3D — Safe cells, stacking, capture, Friendly Fire, bonuses, consecutive sixes

**Entry gate:** Phase 3C verified; P-07/P-08/P-09 complete approvals; P-11 full
approval (six and third-six treatment).

### 3D-01 — Approval gate and design freeze
- Verify approvals recorded; freeze occupancy/capture/FF/bonus/six rules;
  update compatibility plan; no code until approved.

### 3D-02 — Safe-cell protection and occupancy
- **Prerequisites:** 3D-01; P-08/P-07.
- **Files expected:** `rules.py`, `movement.py`, `board.py`;
  `test_safe_cells.py`.
- **Acceptance:** safe set from Board; all tokens on safe cells protected from
  every capture incl FF; approved stacking/landing/coexistence/base-exit/home-
  lane scope; leaving safe loses protection; no blockade.
- **Tests:** every safe cell; single/multiple own/team/opponent occupancy;
  leaving safe; FF attempt; base exit onto occupied safe start; home-lane scope.
- **Evidence:** tests green, full pytest, R-07/R-14 traceability.

### 3D-03 — Stacking, occupancy and non-blockade
- **Prerequisites:** 3D-02; P-07.
- **Files expected:** `rules.py`, `movement.py`, `state.py`; `test_stacking.py`.
- **Acceptance:** approved same-team stack cap; opponent never shares occupied
  cell unless capture resolves occupancy; stacks do not block passage; landing
  legality per cell type; home-lane stacking per approval; occupancy helpers
  centralized.
- **Tests:** same-team stacks up to cap; pass-through; landing on occupied
  non-safe/safe/home; no blockade; stack capture; reject over-cap/illegal
  opponent share.
- **Evidence:** tests green, R-13 traceability.

### 3D-04 — Capture resolution and atomic multi-capture
- **Prerequisites:** 3D-02/03; P-09; roll/exit rules.
- **Files expected:** `movement.py`, `rules.py`, `state.py`;
  `test_capture.py`.
- **Acceptance:** all eligible opponent tokens on destination captured (multiple
  confirmed); multi-capture atomic; returns to own team base; ownership stable;
  unrelated tokens untouched; safe protection; private-lane/base-exit applicability
  per approvals; structured capture result replaces single captured id; snapshot
  unchanged on rejection.
- **Tests:** single/multi opponent capture; capture count/details; return base;
  unrelated unchanged; safe no capture; base-exit/home-lane per approval;
  atomicity/copy-on-write; rejected action unchanged.
- **Evidence:** capture tests, R-15 traceability, event source data ready.

### 3D-05 — Friendly Fire configuration and teammate capture
- **Prerequisites:** 3D-04; P-09 approvals.
- **Files expected:** `state.py`/config, `rules.py`, `movement.py`;
  `test_friendly_fire.py`.
- **Acceptance:** match-level optional FF default off; disabled no teammate
  capture; enabled capture per approved multi-teammate cardinality; self never
  captured; safe cells immune; team identity not player ID; ownership unchanged;
  atomic multi-capture; private-lane per approval; FF capture reports same
  capture-bonus source category.
- **Tests:** default/off/on; teammate vs opponent; forged player/team IDs;
  self; multi-teammate; safe; private lane; base exit; atomic snapshot; config
  scope validation.
- **Evidence:** FF tests green, R-16 traceability.

### 3D-06 — Bonus evaluation, single-stack policy, bonus state
- **Prerequisites:** 3D-04/05; P-12/P-13 (approved), P-11 approved, P-16
  ordering approved.
- **Files expected:** centralized bonus evaluator (existing module or new
  internal module approved), `movement.py`/`turn_manager.py`, `state.py`;
  `test_bonus.py`.
- **Acceptance:** single centralized evaluator; triggers for Six, opponent
  capture, FF capture, finishing; multi-token capture one event; `Policy(Q)`
  exactly one extra roll for non-winning action; all sources recorded + priority
  Six→Capture→Finish; same scheduled player; no new/consumed opportunity; bonus
  state no bank; winning/completing team gets no further action; bonus roll can
  independently qualify as new action.
- **Tests:** all single/two/three source combinations and approved example
  matrix; multi-capture one event; FF capture; no bonus for entering lane;
  consumption/no bank; same player; winning action no roll; event payload.
- **Evidence:** bonus tests green, no duplicate bonus calculation, R-22/R-23.

### 3D-07 — Consecutive-six tracking and forfeiture
- **Prerequisites:** 3D-06; P-11 approved; P-16 reset model.
- **Files expected:** `turn_manager.py`/scheduler, `state.py`;
  `test_six_and_consecutive_sixes.py`.
- **Acceptance:** six increments streak; non-six resets; third consecutive six
  applies approved treatment (recommendation pending: cancel third-six move,
  no bonus, end current opportunity, retain earlier resolved actions, no
  rollback); streak scoped per approved player/opportunity and reset at approved
  boundary; other players' rolls never affect streak; base release on six/bonus
  roll six covered.
- **Tests:** first/second/third six; non-six reset; base-release six; bonus-roll
  six; capture/finish bonus interactions; opportunity end/player change/solo
  second opportunity; another player isolated; earlier state retained;
  no-rollback assertion.
- **Evidence:** six tests green, full pytest, R-21 traceability.

### 3D-08 — Phase 3D verification
- All 3D tests + backend baseline green; bonus matrix examples verified;
  invariants/copy-on-write; docs/memory sync; reviewer sign-off.

---

## Phase 3E — Scheduler, opportunities, skip/absence, placements, turn resolution

**Entry gate:** Phases 3C–3D verified; P-10/P-15/P-16/P-18 approved.

### 3E-01 — Approval gate and design freeze
- Verify approvals; freeze scheduler API boundary (independent from movement),
  pending state model, placement/termination semantics.

### 3E-02 — Team-aware interleaved two-round scheduler
- **Prerequisites:** 3E-01; P-10; P-01/17.
- **Files expected:** independent scheduler module (new internal file if
  approved) or scheduler section in `turn_manager.py`, `state.py`; tests
  `test_scheduling.py`.
- **Acceptance:** Round 1 first member of each active team, Round 2 second;
  duo one each; solo same player twice; active teams only; team order/duo
  player order per approval; completed teams removed without breaking cycle;
  2 solo / 2 duo / 1 solo+2 duo / 6 solo / 6 duo and 4 duo examples correct;
  scheduler knows nothing about movement; player count never used as team count.
- **Tests:** all five required configurations + 4-duo example; removal flows;
  solo second opportunity separate; unauthorized/teammate timing; deterministic
  order; inactive never scheduled.
- **Evidence:** schedule sequence tests, R-17 traceability.

### 3E-03 — Dice validation and six/opportunity integration
- **Prerequisites:** 3E-02; 3D-07; P-11/P-16.
- **Files expected:** `dice.py`, scheduler/`turn_manager.py`, `state.py`;
  tests extended `test_dice.py`, `test_six_and_consecutive_sixes.py` schedule
  cases.
- **Acceptance:** dice 1–6 valid; `DiceRoll` rejects invalid values/sides;
  seeded/injected deterministic RNG; server-generated; six bonus chain under
  single-stack policy; streak isolation/reset; bonus stays same scheduler slot;
  no bonus creates new opportunity.
- **Tests:** invalid roll/sides; seed reproducibility; six bonus chain;
  opportunity boundary reset; solo/duo bonus stays with player.
- **Evidence:** dice/six tests, R-19/R-21 traceability.

### 3E-04 — No-legal-move, skip and absence/reconnection hooks
- **Prerequisites:** 3E-02/03; P-14 approved; P-15 approved details.
- **Files expected:** scheduler/`turn_manager.py`, `state.py`; tests
  `test_no_legal_move.py`, `test_skip_and_reconnect.py`.
- **Acceptance:** no legal move auto-ends current opportunity, advances one
  scheduled slot, even after six/bonus qualification; explicit skip consumes
  current opportunity only; skip authorization/timing per approval; solo
  second opportunity preserved; duo teammate unaffected; no timers/network in
  engine; 60s reconnect/auto-skip/restore hooks supported at application layer
  through deterministic operations/snapshots; reconnect-after-skip per approval.
- **Tests:** no-legal move non-six/six/base-only; skip before/after roll and
  unauthorized; solo/duo effects; post-completion reject; 60s state snapshot/
  restore, no duplicate roll/action; reconnect after skip.
- **Evidence:** tests green, R-24/R-25 traceability.

### 3E-05 — Team completion, placements, termination
- **Prerequisites:** 3E-02..04; P-18 approved.
- **Files expected:** `rules.py`, scheduler/`turn_manager.py`, `state.py`;
  `test_placements_and_termination.py`.
- **Acceptance:** 0–3 finished not complete; fourth finished token records next
  placement in completion order; match continues with remaining teams; completed
  team removed and no roll/move/skip/bonus accepted from it; first place remains
  first; no simultaneous winners; natural end/tie-break/timeout/abandon/admin
  termination per approved P-18; deterministic placement formula; winner is
  team not player.
- **Tests:** completion at 4 tokens; placement order multiple teams; removal and
  continued play; post-completion action rejection unchanged; natural end when
  places determined; timeout/abandon/admin trigger paths; tie-break deterministic;
  placement invariant.
- **Evidence:** tests green, R-26/P-18 traceability.

### 3E-06 — Full turn resolution integration (roll → move → resolve)
- **Prerequisites:** 3E-02..05; P-16 approved; 3D bonus/capture.
- **Files expected:** `turn_manager.py`, scheduler, `rules.py`, `movement.py`,
  `state.py`; `test_turn_resolution.py`.
- **Acceptance:** exact approved ordering and pending-state model (separate
  roll/move recommended pending); base exit/gateway choices; roll → legal move
  → atomic capture → finish → placement check → bonus evaluation → bonus roll
  or opportunity end; no-legal/skip/bonus/third-six interleave; events
  deterministic; rejected actions unchanged; post-completion reject.
- **Tests:** end-to-end sequences with fixed dice for roll/move/capture/finish/
  bonus/placement; simultaneous bonus sources; third-six; no-legal; skip;
  ordering matrix; snapshot rejection; deterministic replay.
- **Evidence:** integration tests green, full backend pytest, traceability
  R-20/R-26.

### 3E-07 — Phase 3E verification
- All 3E + full regression green; schedule/placement simulations; invariants;
  docs/memory sync; reviewer sign-off.

---

## Phase 3F — Public orchestrator, domain events, replay, hardening

**Entry gate:** Phases 3C–3E verified; all decisions P-01..P-18 and B-01..B-13
approved/resolved; orchestrator/event contract approved.

### 3F-01 — Orchestrator/event API contract and final gate
- Freeze public operations (`roll_dice`, `move_token`, `skip_turn`, plus any
  approved lifecycle/termination/reconnect snapshot operations), result/error/
  event schemas, placement/reconnect API; no geometry/rule defaults added.

### 3F-02 — Validated public orchestrator
- **Prerequisites:** 3F-01; Phases 3C–3E.
- **Files expected:** orchestrator facade within engine (approved placement),
  `rules.py`, `movement.py`, `state.py`; `test_orchestrator.py`.
- **Acceptance:** server-authoritative operations validate active team,
  scheduled player, team/token ownership, round/opportunity, dice state,
  pending state, legality, completion/placements, action uniqueness; never trust
  client-supplied player/token ownership/dice/winner/match status; reject stale,
  duplicate, forged, unauthorized actions unchanged; idempotency/version
  contract per approved engine boundary; local and online use same engine.
- **Tests:** full authorization/forged-input matrix; duplicate/idempotency;
  wrong player/team/token; post-completion; stale state version; deterministic
  repeated calls; rejected snapshot unchanged.
- **Evidence:** orchestrator tests green, security checklist, R-27.

### 3F-03 — Domain events and serialization
- **Prerequisites:** 3F-01/02.
- **Files expected:** event models internal to engine (new module only if
  approved), `state.py`; `test_events.py`.
- **Acceptance:** structured events only on accepted transitions; deterministic
  order/payload; serializable; source distinctions for bonuses, captures, FF,
  placements, skips, forfeits, reconnect snapshot; enough payload for future
  WebSocket/3D animation; no UI/transport imports.
- **Tests:** success events; rejected emits none; ordering; serialization;
  all event types coverage; source/priority fields.
- **Evidence:** event tests green, R-30 traceability.

### 3F-04 — Deterministic replay and snapshot restore
- **Prerequisites:** 3F-02/03.
- **Files expected:** replay/simulation helper within engine (approved
  placement) and tests `test_replay.py`.
- **Acceptance:** initial state + injected dice/actions reproduces state and
  event stream exactly; serialization round-trip preserves all team/player/
  token/schedule/bonus/placement/round state; snapshot restore after reconnect
  produces identical authoritative state; no global randomness.
- **Tests:** seeded replay equality; serialization round-trip every state;
  reconnect restore mid-opportunity and after skip; replay with captures/bonus/
  placements; different seeds differ.
- **Evidence:** replay equality evidence, tests green.

### 3F-05 — Integration and security/regression hardening
- **Prerequisites:** 3F-02..04; Phases 3C–3E.
- **Files expected:** integration tests under `backend/tests/integration/`
  (full-match simulations with fixed dice; forged input; concurrency/idempotency
  at orchestrator boundary; no unrelated API/DB changes).
- **Acceptance:** full match flows covering solo/duo/mixed, 2–6 active houses,
  inactive sectors traversed, base exit, gateway choice, exact finish,
  stacking/safe/capture/FF, bonus combinations, third-six, no-legal, skip,
  placement continuation, termination; full baseline remains green.
- **Tests:** integration matrix above; security/forged inputs; duplicate action
  sequence; performance smoke with 24 tokens.
- **Evidence:** integration suite green, full pytest, security checklist,
  performance findings.

### 3F-06 — Performance, architecture review, final documentation
- **Prerequisites:** 3F-05.
- **Files expected:** docs/memory sync, final Phase 3 report; source only if
  review findings require approved fixes.
- **Acceptance:** review confirms pure engine boundary (no FastAPI/DB/React/
  WebSocket/timers), no unvalidated movement path, no duplicated bonus logic,
  bounded normal-game execution; canonical/register/plan/memory consistent; all
  acceptance criteria evidenced.
- **Tests:** complete full suite with zero skips/deletions; replay checks.
- **Evidence:** pytest summary, coverage/performance notes, reviewer checklist,
  updated docs/memory, traceability closure for R-01..R-30.

---

## Execution order and authorization summary

`Phase 0 audit (done) → Phase 1 reconciliation (done) → Phase 2 approval
(pending) → 3C → 3D → 3E → 3F → master Phases 6–9 (match management, realtime,
frontend, hardening/release)`.

- Existing 64-test backend baseline is the regression floor throughout.
- Never implement a `PRODUCT_DEFAULT_ADOPTED` recommendation or an unconfirmed geometry/
  edge value.
- Every completed feature report must list files changed, implementation
  summary, test names, actual command/result, and acceptance criteria status.
