# System Components

## Backend (current)

- `app/main.py` — FastAPI app factory, health endpoints (`/`, `/health`),
  CORS and MongoDB lifespan hooks.
- `app/core/config.py` — pydantic-settings configuration.
- `app/core/security.py` — JWT create/decode utilities.
- `app/core/logging.py` — logging configuration.
- `app/api/router.py` — API v1 router assembly.
- `app/modules/authentication/` — implemented registration/login/refresh/
  logout/profile routes and service (28 tests); currently in-memory repository.
- `app/modules/players/` — implemented player profile models, MongoDB
  repository and `GET /api/v1/players/{player_id}` plus `/api/v1/health/db`
  (19 database tests use mocked collections).
- `app/modules/games/`, `matchmaking/`, `leaderboard/` — `__init__.py`
  placeholders only.
- `app/infrastructure/database/` — implemented MongoDB client, connection
  dependency and health check.
- `app/infrastructure/websocket/` — placeholder only.
- `app/game_engine/` — pure Python deterministic engine foundation
  (`board.py`, `dice.py`, `movement.py`, `rules.py`, `state.py`,
  `turn_manager.py`); currently legacy generic 2–4-player free-for-all with
  defects D-01..D-14, not the approved six-house/team engine.
- `app/shared/` — shared cross-cutting package.

## Frontend (current shell only)

- `src/main.tsx` — React entry point.
- `src/app/App.tsx` — root app shell.
- `src/services/api.ts` — fetch wrapper.
- `src/store/index.ts` — client store.
- `src/types/index.ts`, `utils/`, `hooks/` — scaffolding.
- `src/features/{authentication,lobby,game,profile,leaderboard}/index.ts` —
  placeholder exports.
- `src/components/index.ts`, `src/styles/index.css`, `src/tests/setup.ts`.
- No game UI/3D board implemented; Vitest finds no tests; `npm run build` fails
  TS6306/TS6310 due to `tsconfig.node.json` missing `composite: true`.

## Game engine (approved target architecture, pending implementation)

- `Board` — single geometry authority (permanent six-house track, starts,
  gateways, private lanes, safe cells, routes, finish).
- `Dice` — deterministic injectable RNG; server-produced.
- `Movement` — pure movement transitions (base exit, gateway entry choice,
  exact finish, stacking/occupancy edges).
- `RulesEngine` — single legality authority; shared legal-move generator.
- Scheduler / `TurnManager` — team-aware interleaved two-round opportunities,
  bonus continuation, skip/no-legal/reconnect hooks, placements/termination;
  scheduler independent from movement.
- `State` — explicit Player/Team/House/Token/GameState models with invariants,
  copy-on-write transitions, optional match-level Friendly Fire default off.
- Centralized bonus evaluator — Six → Capture → Finish priority, single extra
  roll per resolved action, all qualifying sources recorded.
- Domain events/replay — deterministic serializable events for future
  WebSocket/3D and reconnect restoration.

Detailed rules: `docs/architecture/LUDO_GAME_RULES.md`.
Plan only (not yet authorized): `docs/architecture/PHASE_3_IMPLEMENTATION_PLAN.md`.
