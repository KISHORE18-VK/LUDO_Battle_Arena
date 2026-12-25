# API Contracts

## Service-level endpoints (current)

- `GET /` — service info (name, version, environment, status).
- `GET /health` — overall health including database connectivity status.

All versioned API routes are mounted under `/api/v1` in
`backend/app/api/router.py`.

### Authentication (implemented; in-memory repository as of 2026-12-25)

- `POST /api/v1/auth/register` — register a player.
- `POST /api/v1/auth/login` — returns access + refresh tokens.
- `POST /api/v1/auth/refresh` — refresh access token.
- `POST /api/v1/auth/logout` — revoke refresh token.
- `GET /api/v1/auth/me` — current authenticated player profile.
- `PUT /api/v1/auth/me` — update current player profile.
- Registration/login routes apply an in-memory rate limiter; protected routes
  use Bearer JWT.

### Players / database health (implemented)

- `GET /api/v1/players/{player_id}` — public player profile from the MongoDB
  `players` collection (mock-tested repository).
- `GET /api/v1/health/db` — MongoDB connection health check.

## Planned endpoints (NOT implemented; gated on approvals)

- Match management/rooms, matchmaking, public/private games, invite codes,
  match state/events retrieval (master Phase 6; persistence details pending).
- Gameplay actions (`roll_dice`, `move_token`, `skip_turn` and approved
  lifecycle/reconnect operations) through the server-authoritative validated
  orchestrator (engine 3F / backend Phase 6).
- Real-time WebSocket events/state sync (master Phase 7).
- Leaderboard/rankings (not implemented).

## Style and versioning

- REST over HTTP/JSON for CRUD; WebSockets for real-time game events.
- All input validated at the API boundary (Pydantic); clients never supply
  trusted dice, ownership, winner, match status or legal moves.
- OpenAPI generated automatically by FastAPI.
- Routes under `/api/v1`; breaking changes require version bump.
- Local and online modes must use the same shared engine/rules.
