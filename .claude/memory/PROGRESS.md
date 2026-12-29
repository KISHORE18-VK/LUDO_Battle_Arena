# Progress

## Phase 4 production hardening (2026-12-29) — DONE locally
- Implemented MongoDB persistence/auth/sessions (canonical `players.player_id`
  as `user_id`; hashed session families with rotation/reuse revocation/session
  management/logout-all; rate limits; legacy `refresh_tokens` untouched).
- Implemented match lifecycle policies in `MatchService`: 60s turn timeout, 60s
  reconnect grace, 5min offline elimination with independent timers, offline
  turn skip, duo teammate continuation, team elimination only when all members
  out, last eligible team wins; 10min waiting expiry, 2min all-offline abandon
  (reconnect cancels), 2h max lifetime ranked `TIME_LIMIT`, 30min no-progress /
  no-eligible-team `ABANDONED`; only `COMPLETED` ranked matches affect stats.
- Added durable `MatchWorker` (leader lease, atomic claims, retry, retention),
  idempotent Mongo stats projection (`matches/stats.py`), presence connection
  leases, observability/redaction (`core/observability.py`, `/health/db`,
  `/metrics`), GridFS avatars with magic-byte validation/2MB limit, and
  verified `scripts/migrate_phase4.py` (`--dry-run`) + `backup_restore.py`.
- Frontend: single-flight access refresh/401 retry, WS auth recovery, online
  lobby waiting expiry, GameScreen abandoned/spectator/countdowns/badges,
  OnlineHub collapsible account/security panel, avatar media URL resolution.
- Verification: focused backend 113 passed; full backend failure set identical
  to baseline HEAD (59 pre-existing stale 60-cell/old-rule failures). Frontend
  full Vitest 409 passed / 33 failed (baseline 395/33, identical failures; new
  Phase 4 tests 14/14); `tsc --noEmit` and `vite build` pass. Remote deployed
  Render backend/DB/migration could not be verified (access/timeout).

## Verified state (2026-12-25)
Repo: `C:\Users\KISHORE S\OneDrive\Desktop\Ludo-Battle-Arena` (no git repo)
Python: `C:\Users\KISHORE S\AppData\Local\Python\pythoncore-3.14-64\python.exe`
Node: v26.15.1; npm 11.21.3 (`C:\Program Files\nodejs`, invoke `npm.cmd`)
MongoDB: reachable at 127.0.0.1:27017; DB `ludo_battle_arena` (had `users`)
Docker: not installed

### Adopted baseline (master directive, 2026-12-25)
G-2 Balanced 60 (`g2-balanced-60-v1`): N=60 cells 0..59 clockwise, 6 sectors x
10 cells, 6 deg/cell, starts s_h=10h {0,10,20,30,40,50}, gateways (s_h-1) mod 60
{59,9,19,29,39,49}, 12 safe cells {0,5,...,55}, private lane H_h(0..5) length 6,
finish H_h(5), 66 route positions, 65 steps. H-1 balanced house suggestions:
2->{0,3}, 3->{0,2,4}, 4->{0,1,3,4}, 5->{0,1,2,3,4}, 6->all. P-01 IDs/pairing:
VALKYRIE Red, DRAKONIS Blue, NORTHWOLF Green, ELDERGROVE Yellow, ARCANUM
Purple, IRONCLAD Orange. Parts B-E edge rules adopted (roll-1 choice,
gateway-stop entry, third-six cancel/reset, stack 4, safe/base-exit occupancy,
FF multi-teammate non-safe capture, lane exemption, seeded duo order,
reconnect-after-skip, 90-min app-clock cap, abandoned ranking, progress formula,
seeded tie-break, audited termination, explicit resolution phase order).
Statuses limited to PRODUCT_CONFIRMED / PRODUCT_DEFAULT_ADOPTED /
ENGINEERING_CONFIRMED.

### Completed implementation phases
- Phase 0-2: audit, reconciliation, packaged docs (now adopted).
- Phases 3-5 (domain engine): `backend/app/game_engine/six_house/` complete:
  board.py, errors.py, models.py, dice.py, events.py, bonus.py, movement.py,
  scheduler.py, invariants.py, serialization.py, engine.py, scenarios.py,
  __init__.py. Pure Python only (no FastAPI/Mongo/WS imports).
- Domain tests: tests/unit/test_arena_board.py (16),
  test_arena_engine_core.py (42), test_arena_capture_ff_bonus.py (14),
  test_arena_scheduling_and_lifecycle.py (23),
  test_arena_serialization_and_simulation.py (22).
- Full backend regression: **181 passed** (64 legacy untouched + 117 new).

### Frontend 3D dice (2026-12-27)
- Implemented `frontend/src/animations/` dice module: on-board overlay inside
  `.board-surface`/`.board-dice-layer`, seeded board-space throw/bounce/settle
  trajectory, calibrated perspective camera + inverse homography, multi-axis
  tumble + yawed resting face, authoritative lifecycle/roll-transition hooks,
  DOM contract + 2D fallback, adaptive demand rendering, disposal and error
  handling.
- Verified: 27 dice tests pass (`diceAnimation` 17, `diceIntegration` 10),
  `npx.cmd tsc --noEmit` and `npm.cmd run build` pass; full frontend suite has
  the same 36 pre-existing unrelated board/env failures plus one timing-
  sensitive `onlineArea` flake that passes in isolation.
- Knowledge: `.claude/knowledge/frontend-3d-dice.md`; memory: Checkpoint 7.
- Temporary overlay lifecycle: added RESULT_DISPLAYED (450 ms hold),
  FADING_OUT (280 ms fade + 0.84 3D scale) and HIDDEN; HIDDEN unmounts the
  WebGL canvas and clears temporary sequence/display state while the existing
  right-panel result text (`Rolled N.`) stays visible. `Dice3D` wrapper keeps
  the single `data-testid="dice"` contract; fallback follows same phases.
- Verified after fade-out work: 29 dice tests pass (`diceAnimation` 20,
  `diceIntegration` 9), `tsc --noEmit` + `npm run build` pass (380 modules, JS
  1,101.22 kB / gzip 309.02 kB), full suite 205 passed / 37 failed with only
  pre-existing unrelated board/geometry/hub/localEngine/matchRoom failures.
  Memory: Checkpoint 8; knowledge doc updated.

### Next
- Phase 6 backend (persistence, service, API, matchmaking) - NOT STARTED
- Phase 7 realtime WS/presence/auto-skip - NOT STARTED
- Phase 8 frontend (tsconfig fix, UI, tests, build) - NOT STARTED
- Phase 9 hardening/E2E/docs/deploy verification - NOT STARTED
