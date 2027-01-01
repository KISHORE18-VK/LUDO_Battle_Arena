# Checkpoints

## Checkpoint 1 — Bootstrap foundation (historical)
- Repository scaffold, backend foundation, 17 engine tests, frontend shell and
  `.claude` framework created.
- Recorded environment limits at that time: Node not installed, MongoDB not
  connected. These are superseded by the verified facts below.

## Checkpoint 2 — Authentication and database integration (historical phase work)
- Authentication module implemented (28 tests), player profile/MongoDB
  repository implemented (19 database tests with mocked collections).
- Backend baseline: 64 tests passing (17 engine + 28 auth + 19 database).
- Phase 3A discovery report recorded engine defects D-01..D-14; engine
  foundation remained legacy generic 2–4-player free-for-all.

## Checkpoint 3 — Master directive environment/repository audit (2026-12-25)
- Verified: Python 3.14.4; Node v26.15.1 / npm 11.21.3 at
  `C:\Program Files\nodejs`; MongoDB reachable at `127.0.0.1:27017` (`ping` ok;
  DB `ludo_battle_arena` has `users` collection); Docker CLI not installed; no
  git repository.
- Re-ran backend tests: **64 passed, 155 warnings** in 14.95s.
- Audited frontend baseline without modifying code: `npm test` exits 1 (“No
  test files found”); `npm run build` fails TS6306/TS6310 because
  `frontend/tsconfig.node.json` lacks `composite: true`.
- Confirmed existing engine still legacy 2–4-player FFA with D-01..D-14.

## Checkpoint 4 — Specification reconciliation + Phase 2 package (2026-12-25)
- Canonical rules, decision register, implementation plan and memory/knowledge
  pointer docs reconciled to product-owner approvals; stale “blocked/21 pending”
  and old first-winner/three-six/names/bonus statuses superseded.
- Created consolidated Phase 2 geometry + edge-case decision package
  (`docs/architecture/PHASE_2_GEOMETRY_AND_DECISION_PACKAGE.md`): G-1/G-2/G-3
  geometry proposals, H-1/H-2/H-3 selection options, Parts B–E
  recommendations — all marked NOT APPROVED.
- Phase 3+ implementation remains NOT STARTED / NOT AUTHORIZED pending product
  approval. No application source or test changes.

Next checkpoint: product-owner approval recorded, then Phase 3 implementation
(plan 3C–3F / master Phases 3–9) with full baseline regression preservation.


## Checkpoint 5 - Master directive adopted; Phases 3-5 domain engine complete (2026-12-25)
- Master directive adopted G-2 Balanced 60, H-1 suggestions, P-01 IDs/pairing
  and Parts B-E recommendations as `PRODUCT_DEFAULT_ADOPTED`; canonical rules,
  Phase 2 package, implementation plan and decision register reconciled (zero
  NOT APPROVED / REQUIRES_PRODUCT_CONFIRMATION / PENDING statuses).
- Implemented pure-Python package `backend/app/game_engine/six_house/` with
  board geometry, immutable models, deterministic RNG dice, events, centralized
  bonus, movement/capture/FF, independent scheduler, invariants, serialization
  and authoritative `ArenaEngine` (create/roll/move/skip/abandon/terminate).
- Added 117 domain tests (board 16, core 42, capture/FF/bonus 14,
  scheduling/lifecycle 23, serialization/simulation 22 incl. full-match
  simulations with 6 duo teams + FF). Backend total **181 passed**; legacy 64
  tests pass unchanged.
- Next: Phase 6 backend (Mongo persistence/service/API/matchmaking), Phase 7
  realtime, Phase 8 frontend, Phase 9 hardening.

## Checkpoint 6 - 3D dice roll animation module (2026-12-27)
- Added `frontend/src/animations/` with shared phase constants/utils and a
  `dice/` module: `Dice3D`, `DiceCanvas` (Three.js + React Three Fiber +
  three.js `RoundedBox` from drei), `useDiceAnimation` lifecycle state machine
  (IDLE/ROLLING/BOUNCING/SETTLING/COMPLETED/ERROR), `useAuthoritativeDiceAnimation`
  roll-transition gate, deterministic quaternion face orientations, timing/pip
  config and `dice.css`.
- `GameScreen` now renders the 3D die while preserving `data-testid="dice"`,
  `data-value`, `aria-label` and `dice dice--lg dice--rolling`; 2D SVG fallback
  remains for no-WebGL environments. Authoritative result comes only from
  state/`DiceRolled` events; no backend or game-rule changes.
- Added 21 tests (`diceAnimation.test.tsx`, `diceIntegration.test.tsx`) covering
  six orientations, lifecycle/timers, reduced motion, interruption/cleanup,
  WebGL fallback contract, gating, reconnect/backfill and errors.
