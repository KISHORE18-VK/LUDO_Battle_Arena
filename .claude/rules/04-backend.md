# Rule 04 — Backend

## Entry point
`backend/app/main.py` exposes `create_app()` factory and module-level `app`.

## Configuration
All config via `app/core/config.py` (pydantic-settings) from environment
variables + `.env`. Never hardcode secrets.

## Security
- `app/core/security.py` — JWT creation/validation.
- Passwords hashed (bcrypt) when auth is implemented.
- All mutable endpoints require authentication (Phase 1+).

## Modules
One package per domain: `authentication`, `players`, `games`, `matchmaking`,
`leaderboard`. Each has its own router; assembled in `app/api/router.py`.

## Database
MongoDB via an async driver (planned). No connection attempted at bootstrap.
Connectivity claims require an actual tested connection.

## Game engine
Imported by modules, never the reverse. Pure Python.

## Testing
Pytest. Unit tests in `tests/unit/`, integration in `tests/integration/`,
engine tests in `tests/game_engine/`.
