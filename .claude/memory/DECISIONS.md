# Decisions

## Adopted baseline (master autonomous build directive, 2026-12-25)
- Geometry: **G-2 Balanced 60** (`PRODUCT_DEFAULT_ADOPTED`, `g2-balanced-60-v1`).
  N=60 main-track cells 0..59 clockwise, six sectors x 10 cells, 6 deg/cell,
  starts s_h=10h {0,10,20,30,40,50}, gateways (s_h-1) mod 60
  {59,9,19,29,39,49}, safe cells {0,5,...,55} (12), private home lanes
  H_h(0..5) length 6, finish H_h(5), 66 route positions, 65 steps.
- House selection: **H-1** balanced suggestions for public matchmaking
  (2->{0,3}, 3->{0,2,4}, 4->{0,1,3,4}, 5->{0,1,2,3,4}, 6->all); private rooms
  preserve explicit houses, never silent remap (`PRODUCT_DEFAULT_ADOPTED`).
- P-01 pairing/IDs: Valkyrie->Red VALKYRIE, Drakonis->Blue DRAKONIS,
  Northwolf->Green NORTHWOLF, Eldergrove->Yellow ELDERGROVE, Arcanum->Purple
  ARCANUM, Ironclad->Orange IRONCLAD; listed order = team/schedule order.
- Parts B-E recommendations adopted: roll-1 base-exit choice; gateway-stop
  entry (d=6 finishes, decline to q'=d-1); third consecutive six cancels move
  and bonus, ends opportunity, preserves earlier state, resets streak; stack
  up to 4; safe-cell occupancy rules; base-exit stacking/blocking; FF captures
  all other teammates on non-safe landing atomically; lane exempt; seeded
  persisted duo order; reconnect-after-skip resumes current opportunity;
  90-min app-clock cap; abandoned teams auto-skipped and ranked last; progress
  formula (BASE=0, main q+1, lane N+1+j, finished N+L+1=67); seeded tie-break;
  audited admin/time-limit termination; explicit resolution phase order.
- Status taxonomy is exactly three values: `PRODUCT_CONFIRMED`,
  `PRODUCT_DEFAULT_ADOPTED`, `ENGINEERING_CONFIRMED`. No pending blockers.
- Prior approvals retained: R-02, R-03, R-10, R-12, R-22, R-23, R-24
  (`PRODUCT_CONFIRMED`); R-08, R-19, R-27..R-30 (`ENGINEERING_CONFIRMED`).

## Phase 4 production hardening decisions (implemented, 2026-12-29)
- Canonical identity remains existing `players.player_id` as `user_id`; do not
  adopt the empty legacy `users` collection or rewrite existing IDs/history.
- MongoDB runs standalone: **no transactions or change streams**; rely on atomic
  conditional updates, unique indexes, idempotent projections/jobs, leader
  leases, atomic job claims and reconciliation sweeps.
- Lifecycle policies: 60s turn timeout; 60s reconnect grace; 5min offline
  elimination; reconnect/elimination timers independent; matches never pause;
  offline turn skipped at 60s; duo teammate continues; team eliminated only
  after all members eliminated; last eligible team wins.
- Room policies: 10min waiting expiry; 2min all-offline abandonment cancelled by
  reconnect; idempotent cleanup; no auto-loss for abandoned matches; 2h max
  active lifetime; 30min no-progress watchdog.
- Outcomes: 2h limit -> ranked `TIME_LIMIT` with deterministic placements;
  all-offline/no-progress/no-eligible-team -> `ABANDONED` with no winner,
  placements or stats; explicit abandon follows all-members rule; only
  `COMPLETED` ranked matches affect stats, with eliminated teammates sharing
  team result.
- Durable MongoDB worker uses atomic claims; TTL cleanup only disposable records,
  never gameplay state/history; secrets/tokens/passwords/hashes/private email
  never logged. Private-room pre-seating of arbitrary `player_id`s stays allowed
  for existing API/test compatibility (`SEAT_NOT_OWNED` reverted).
- Auth session design: hashed opaque refresh tokens in session families with
  rotation + reuse revocation + logout-all; auth endpoints never auto-refresh
  on the client; legacy `refresh_tokens` collection left untouched.
- Avatar storage: GridFS bucket `avatars`, 2MB max, PNG/JPEG/WebP magic-byte
  validation, self-only mutation; API returns server-relative URL resolved by
  frontend `resolveMediaUrl`.
- Migrations additive/resumable/idempotent with backup/restore verification; no
  drops or strict validators on legacy collections initially.

## Engineering decisions (implemented)
- New pure-Python package `backend/app/game_engine/six_house/`; legacy engine
  modules/tests untouched (64 legacy tests preserved).
- Immutable dataclasses + copy-on-write transitions; central `validate_state`
  invariants after every accepted transition and on restore.
- SplitMix64 deterministic RNG persisted in `GameState.rng_state`;
  `EngineDice` default; `ScriptedDice` for tests; client dice never trusted.
- Single legality predicate `evaluate_move` shared by `legal_move_options`
  and `move_token`; bonus centralized in `evaluate_bonus`; scheduler
  independent in `scheduler.py`.
- Structured domain events with monotonically increasing sequence numbers and
  state `version` increments per accepted action.
- Explicit phases `TurnPhase` recorded in events; unresolved third move is
  applied immediately on `move_token` (atomic resolution in one accepted
  action) with intermediate phase events emitted.
- Rejected actions raise typed errors (`InvalidActionError`,
  `UnauthorizedActionError`, `MatchCompleteError`, `StateInvariantError`,
  `DiceSourceError`) and leave state unchanged.

## Superseded / historical
- Generic 52-cell / 2-or-4-player / 8-safe / 57-step legacy baseline: rejected,
  kept only as untouched legacy foundation.
- G-1 Compact 54 / G-3 Grand 66 and historical G-A/G-B: not used.
- Old "match ends at first winner", old pending statuses, old counts 3/6/21,
  old "NOT APPROVED" defaults: superseded by the adopted baseline.