- Frontend build + `tsc --noEmit` pass. Existing 36 unrelated board/env test
  failures remain unchanged (pre-existing baseline); all dice/GameScreen/WS
  action tests stay green. Dependencies added: three@0.169.0,
  @react-three/fiber@8.17.10, @react-three/drei@9.114.3, @types/three@0.169.0.
- Note: the worktree also contained unrelated edits in `backend/app/main.py`,
  `OnlineArea.tsx` and `onlineArea.test.tsx` that were left untouched.

## Checkpoint 7 - On-board 3D dice throw redesign (2026-12-27)
- Superseded the fixed sidebar die with a single on-board 3D die rendered in a
  `.board-dice-layer` overlay inside a new `.board-surface` (1:1 square wrapper)
  around `<Board />`; removed `<Dice3D>` from `.turn-card__dice` (info text kept).
- Added board-space modules under `frontend/src/animations/dice/`:
  `utils/boardProjection.ts` (calibrated perspective camera + inverse
  homography board-pixel ↔ ground mapping, hex distance), `utils/diceTrajectory.ts`
  (seeded throw plan: start/direction/distance/curve/launch/bounces/friction/yaw,
  safe-hex clamping), `utils/diceMotion.ts` (multi-axis tumble + target slerp +
  support height), and `getRestingOrientation` (yaw-preserving top face) in
  `diceOrientation.ts`. `diceConfig.ts` now imports boardGeometry constants.
- Rewrote `DiceCanvas` for board overlay: perspective camera, world-ground
  mapping, lifted tumbling, final yawed face, contact shadow + shadow plane,
  hidden when no value/sequence, demand frameloop when idle, disposal preserved.
- Kept single `data-testid="dice"` DOM contract (wrapper always in board
  overlay; 2D `<Dice>` fallback without WebGL/jsdom) and all authoritative
  lifecycle logic unchanged.
- Tests: 27 dice tests pass (17 `diceAnimation`, 10 `diceIntegration`),
  including trajectory variation/determinism, hex containment of projected
  tumbling silhouettes, camera round-trip, yaw orientations, overlay placement.
- `npx.cmd tsc --noEmit` and `npm.cmd run build` pass (chunk-size warning only).
  Full suite: 203 passed / 37 failed in one parallel run; 36 failures are the
  pre-existing board/env baseline and the 37th (`onlineArea` host cancellation)
  passes in isolation (timing-sensitive flake). All existing dice/GameScreen/WS
  action tests pass. No backend edits. Knowledge doc added:
  `.claude/knowledge/frontend-3d-dice.md`.

## Checkpoint 8 - Temporary dice overlay fade-out/hide lifecycle (2026-12-27)
- Extended shared phases to `IDLE / ROLLING / BOUNCING / SETTLING /
  RESULT_DISPLAYED / FADING_OUT / HIDDEN / ERROR` (`VISIBLE_ANIMATION_PHASES`
  covers ROLLING..FADING_OUT; `ACTIVE_ANIMATION_PHASES` remains rolling only).
- `DICE_TIMING` adds `resultHoldMs: 450` and `fadeOutMs: 280`; `useDiceAnimation`
  now holds the settled authoritative face, fades out, enters HIDDEN and clears
  temporary sequence/display state. Same roll key rejected through result/fade/
  hidden; newer roll supersedes and cancels pending hide timers via generation
  guards; `finishNow` settles then holds/fades; reduced-motion/no-WebGL shows
  the result briefly then fades/hides; unmount/visibility cleanup preserved.
- `Dice3D` mounts the WebGL `DiceCanvas` only during visible phases and unmounts
  it at HIDDEN/IDLE/ERROR (R3F disposes renderer/scene; actor disposes pip
  geometry/material/shadow texture), keeps the single `data-testid="dice"`
  wrapper contract, and renders the 2D fallback through the same CSS lifecycle.
  `FADING_OUT` fades overlay opacity and eases the 3D die scale to 0.84 over
  280 ms; `DiceCanvas` uses `always` frameloop only while active/fading and
  `demand` during the result hold.
- `GameScreen` keeps the existing turn-card result display and adds
  `data-testid="dice-result"` / `data-value` / `aria-label="Dice result: N"` on
  the existing `Rolled <strong>` node (exact text assertion preserved). Board
  face fallback covers no-legal-move rolls where `state.dice_value` is null.
