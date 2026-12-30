# Known Issues

## Environment (updated 2026-12-29)
- Docker CLI not installed -> `docker compose up` cannot be verified here.
- npm/PowerShell shims blocked by execution policy; invoke `node` directly for
  `tsc` (`node node_modules/typescript/bin/tsc`), Vitest
  (`node node_modules/vitest/vitest.mjs`) and Vite build
  (`node node_modules/vite/bin/vite.js build`).
- Frontend tests need `VITE_API_BASE_URL=http://localhost:8000` (Vitest has no
  `.env.test` while tests expect localhost:8000).
- Git repo exists (branch `developer`); Phase 4 is committed at `e0ec68c`;
  the 2026-12-30 login/profile/Online Arena UX rework, game SFX and online
  voice chat are currently uncommitted.
- Voice chat: peer-to-peer WebRTC audio mesh using public Google STUN by
  default; no TURN server is bundled, so participants behind restrictive/
  symmetric NATs may not connect. Override with `VITE_VOICE_ICE_SERVERS`
  (JSON array of `RTCIceServer`). Microphone capture requires HTTPS or
  localhost. Live mic/audio could not be verified in a real browser here;
  verification used mocked media/WebRTC plus backend signalling tests.
  Tracked legacy temp scripts `backend/.tmp_gen.py` and
  `backend/.tmp_probe.py` exist in repo; left untouched.
- Online Arena recent-battle recovery window (30 min) is enforced client-side
  against `updated_at`/`server_time`; `/api/v1/matches/me/active` itself still
  returns any active match regardless of age.
- MongoDB local at 127.0.0.1:27017 reachable (DB `ludo_battle_arena`). Deployed
  Render backend/DB could not be verified (`/health` timeout); remote
  migration/backup verification still pending approved access.

## Pre-existing baseline failures (unchanged by Phase 4; verified vs HEAD)
- Backend: 59 failures in full suite (`test_arena_board.py` 11,
  `test_arena_capture_ff_bonus.py` 9, `test_arena_engine_core.py` 22,
  `test_arena_scheduling_and_lifecycle.py` 4,
  `test_arena_serialization_and_simulation.py` 11, plus 1 each in
  `test_matches_api.py` and `test_matches_service.py`). Causes: stale 60-cell
  `g2-balanced-60-v1` assumptions vs current 78-cell `g2-balanced-78-v2` board
  and stale route assertions; identical failure set on unmodified HEAD.
- Frontend: 33 failures in full Vitest (442 tests with Phase 4, 409 pass); same
  failure set on HEAD (428 tests, 395 pass): stale 60-cell board/geometry/
  fixture expectations (`board*`, `ui`, `safeCellLayout`, `tokenPosition`,
  `characterCoins`, `localEngine`) and pre-existing dice bonus-roll/app/
  matchRoom/diceIntegration failures.
- Focused new Phase 4 tests all pass: backend focused 113 (incl. 49 new Phase 4
  + 9 realtime + existing auth/db/config/secure dice/matches_mongo); frontend
  `src/tests/phase4.test.tsx` 14/14; `tsc --noEmit` and `vite build` pass
  (existing >500 kB chunk-size warning only).

## Phase 4 limits / follow-ups
- Remote deployment, remote Mongo migration and backup verification not yet
  performed (local scripts and isolated local Mongo integration verified).
- In-process sweeper is disabled when dedicated worker is active
  (`worker_enabled` > `in_process_sweeper_enabled`); single-worker-per-lease
  design uses a 15s lease. Deployed worker/process topology needs operational
  verification.
- No TTL auto-deletion of matches/history; retention cleanup only deletes
  disposable records past cutoff.
- Pre-existing stale 60-cell test failures remain out of Phase 4 scope and
  should be addressed separately so CI can be clean.

## Product / decision blockers
- NONE. All decisions are `PRODUCT_CONFIRMED`, `PRODUCT_DEFAULT_ADOPTED` or
  `ENGINEERING_CONFIRMED`; G-2, H-1, P-01 and Parts B-E adopted baseline.

## Legacy engine defects (D-01..D-14)
- Legacy generic 2-4 player FFA modules remain untouched for compatibility and
  their 17 legacy tests still pass. New six-house engine lives separately in
  `backend/app/game_engine/six_house/`.

## Frontend 3D dice (2026-12-27)
- 36 unrelated frontend test failures are pre-existing baseline (78-cell board
  migration expectations and env/API base URL mismatches); left untouched.
- One extra failure (`onlineArea.test.tsx` host cancellation WS close check) can
  appear under the full parallel suite; the file passes 9/9 in isolation.
- Vite production build emits the >500 kB chunk-size warning (single bundle,
  includes three.js); no code splitting applied in this task.
- WebGL visual rendering was verified through camera/trajectory/silhouette math
  tests and mocked integration tests; no real-browser screenshot/E2E GPU check
  was run in this environment.
- Vitest prints "Multiple instances of Three.js" due to `@react-three/drei`'s
  nested `stats-gl` dependency resolution (`three@0.170.0` vs `0.169.0`); direct
  app deps resolve a single `three@0.169.0`.
- Legacy `.turn-card__dice` CSS rules remain inert (panel now only holds the
  dice info text); board/panel layout otherwise unchanged.
- After each roll the temporary on-board die is intentionally hidden/unmounted
  (HIDDEN phase); only the existing right-panel `Rolled N.` result remains.
  The `data-testid="dice"` wrapper stays in the DOM (hidden and without a WebGL
  canvas) to preserve the existing DOM contract and pre-existing ui tests.
- Full suite after fade-out work: 205 passed / 37 failed; all failures are in
  pre-existing unrelated board/geometry/hub/localEngine/matchRoom suites
  (board migration expectations and env URL mismatches), none in dice or
  GameScreen lifecycle tests.

## Current implementation limitations (2026-12-29)
- Phases 6-9 functionality is implemented locally (match persistence/API/WS,
  frontend, Phase 4 hardening); remote deployment verification remains open.
- Frontend build passes; test suite still has the pre-existing 33 stale
  board/fixture failures listed above.
- Remote Render backend/DB and migration still need approved access to verify.
