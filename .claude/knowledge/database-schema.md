# Database Schema

## Implementation status (verified 2026-12-25 Phase 0 audit)

- MongoDB driver/client integration (Motor) is implemented in
  `app/infrastructure/database/`.
- A live MongoDB server is reachable at `127.0.0.1:27017`; `ping` returned
  `{ok: 1.0}`. The database `ludo_battle_arena` currently contains only a
  `users` collection (no match/game/event collections yet).
- Authentication (`app/modules/authentication/`) still uses its in-memory
  repository; refresh tokens/credentials are not yet persisted in MongoDB.
- The public player-profile repository (`app/modules/players/`) uses MongoDB
  collection `players`, but its unit tests use mocked collections. App-level
  end-to-end persistence against live MongoDB has not been verified.
- Match/config/team/player/game-state/event/placement persistence is NOT
  implemented (planned master Phase 6).

## Connection

- URL from `MONGODB_URL` env var (default `mongodb://localhost:27017`).
- Database name from `MONGODB_DATABASE` env var (default `ludo_battle_arena`).
- Managed by `MongoDBClient` singleton (`app.infrastructure.database.client`).
- Connected via FastAPI lifespan; disconnected on shutdown. Startup tolerates
  an unavailable database and reports status through health endpoints.
- Health check: `GET /health` and `GET /api/v1/health/db` return connection
  status.

## Implemented collection: players

Account and player profile information (`PlayerDocument` in
`app/modules/players/models.py`).

**Document structure:**
- `player_id` (string, unique, indexed) — stable application-generated ID
- `username` (string, unique, case-insensitive index)
- `email` (string, unique, case-insensitive index)
- `password_hash` (string, bcrypt)
- `display_name` (string, optional)
- `avatar_url` (string, optional)
- `account_status` (string, indexed; "active"/"suspended"/"deleted")
- `created_at` (UTC datetime)
- `last_active_at` (UTC datetime, optional)
- `match_stats` (embedded: games_played, wins, losses)
- `win_stats` (embedded: total_wins, win_percentage)
- `ranking` (integer, optional)

**Indexes (`ensure_indexes`, idempotent):**
- Unique index on `player_id` (`ux_players_player_id`)
- Unique index on `username` with case-insensitive collation strength 2
  (`ux_players_username`)
- Unique index on `email` with case-insensitive collation strength 2
  (`ux_players_email`)
- Index on `account_status` (`ix_players_account_status`)

**Repositories:**
- `MongoDBPlayerRepository` — Motor-based async data access for public profiles
- In-memory auth repository under `app/modules/authentication/repository.py`

**Design notes:**
- Authentication data and public profile share the same logical player model
  for now; the auth repository has not yet been switched to MongoDB.
- UTC timestamps only.
- Stable `player_id` (UUID string) used as application key; MongoDB `_id` is
  opaque.
- No embedding of unlimited game history (avoids the 16 MB document limit).

## Planned match persistence (approved requirements; NOT yet implemented)

- Store matches, match configuration, teams/players, authoritative game state,
  domain events and placements.
- Keep domain-event history in a separate collection from the match document
  because of MongoDB's 16 MB document limit.
- Add indexes for match ID, invite code, player membership, match status and
  matchmaking.
- Use non-destructive migrations; never delete or weaken existing baseline
  tests.
- Match/lifecycle/placement schema details remain gated on pending product
  decisions P-16/P-18.