- Tests: 29 dice tests pass (20 `diceAnimation`, 9 `diceIntegration`) including
  hold/fade timing, hidden canvas removal, board/coin interaction after hide,
  result retention, duplicate/supersede/stale-callback and unmount cleanup.
  `npx.cmd tsc --noEmit` and `npm.cmd run build` pass (380 modules, JS
  1,101.22 kB / gzip 309.02 kB, chunk-size warning only). Full suite 205 passed
  / 37 failed, all failures in pre-existing unrelated board/geometry/hub/
  localEngine/matchRoom tests. No backend/game-rule/WS changes. Knowledge doc
  updated: `.claude/knowledge/frontend-3d-dice.md`.

## Checkpoint 9 - Premium 3D tokens & visual environment (2027-01-01)
- Frontend-only visual upgrade of existing R3F character coins/houses; no
  board geometry, coordinates, rules, backend, WS contracts, auth or movement
  timings changed.
- Added quality tiers (`coinQuality.ts`, `useCoinQuality.ts`), pure effect math
  (`coinVisualEffects.ts`), shared bevelled token pedestal (`CoinPedestal.tsx`)
  and capture/homecoming burst (`CoinBurstEffect.tsx`).
- Extended `CharacterCoinCanvas`/`CoinSelectionEffect` (pedestal PBR, selected
  lift/scale/underglow, movement facing/trail, capture return + homecoming
  pulse, authoritative transition-gated bursts), `CharacterCoinLayer` (DPR cap,
  quality data attributes), `HouseEnvironment3D`/`HouseBeacon3D`/
  `HouseAmbientEffects3D`/`miniatureMaterials` (active-house accent light,
  smooth turn weight, quality-gated materials/particles, demand-friendly loops)
  and `board.css` (CSS-only surface sheen/emboss/rim/cell depth).
- Tests: new `coinVisualEnhancements.test.ts` 13/13; focused visual suite
  41/41; full frontend 465 passed / 35 pre-existing stale failures;
  `tsc --noEmit` clean; `vite build` passes with existing chunk warning;
  backend domain subset 159 passed / 57 pre-existing stale failures (backend
  untouched). Headless Chrome SwiftShader screenshot of `cinematics-preview`
  confirmed board/houses/pedestals/tokens/ambient effects render.

## Checkpoint 10 - Premium 3D visual performance pass (2027-01-01)
- Follow-up to Checkpoint 9 for the reported 4–6 s board-open stall, ambient
  stutter/freeze and gameplay lag; presentation-only, no new dependencies.
- Startup: R3F `Canvas` mount and PMREM environment rig deferred to idle tasks
  (`utils/idleScheduling.ts`), houses built progressively one per idle task
  with cancellation/disposal, GLB loads queued with concurrency 3, and the
  expensive SVG `.board-cells` filter removed so the board/SVG UI paints and
  accepts input immediately.
- Ambient: tier `ambientFps` (`low 0 / medium 24 / high 30`) `AmbientClock`
  requests demand frames for snow/glow particles and pauses on hidden tabs;
  shadow maps cached (`autoUpdate=false`, explicit `needsUpdate` on changes and
  throttled movement) so ambient frames stay cheap. Tier detection requires
  cores ≥ 8 and memory ≥ 8 for high; DPR caps 0.85/1.0/1.25 (0.75 floor),
  `stencil:false`, high-only GLB shadow casting.
- Verification: `tsc --noEmit` clean; focused visual suite 57/57 (7 files,
  incl. `coinVisualEnhancements` 13/13); full frontend 465 passed / 35 failed
  (same 12 pre-existing stale files); `vite build` succeeds (existing chunk
  warning); headless Chrome SwiftShader smoke rendered the full board/houses/
  tokens/canvas at `medium` (canvas ready ~0.6 s after document load) with zero
  runtime exceptions and zero network failures (only pre-existing favicon 404
  and SwiftShader ReadPixels warnings in console). Backend untouched. Limit:
  no real-GPU/physical-device FPS profiling (software WebGL timings not
  representative).

## Checkpoint 11 - Capture 3D presentation before cinematic (2027-01-01)
- Fixed the pre-existing full-screen capture/victory cinematic hiding the new
  3D capture return/burst/homecoming effects. Added optional `hold` to
  `useCinematicDirector`: queued cinematics wait in order while hold is true;
  an already visible beat never hides/restarts. `GameScreen` raises the hold on
  capture/finish state transitions (layout effect before paint) for 1600 ms
  and while authoritative coin movement animates; skipped when WebGL is
  unavailable or reduced motion is preferred. Flash/hold timers are
  ref-managed and cleaned on unmount.
- Tests: new director-hold test and GameScreen 3D-capture-first-then-cinematic
  test in `cinematicsOverlay.test.tsx`; cinematics/quality/orientation
  recheck 62/62 passed, `tsc --noEmit` clean, `vite build` succeeds (467
  modules, existing chunk warning). Presentation-only; rules/backend/WS/auth
  untouched.
