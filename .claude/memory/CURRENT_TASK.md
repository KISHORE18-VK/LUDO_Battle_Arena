# Current Task

## Latest task (2026-12-27): character-based coin visual upgrade — DONE
- Visual-only character upgrade: 24 unique fantasy characters (6 houses x 4
  fixed roles: token index 0 fighter, 1 wise, 2 ruler, 3 healer). House IDs,
  names, colours, token IDs, movement/capture rules, geometry, API/DB sync
  untouched.
- Added `frontend/src/animations/coins/` (`characterRegistry.ts`,
  `HouseCharacterCoin.tsx`, `characterCoin.css`, `index.ts`) and exported from
  `animations/index.ts`; `Board.tsx` token loop now renders
  `HouseCharacterCoin`, resolving every token through the registry.
- Added 24 transparent 768x768 WebP assets under
  `frontend/public/assets/characters/{valkyrie,drakonis,northwolf,eldergrove,arcanum,ironclad}/`
  plus original SVG art pipeline in `frontend/scripts/character-art/`.
- Honest limits: image-generation tool unavailable (`Invalid credential`), so
  assets are original vector-shaded 2.5D illustrations, not true 3D renders
  and not AI-generated; they are non-placeholder and replaceable file-for-file.
- Pending product confirmation: theme-derived gender defaults for DRAKONIS
  (male dragonborn), ELDERGROVE (female dryads), ARCANUM (female high elves),
  IRONCLAD (male dwarves), recorded as
  `genderBasis: "theme-default-pending-confirmation"`.
- Verified: 12 new tests pass (`characterCoins.test.tsx`); `tsc` + build pass
  (dist copies 24 WebP); full suite 217 passed / 37 failed (baseline 205/37,
  same pre-existing unrelated failures); dev preview screenshot checked base
  slots + movable/selected/stacked/lane/finished states.
- Docs: `docs/game-design/CHARACTER_DESIGN_SPEC.md` (§1-9) and
  `.claude/knowledge/frontend-character-coins.md`.

## Previous task (2026-12-27): temporary dice overlay fade-out/hide lifecycle — DONE
- Dice lifecycle is now `IDLE -> ROLLING -> BOUNCING -> SETTLING ->
  RESULT_DISPLAYED (450 ms hold) -> FADING_OUT (280 ms fade + 0.84 scale) ->
  HIDDEN`. HIDDEN unmounts the WebGL scene; temporary sequence/display state
  is cleared; duplicate/stale timer guards and next-roll reuse verified.
- Board overlay is hidden in IDLE/HIDDEN; existing right-panel
  `Rolled <strong data-testid="dice-result" ...>` result remains visible with
  unchanged text; coin selection works once hidden.
- Verified: 29 dice tests pass; `tsc --noEmit` + build pass; full suite 205
  passed / 37 failed (all pre-existing unrelated board/env tests). Details in
  Checkpoint 8 and `.claude/knowledge/frontend-3d-dice.md`.

## Previous task (2026-12-27): on-board 3D dice roll redesign — DONE
- Replaced the fixed sidebar 3D die with a board-space overlay inside
  `.board-surface` (`.board-dice-layer`), keeping the single `data-testid="dice"`
  contract and 2D fallback.
- Added seeded board-space trajectory (`diceTrajectory.ts`), calibrated camera
  homography (`boardProjection.ts`), tumble/support helpers (`diceMotion.ts`)
  and yawed resting orientations. Authoritative value always determines final
  face; no backend/game-rule changes.
- Verified: 27 dice tests pass; `tsc --noEmit` + `npm run build` pass; existing
  36 unrelated board/env failures unchanged (one extra `onlineArea` flake in
  parallel full run passes in isolation). Details in
  `.claude/memory/CHECKPOINTS.md` Checkpoint 7 and
  `.claude/knowledge/frontend-3d-dice.md`.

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
