# Known Issues

## Environment
- Docker CLI not installed -> `docker compose up` cannot be verified here.
- npm PowerShell shim blocked; use `npm.cmd` / `node`.
- Frontend lacks `@testing-library/react` and `@types/node` (vitest + jsdom
  installed). Frontend baseline: `npm test` fails "No test files found";
  `npm run build` fails TS6306/TS6310 because `frontend/tsconfig.node.json`
  lacks `"composite": true` (to fix in Phase 8).
- No git repository initialized.
- MongoDB reachable; live DB `ludo_battle_arena` currently only has `users`.
  New collections will be created additively (non-destructive migration).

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

## Current implementation limitations (to close in Phases 6-9)
- Backend match persistence/API/WebSocket/frontend not built yet.
- Frontend build/test defects still present.
