# Rule 07 — Game Engine

## Domain-only
The engine (`backend/app/game_engine`) is pure Python: board, dice, movement,
rules, turn manager, state. Zero imports of FastAPI, React, database drivers,
WebSockets or timers.

## Determinism
Dice supports explicit seed/injected RNG. Server is authoritative; clients never
supply trusted dice/ownership/winner/match status. State transitions are
copy-on-write/immutable-style; rejected actions leave original state unchanged.

## Components
- `board.py` — single geometry authority (topology, starts, lanes, safes, route).
- `dice.py` — deterministic/injectable dice (fix invalid `DiceRoll` acceptance).
- `movement.py` — pure token movement transitions.
- `rules.py` — single legality authority; shared legal-move generator.
- `turn_manager.py` — scheduler/turn sequencing/orchestrator boundary.
- `state.py` — explicit Player/Team/House/Token/GameState models + invariants.
- Centralized bonus evaluator; scheduler independent from movement.

## Rules confirmation
Canonical: `docs/architecture/LUDO_GAME_RULES.md`. Current classification:
**7 `PRODUCT_CONFIRMED`** (R-02, R-03, R-10, R-12, R-22, R-23, R-24),
**6 `ENGINEERING_CONFIRMED`** (R-08, R-19, R-27, R-28, R-29, R-30),
**17 `REQUIRES_PRODUCT_CONFIRMATION`**.
Pending package: `docs/architecture/PHASE_2_GEOMETRY_AND_DECISION_PACKAGE.md`
(geometry G-2 60 recommended, house selection H-1, Parts B–E; all NOT APPROVED).
Tracking only: `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md`.
Do not hard-code any pending geometry/edge recommendation. Existing modules
remain legacy generic 2–4-player FFA (D-01..D-14); implementation not authorized
until Phase 2 approval is recorded.

## Testing
Backend baseline: 64 tests passing (17 engine). Preserve without weakening/
deleting/skipping. Plan 3C–3F tests: `docs/architecture/PHASE_3_IMPLEMENTATION_PLAN.md`.
