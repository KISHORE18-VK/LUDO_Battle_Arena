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

## Current implementation limitations (to close in Phases 6-9)
- Backend match persistence/API/WebSocket/frontend not built yet.
- Frontend build/test defects still present.
