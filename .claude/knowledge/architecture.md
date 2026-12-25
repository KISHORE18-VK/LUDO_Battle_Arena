# Architecture

## Layering (Clean Architecture)
Dependency direction: infrastructure → application → interface → domain.

1. **Domain** — `backend/app/game_engine/` — pure Python, zero framework imports:
   `board.py`, `dice.py`, `movement.py`, `rules.py`, `turn_manager.py`, `state.py`
   (plus approved internal scheduler/event modules only when authorized).
2. **Application** — `backend/app/modules/*` — authentication and players are
   implemented; match services/matchmaking/leaderboard are placeholders.
3. **Interface** — `backend/app/api/` — FastAPI routers under `/api/v1`.
4. **Infrastructure** — `backend/app/infrastructure/` — MongoDB client/repository
   support; WebSocket placeholder.

## Environment (verified 2026-12-25 Phase 0 audit)
- Repository: `C:\Users\KISHORE S\OneDrive\Desktop\Ludo-Battle-Arena` (no git).
- Python 3.14.4; Node v26.15.1/npm 11.21.3 available; MongoDB reachable at
  `127.0.0.1:27017` (`ping` ok; DB `ludo_battle_arena` has `users` collection);
  Docker CLI not installed.
- Backend baseline: 64 tests pass (17 engine + 28 auth + 19 database) with
  mocked DB repositories.
- Frontend baseline defects (unmodified): Vitest exits 1 (no test files);
  `npm run build` fails TS6306/TS6310 because `frontend/tsconfig.node.json`
  lacks `"composite": true`.

## Game engine independence and status
The engine runs without FastAPI, React, MongoDB or WebSockets. Existing modules
remain the unmodified generic 2–4-player FFA foundation with defects D-01..D-14.
Approved product architecture: permanent six-house board, shared team tokens,
separate scheduler, centralized bonus evaluator, RulesEngine legal authority,
validated server-authoritative orchestrator, deterministic events/replay.
Plan only: `docs/architecture/PHASE_3_IMPLEMENTATION_PLAN.md`. Phase 2 approval
package (`PHASE_2_GEOMETRY_AND_DECISION_PACKAGE.md`) awaits product-owner
approval; no implementation before geometry approval.

## Multiplayer (planned)
Server-authoritative rooms/sessions/WebSockets; reconnection window 60s with
full state restore, auto-skip current opportunity after timeout, no duplicate
dice/actions/opportunities; idempotency/versioning at application layer. No
transport/timers inside engine.

## Known configuration notes
- `docker-compose.yml` references local backend/frontend Dockerfiles; Docker CLI
  unavailable here so compose is unverified.
- No secrets in source; `.env.example` only.
