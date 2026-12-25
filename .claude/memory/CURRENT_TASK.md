# Current Task

## Task
Ludo Battle Arena master autonomous build (Phases 3-9) under the adopted
baseline: G-2 Balanced 60, H-1 house suggestions, P-01 IDs/pairing, Parts B-E.

## Status (2026-12-25, latest)
- **Docs/status reconciliation: DONE.** Canonical `docs/architecture/LUDO_GAME_RULES.md`,
  Phase 2 package (banner + statuses), implementation plan banner and
  `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md` rewritten to use only
  `PRODUCT_CONFIRMED`, `PRODUCT_DEFAULT_ADOPTED`, `ENGINEERING_CONFIRMED`.
  Zero `NOT APPROVED` / `REQUIRES_PRODUCT_CONFIRMATION` statuses remain.
  `PHASE_3A_DISCOVERY_REPORT.md` untouched.
- **Phases 3-5 domain engine: COMPLETE (verified).**
  New pure-Python package `backend/app/game_engine/six_house/`:
  - `board.py` G-2 geometry (`BOARD_VERSION="g2-balanced-60-v1"`), `HOUSES`,
    `BALANCED_ACTIVE_HOUSES`, `BoardConfiguration`, `DEFAULT_BOARD`,
    `balanced_house_ids`, `validate_active_houses`.
  - `errors.py`, `models.py` (House/Team/Player/Token/GameState/
    MatchConfiguration/PlacementRecord, TokenState, TurnPhase, BonusSource,
    PlacementMethod), `dice.py` (SplitMix64 state RNG, EngineDice, ScriptedDice),
    `events.py` (DomainEvent/EventType/EventEmitter), `bonus.py`, `movement.py`
    (evaluate_move single predicate + legal_move_options + capture prediction),
    `scheduler.py`, `invariants.py`, `serialization.py`, `engine.py`
    (ArenaEngine: create_match, roll_dice, move_token, skip_turn, abandon_team,
    terminate_match; Action/Creation results with events), `scenarios.py`
    (test helpers incl. `at_cell`, `new_match`, `set_turn`, `place_tokens`,
    `on_track`, `in_lane`, `finished`, `base`, `roll_and_move`).
  - Legacy engine modules/tests untouched.
- **Tests: 181 passed** (`pytest -q -p no:warnings`): legacy 64
  (auth 28, database 19, board 5, dice 5, movement_and_turn 4, rules 3) + new
  117: `test_arena_board.py` 16, `test_arena_engine_core.py` 42,
  `test_arena_capture_ff_bonus.py` 14, `test_arena_scheduling_and_lifecycle.py` 23,
  `test_arena_serialization_and_simulation.py` 22 (full-match simulations
  incl. 6 duo teams w/ FF; ~10.6s for that file).
- **Phase 6 backend: NOT STARTED yet** (Mongo repositories, match service/API,
  matchmaking, idempotency, audit). Then Phase 7 WS/presence/auto-skip, Phase 8
  frontend, Phase 9 hardening/E2E/docs.

## Next step
Implement Phase 6 backend: Mongo-backed match store (matches, match_events,
match_actions idempotency, matchmaking_queue, audit_logs) + in-memory repo for
tests, MatchService using ArenaEngine with optimistic concurrency (state_version)
+ per-match lock, HTTP endpoints under `/api/v1/matches` (create local/private/
public matchmaking, get state/events, roll/move/skip/abandon/terminate,
placements/results), invite codes, H-1 deterministic house assignment,
preserve existing auth/players modules and all 64 legacy tests. Phase 7: WS
endpoint `/api/v1/ws/matches/{match_id}?token=...`, presence + 60s auto-skip
sweeper. Phase 8: fix `frontend/tsconfig.node.json` (`composite: true`), UI +
Vitest tests. Phase 9: E2E, concurrency, docs/deploy verification.
