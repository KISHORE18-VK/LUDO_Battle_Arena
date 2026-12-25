# Tasks

## Done
- [x] Phase 0 audit (environment, repo, baseline 64 tests, frontend defects)
- [x] Phase 1 spec reconciliation + Phase 2 package (superseded by adoption)
- [x] Master directive: adopt G-2 Balanced 60, H-1 suggestions, P-01 IDs/pairing,
      all Parts B-E recommendations as `PRODUCT_DEFAULT_ADOPTED`
- [x] Canonical docs, Phase 2 package, implementation plan, decision register
      updated to only `PRODUCT_CONFIRMED` / `PRODUCT_DEFAULT_ADOPTED` /
      `ENGINEERING_CONFIRMED` statuses (no pending approvals)
- [x] Pure-Python six-house engine package
      `backend/app/game_engine/six_house/` (board, errors, models, dice,
      events, bonus, movement, scheduler, invariants, serialization, engine,
      scenarios)
- [x] Domain tests 117 new (board 16, core 42, capture/FF/bonus 14,
      scheduling/lifecycle 23, serialization/simulation 22); backend total 181
      passed; legacy 64 pass untouched

## In progress / next
- [ ] Phase 6 backend: Mongo match persistence (`matches`, `match_events`,
      `match_actions` idempotency, `matchmaking_queue`, `audit_logs`),
      in-memory repo for tests, MatchService (ArenaEngine + optimistic
      concurrency + per-match lock), invite codes/private rooms, public
      matchmaking with H-1 balanced house assignment, HTTP API, audit log
- [ ] Phase 7 realtime: WebSocket match endpoint, presence/disconnect tracking,
      60s reconnect window auto-skip sweeper, full resync, idempotent actions
- [ ] Phase 8 frontend: fix `frontend/tsconfig.node.json` composite; premium
      responsive six-house board UI + local/online play + WS client + Vitest
      tests + `npm.cmd run build` / `npm.cmd test` passing
- [ ] Phase 9: integration/E2E full-match tests, concurrency/security tests,
      live MongoDB verification, deployment docs/Docker notes, memory/docs
      final reconciliation

## Known constraints
- Docker CLI not installed (compose cannot be verified here).
- `npm` must be run as `npm.cmd` (PowerShell ps1 shim blocked).
- `@testing-library/react` / `@types/node` not installed in frontend yet.
