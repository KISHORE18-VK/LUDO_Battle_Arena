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
- [x] Phase 6 backend: Mongo match persistence (`matches`, `match_events`,
      `match_actions` idempotency, `matchmaking_queue`, `audit_logs`),
      in-memory repo for tests, MatchService (ArenaEngine + optimistic
      concurrency + per-match lock), invite codes/private rooms, public
      matchmaking with H-1 balanced house assignment, HTTP API, audit log
- [x] Phase 7 realtime: WebSocket match endpoint, presence/disconnect tracking,
      60s reconnect window auto-skip sweeper, full resync, idempotent actions
- [x] Phase 8 frontend: fix `frontend/tsconfig.node.json` composite; premium
      responsive six-house board UI + local/online play + WS client + Vitest
      tests + `vite build` passing (pre-existing stale board tests remain)
- [x] Phase 9 local: integration/E2E full-match tests, concurrency/security
      tests, local MongoDB verification, backup/restore + additive migration
      scripts, memory/docs reconciliation; Phase 4 production hardening
      (lifecycle policies, durable worker, sessions, stats, observability,
      avatars) implemented and locally verified
- [ ] Phase 9 remote: deployed Render backend/DB verification and remote
      migration/backup run (blocked on approved access; `/health` timed out)

## Known constraints
- Docker CLI not installed (compose cannot be verified here).
- PowerShell npm shims blocked; invoke `node node_modules/...` directly.
- Deployed Render environment not reachable for verification.
- Pre-existing 60-cell stale test failures remain (59 backend, 33 frontend).
