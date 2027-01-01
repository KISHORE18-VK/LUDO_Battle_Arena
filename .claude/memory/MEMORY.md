# Memory - Ludo Battle Arena

Index of working memory files:
- `MEMORY.md` - this index and current state summary.
- `CURRENT_TASK.md` - active task and next step.
- `TASKS.md` - done/pending tasks by phase.
- `PROGRESS.md` - narrative progress log.
- `DECISIONS.md` - adopted/engineering/superseded decisions.
- `KNOWN_ISSUES.md` - environment, baseline defects, limitations.
- `CHECKPOINTS.md`, `CHANGELOG.md`, `SESSION_SUMMARY.md` - history.

## Current project state (2027-01-01)
- **Premium 3D tokens & visual environment + performance pass — IMPLEMENTED
  & VERIFIED LOCALLY (uncommitted, frontend visual-only).** Added device-aware
  visual quality tiers (`low/medium/high`, `?coinQuality=`/`ludo.coinQuality`
  override, reduced-motion collapse), shared bevelled `LatheGeometry` token
  pedestals + brass trim, PBR player-colour plinth materials, smooth
  selection lift/scale/ring/underglow, movement facing + sampled trail,
  capture drop/return pulse, backend-confirmed homecoming pulse, deterministic
  capture/homecoming particle bursts + expanding location rings, active-house
  accent light with smooth turn transitions, quality-gated house materials/
  ambient particles, demand-friendly beacon/ambient loops, and CSS-only board
  surface sheen/emboss/rim polish. No board geometry, coordinates, rules,
  backend, WS contracts or authoritative movement timings changed.
- **Performance follow-up (same task, 2027-01-01):** fixes the user-reported
  board-open stall and ambient stutter/lag. Board/SVG UI paints immediately;
  WebGL Canvas mount, PMREM environment rig, six procedural house builds and
  GLB loads are deferred/progressive (`scheduleIdleTask`, one house per idle
  task, GLB queue concurrency 3). `AmbientClock` drives ambient particles at
  tier FPS (`low 0 / medium 24 / high 30`, paused on hidden tabs) without a
  permanent 60 fps loop, and shadow maps are cached (`autoUpdate=false`,
  refreshed on scene/actor/house/model changes and throttled during token
  movement instead of every ambient frame). Tier detection tightened (high
  needs cores ≥ 8 and memory ≥ 8), DPR caps lowered (`0.85 / 1.0 / 1.25`,
  minimum 0.75), `stencil:false`, GLB shadow casting only on high, and the
  expensive SVG `.board-cells` drop-shadow filter removed.
  Verification: `coinVisualEnhancements.test.ts` 13/13; focused visual suite
  57/57 across 7 files (incl. `boardOrientationIntegration`); full frontend
  465 passed / 35 pre-existing stale failures across the same 12 baseline
  files (characterCoins retains its 2 pre-existing failures); `tsc --noEmit`
  clean; `vite build` succeeds (467 modules, existing chunk-size warning);
  backend domain subset 159 passed / 57 pre-existing stale gateway-rule
  failures (backend untouched); headless Chrome SwiftShader smoke of
  `cinematics-preview.html` rendered the board, houses, pedestals, tokens and
  3D canvas (quality medium, 716×716 canvas; Canvas mounted ~0.6 s after
  document load) with no runtime exceptions (only pre-existing favicon 404
  and SwiftShader ReadPixels warnings). See `CURRENT_TASK.md` top section.
  Capture sequencing: the pre-existing full-screen capture/victory cinematic
  is held by `useCinematicDirector({ hold })` for 1600 ms (and while coin
  movement is animating) after capture/finish transitions so the new 3D
  return/burst/homecoming presentation is shown first, then the cinematic;
  active beats are never interrupted, queued beats stay ordered, and the hold
  is skipped without WebGL or with reduced motion. Verified with new director
  hold test + GameScreen integration test (cinematics/quality/orientation
  62/62, `tsc` clean, `vite build` succeeds).
  Remaining limits: no
  physical-device/real-GPU FPS profiling (SwiftShader software WebGL measured
  ~11–14 fps and slow module load in this environment, not representative);
  full-match capture/homecoming motion only unit/DOM tested, not recorded
  in-browser.

## Historical project state (2026-12-29)
- **Phase 4 production hardening implemented & verified locally** (uncommitted
  work on branch `developer`). Backend: Mongo auth/session families + rotation/
  reuse revocation/logout-all/session list/revoke, match lifecycle policies
  (60s turn timeout, 60s reconnect grace, 5min offline elimination, 10min
  waiting expiry, 2min all-offline abandon, 2h max lifetime `TIME_LIMIT`,
  30min no-progress `ABANDONED`), durable worker with leases/atomic claims,
  idempotent stats projection, observability (`/health/db`, `/metrics`, redacted
  logs), GridFS avatars (2MB, PNG/JPEG/WebP), backup/restore + additive
  migration scripts. Frontend: single-flight refresh/retry, WS auth recovery,
  GameScreen/LobbyView/OnlineHub Phase 4 UX + account/security panel.
  Tests: focused backend 113 passed; full backend failure set identical to HEAD
  baseline (59 pre-existing stale 60-cell/old-rule failures). Frontend full
  Vitest 409 passed / 33 failed (baseline 395/33, identical failing set; new
  phase4 tests 14/14); `tsc --noEmit` + `vite build` pass. Deployed Render
  environment/migration not yet verified. See `CURRENT_TASK.md` top section for
  details and `DECISIONS.md`/`KNOWN_ISSUES.md` for Phase 4 decisions/limits.

