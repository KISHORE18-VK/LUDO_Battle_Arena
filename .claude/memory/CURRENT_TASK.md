# Current Task

## Latest task (2026-12-29): Phase 4 production hardening — IMPLEMENTED & VERIFIED LOCALLY
- **Scope:** MongoDB persistence/auth/sessions, match lifecycle + durable worker,
  presence/recovery, stats projection, logging/observability, avatar upload,
  backup/migration scripts, focused tests, frontend UX. Existing IDs, live
  functionality, history and API/WS compatibility preserved.
- **Backend:**
  - Canonical identity remains `players.player_id` as `user_id`; legacy empty
    `users` collection untouched. Auth uses hashed refresh-token session families
    with rotation, reuse revocation, session list/revoke, logout-all, account
    status checks, shared rate limits; legacy `refresh_tokens` untouched.
  - Standalone-Mongo design (no transactions/change streams): atomic conditional
    updates, unique indexes, idempotent projections/jobs, leader lease, atomic
    job claims, reconciliation sweep.
  - `MatchService` policies: 60s turn timeout, 60s reconnect grace, 5min offline
    elimination, independent reconnect/elimination timers, offline turns skipped
    at 60s, teammate continues, team eliminated only when all members eliminated,
    last eligible team wins. Waiting expiry 10min; all-offline abandon 2min
    (reconnect cancels); 2h max lifetime -> ranked `TIME_LIMIT` deterministic
    placements; 30min no-progress / no-eligible-team -> `ABANDONED` no winner/
    placements/stats; only `COMPLETED` ranked matches affect stats.
  - New `matches/worker.py` durable worker (lease, atomic claims, retry,
    retention), `matches/stats.py` idempotent Mongo stats projection,
    `authentication/session_repository.py`, `core/observability.py`
    (counters/error events/indexes, `/health/db`, `/metrics`), GridFS avatar
    upload/download/delete (`avatars` bucket, PNG/JPEG/WebP magic bytes, 2MB max,
    self-only), logging redaction (never tokens/passwords/hashes/email).
  - `scripts/migrate_phase4.py` (additive/resumable, `--dry-run` verified) and
    `scripts/backup_restore.py` (backup/verify/refuse unsafe restore verified).
    Realtime disconnect cleanup now unregisters synchronously and shields durable
    cleanup; presence connection leases added.
  - Tested: focused suite **113 passed** (auth/config/database, secure dice,
    realtime WS, matches_mongo, new Phase 4 unit/integration: lifecycle,
    worker/stats, auth sessions, avatar/observability, isolated local Mongo
    integration). Full backend failure set is **identical to HEAD baseline**
    (59 pre-existing stale 60-cell/old-rule failures); no new Phase 4 failures.
- **Frontend:**
  - Single-flight access-token refresh with 401 retry in `services/api.ts`;
    auth endpoints never auto-refresh; `session.ts` refresh hooks + subscriptions;
    `useMatchChannel` recovers on 401/WS `SESSION_EXPIRED`/`AUTH_EXPIRED` with
    single-flight refresh and reconnect; `OnlineArea` recovery keyed by player id
    so token rotation keeps active match.
  - GameScreen: abandoned state, spectator/eliminated banner, effective action
    permissions, offline/elimination countdowns, max-lifetime/no-progress
    countdowns, abandoned result card, player/team bold badges. LobbyView: waiting
    expiry countdown. OnlineHub: collapsible account/security panel (profile
    stats, display-name edit, avatar upload/delete, session list/revoke,
    logout-all). `resolveMediaUrl` prefixes server-relative avatars.
  - Verified: `tsc --noEmit` clean; `vite build` succeeds (existing chunk-size
    warning); full Vitest **409 passed / 33 failed** (442) with
    `VITE_API_BASE_URL=http://localhost:8000`; baseline HEAD is **395 / 33** (428),
    failing sets identical; new `src/tests/phase4.test.tsx` **14/14 pass**.
