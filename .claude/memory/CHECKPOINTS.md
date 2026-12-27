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