## Historical project state (2026-12-25)
- **Adopted baseline:** G-2 Balanced 60 (`g2-balanced-60-v1`), H-1 balanced
  house suggestions, P-01 pairing/IDs, Parts B-E edge rules; statuses only
  `PRODUCT_CONFIRMED` / `PRODUCT_DEFAULT_ADOPTED` / `ENGINEERING_CONFIRMED`.
- **Backend tests: 181 passed** = 64 legacy (auth 28, database 19, board 5,
  dice 5, movement_and_turn 4, rules 3) + 117 new domain tests under
  `backend/tests/unit/test_arena_*.py`.
- **Domain engine COMPLETE:** `backend/app/game_engine/six_house/`
  (board.py, errors.py, models.py, dice.py, events.py, bonus.py, movement.py,
  scheduler.py, invariants.py, serialization.py, engine.py, scenarios.py,
  __init__.py). Pure Python, no FastAPI/Mongo/WS imports.
- **Environment:** Python 3.14.4 at
  `C:\Users\KISHORE S\AppData\Local\Python\pythoncore-3.14-64\python.exe`;
  Node v26.15.1 / npm 11.21.3 (use `npm.cmd`); MongoDB reachable at
  127.0.0.1:27017 (DB `ludo_battle_arena`); Docker not installed; no git repo.
- **Frontend:** untouched skeleton; `npm test` fails "No test files found";
  `npm run build` fails TS6306/TS6310 (tsconfig.node.json lacks composite).
- **Next:** Phase 6 backend -> Phase 7 realtime WS -> Phase 8 frontend ->
  Phase 9 hardening/E2E/docs.
- **3D dice (2026-12-27):** on-board WebGL overlay in
  `frontend/src/animations/dice/` (board-space seeded throw plan, calibrated
  camera homography, tumble/settle, yawed authoritative face, 2D fallback,
  lifecycle/authoritative hooks). Temporary lifecycle now holds the settled
  face 450 ms, fades/scales out over 280 ms, then HIDDEN unmounts the WebGL
  scene; result remains in the right-hand panel. 29 dice tests; `tsc` + build
  pass; full suite 205 passed / 37 pre-existing unrelated failures. See
  `.claude/knowledge/frontend-3d-dice.md` and Checkpoint 8.
- **Character coins (2026-12-27):** visual-only character upgrade wired:
  registry + `HouseCharacterCoin` in `frontend/src/animations/coins/`, Board
  token loop integrated, 24 unique 768x768 transparent WebP assets in
  `frontend/public/assets/characters/<house>/<role>.webp`, original SVG art
  pipeline in `frontend/scripts/character-art/`. Images are vector-shaded
  2.5D illustrations (AI image tool returned `Invalid credential`; no 3D
  renderer available) — replaceable file-for-file. 12 new tests;
  `tsc` + build pass; full suite 217 passed / 37 pre-existing unrelated
  failures (same 10 failed files). Gender defaults for DRAKONIS, ELDERGROVE,
  ARCANUM, IRONCLAD are pending product confirmation. See
  `.claude/knowledge/frontend-character-coins.md`,
  `docs/game-design/CHARACTER_DESIGN_SPEC.md`.
- **Canonical docs:** `docs/architecture/LUDO_GAME_RULES.md`,
  `docs/architecture/PHASE_2_GEOMETRY_AND_DECISION_PACKAGE.md`,
  `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md`,
  `docs/architecture/PHASE_3_IMPLEMENTATION_PLAN.md`.
- **Capture & victory cinematics (2026-12-28):** presentation-only module in
  `frontend/src/animations/coins/cinematics/` wired through `GameScreen.tsx`
  and `.board-surface` (DOM/SVG/CSS overlay host, synthetic WebAudio optional,
  mute preference, reduced-motion variant, live region, skip). Pure trigger
  resolver consumes authoritative `TokenCaptured`, `FriendlyFireCapture`,
  `TeamCompleted`, `TeamPlaced`, `MatchFinished` events with seq dedupe.
  Authored dialogue: 24 characters × 6 contexts = 144 lines + 6 house victory
  declarations; battle-log lines append quoted dialogue via `format.ts`.
  61 new tests (34 unit + 27 RTL); focused 73 passed (incl. format 12); full
  suite 310 passed / 37 pre-existing failures (unchanged baseline +61); `tsc`
  + `vite build` pass. Real-Chrome QA screenshots in
  `docs/screenshots/cinematics/` via dev-only `frontend/cinematics-preview.html`
  harness. See `.claude/knowledge/frontend-cinematics.md`.
- **Capture theatre upgrade (2026-12-29):** capture cinematic redesigned as a
  house-themed character-coin theatre (presentation-only, no contracts changed):
  new `CinematicCharacter.tsx` (24 roster SVG characters, `cast` / `caged`
  moods, per-house headgear/armour + per-role props, distinct eyes/expressions),
  new `HouseRealm` SVG skylines for all six houses in `CinematicArt.tsx`,
  `CaptureCinematicOverlay.tsx` now stages house realms, attacker coin with
  house sigil crest + role prop + royal crown echo, telekinetic beam/waves/
  sparks/royal crown seal, victim coin lifted then jailed behind house-crested
  bars/lock with orbiting stars, tears and "Waaah!"/"Oww!" wail; existing message
  plates (test IDs/data/text preserved), dialogue, mute/skip, reduced-motion
  static tableau and friendly-fire treatment kept. `houseStyleVars()` extended
  with victim secondary/accent/glow-rgb vars; `index.ts` exports
  `CinematicCharacter` + `HouseRealm`. Focused cinematics tests 65 passed
  (31 overlay + 34 unit); `tsc` + `vite build` pass; full suite 354 passed /
  37 pre-existing unrelated failures (same failing files as baseline). Visually
  QA'd in real Chrome via CDP at desktop + mobile + reduced-motion + all six
  house pairings.