- **Pre-existing failures (unchanged from HEAD baseline, out of Phase 4 scope):**
  - Frontend 33: stale 60-cell vs actual 78-cell board geometry/route/fixture
    expectations (`board*`, `characterCoins`, `localEngine`, `safeCellLayout`,
    `tokenPosition`, `ui`, `app`, `matchRoom`, `diceIntegration`).
  - Backend 59: stale 60-cell board/route/old-rule engine expectations across
    `test_arena_*` plus 2 stale route/board-version assertions in
    `test_matches_api.py` / `test_matches_service.py`.
- **Environment/artifacts:** Use `backend\.venv\Scripts\python.exe`; run frontend
  tests with `VITE_API_BASE_URL=http://localhost:8000`; use `node` to invoke
  `tsc`/`vitest`/`vite` (PowerShell shims blocked). Tracked `backend/.tmp_gen.py`
  and `.tmp_probe.py` are existing tracked files (left untouched). Local Mongo
  reachable; deployed Render backend/DB and remote migration remain unverified
  (could not connect to deployed `/health`).
- **Next:** commit/review Phase 4 diff; verify deployed environment and run
  migration/backup there once access is approved; optionally address pre-existing
  60-cell stale tests separately.

## Previous task (2026-12-28): shared safe start/star cells + dynamic token layout — DONE (verified, white-screen clear)
- Backend (present on disk, verified): `board.py` shared-safe predicates
  (`is_start_cell`, `is_star_cell`, `is_shared_safe_cell`); `movement.py`
  shared start/star = shareable/no capture/no block, base exit never blocked by
  opponents, home-safe gateway still blocks opponents, normal cells capture
  opponents (and teammates under FF) excluding the mover. Added
  `tests/unit/test_arena_shared_safe_cells.py` (6 tests, all pass).
- Frontend parity: `localEngine.ts` now uses `isSharedSafeCell` — base exit
  ignores opponent occupants, shared start/star never block/capture, gateway
  still blocks opponents, own stacking/capture logic unchanged. Updated the 3
  old-rule localEngine tests; all 3 pass.
- Fixed capture log key mismatch: `format.ts` reads
  `captured_team_id ?? team_id` for `TokenCaptured`/`FriendlyFireCapture`
  (was showing "Unknown house"); format tests 12 pass incl. new key.
- Dynamic per-token layout (`tokenLayout.ts`) wired in `Board.tsx`; scaled
  hit target/halo/finished ring/badge by token `scale`, 3D selection effect
  scaled by `actor.scale`; non-interactive hit circles are `pointer-events:
  none` so they cannot intercept clicks. New `tokenLayout.test.ts` (6 pass,
  no-overlap/inside-cell/24-token 6x4 shared grid) and
  `HouseCharacterCoin.test.tsx` (2 pass); shared-cell layout test added to
  `characterCoins.test.tsx`.
- Verification: `tsc --noEmit` clean; `vite build` completes (existing
  chunk-size warning only). Full vitest: 249 passed / 37 failed (286), with
  remaining failures pre-existing stale 60-cell geometry/fixture tests
  (`board*`, `ui`, `safeCellLayout`, `tokenPosition`, stale localEngine finish
  tests, etc.) — no failures in the new/updated shared-cell, format, layout,
  coin-scale tests. Backend targeted 6 files: 52 passed / 40 failed out of 92
  (all 40 failures are pre-existing stale 60-cell/old-rule expectations).
  Real Chrome 1440x1000 DPR 2 (`verify-final.png`): 24 tokens, 1 canvas,
  18 rolls / 8 moves, 0 runtime errors, no white screen, log has no
  "Unknown house" text (0 captures occurred in that 18-roll run, so capture
  wording is covered by unit tests).

## Previous task (2026-12-28): VALKYRIE/NORTHWOLF terrain retheme + WebGL sharpness — DONE
- VALKYRIE ground is now a clear light-blue celestial sky with defined white
  cumulus cloud banks, wind swirls, golden orbit rings and stardust (base
  `#2f6fbe`, centre `#8fc4f4`).
- NORTHWOLF ground is now alpine grass green with irregular ragged snow sheets
  (multi-harmonic outlines, cool blue drop shadows, white/ice gradients) and
  green grass lanes showing between; 3D snow-drift props reduced to 2+3 low
  ridges so painted snow/grass reads clearly.
- Blur fixes: raised `MAX_DEVICE_PIXEL_RATIO` 1.75 -> 3 and
  `LOW_END_DEVICE_PIXEL_RATIO` 1 -> 1.5 (native HiDPI backing store for the
  3D canvas); `.game-screen` fadeUp now `backwards` fill so no lingering
  transform layer wraps the WebGL canvas; biome terrain map now uses mipmaps +
  anisotropy 8 and bump maps anisotropy 8.
- Verified: `tsc --noEmit` and `vite build` pass; focused 5 test files 44/47
  (3 pre-existing stale lane/fixture failures in characterCoins/diceIntegration);
  full vitest 237 passed / 40 failed (same pre-existing stale geometry/fixture
  failures as baseline 234/40, plus the 3 terrain/biome tests); real Chrome at
  1440x1000 dpr 2 showed canvas backing 1452px for 726 CSS px (ratio 2.0) and
  `.game-screen` transform `none`; screenshots `v3-valkyrie.png`,
  `v6-northwolf.png`, `v6-board.png`.

## Previous task (2026-12-28): full-polygon themed biome fill for all six houses — DONE
- Added `houseMiniatureBiomeLayout.ts` (real wedge + coin anchors mapped into
  each miniature's local ground plane) and `biomeTerrain.ts` (triangulated
  full-polygon terrain mesh + deterministic `BiomeSitePlanner` that keeps props
  inside the wedge, outside the centrepiece footprint and clear of all four
  coin markers on screen).
- Added runtime canvas biome ground maps (`biomeTerrainTexture.ts`) painted per
  house and UV-mapped over the wedge with coin cut-outs (`alphaTest`), so flat
  SVG house color is gone. `BoardHouses.tsx` now fills sectors with neutral
  `BOARD_PALETTE.houseBase`; house identity remains on slot circles/strokes.
- Added per-house biome prop generators under `components/miniatures/biomes/`:
  VALKYRIE cloud banks/shrines/prayer spires/golden sky-galley (centrepiece
  enlarged to 0.81/0.79/0.86); DRAKONIS lava-moat map + basalt bridge, broken
  watchtowers, spires, pines, braziers, crystals; NORTHWOLF snow drifts, igloos,
  snowmen, snow pines, ice spires, lanterns; ELDERGROVE mushroom houses, extra
  trees, berry bushes, flowers, mossy stones, spirit lanterns; ARCANUM portal
  shrines, orrery pedestals, rune monoliths, crystal clusters, lamps; IRONCLAD
  skiffs, buoys, sea stacks, coral gardens, kelp beds, treasure chests, crates.
- `houseMiniatures.test.ts` expanded to 7 tests (terrain area coverage,
  prop clearance/inside-wedge, neutral SVG sector fill). Verified: focused 3
  files 11 passed; `tsc --noEmit` and `vite build` pass (existing chunk-size
  warning); full vitest 237 passed / 40 failed (same pre-existing stale
  geometry/fixture failures as baseline 234/40); browser-verified all six
  houses in real Chrome with per-house close-ups + full board.

## Previous task (2026-12-28): six 3D house miniature dioramas — DONE
- Added six unique procedural Three.js dioramas rendered inside the existing
  character-coin Canvas via `HouseEnvironment3D.tsx` (VALKYRIE celestial
  cathedral, DRAKONIS volcanic citadel, NORTHWOLF frozen keep, ELDERGROVE
  living tree sanctuary, ARCANUM crystal fortress, IRONCLAD ocean bastion).
- Pure deterministic generators under `components/miniatures/` merge geometry
  per PBR material; placement/transform come from real house polygons and the
  shared camera projection. Silhouettes stay clear of all four coins.
- Added `houseMiniatures.test.ts` (config uniqueness, finite/material-complete
  geometry, projected coin clearance). `tsc --noEmit` + `vite build` pass;
  focused tests 6 passed; full suite 234 passed / 40 failed (pre-existing stale
  60-cell expectations; no new failures). Browser-verified all six houses with
  full-board + per-house screenshots.
- Retired old `DrakonisCitadel.tsx`; restored missing corridor slots in
  `boardGeometry.ts` (white-screen fix).

## Previous task (2026-12-27): character-based coin visual upgrade — DONE — DONE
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
