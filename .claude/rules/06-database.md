# Rule 06 — Database

## Technology
MongoDB (document store), planned for Phase 1+.

## Connection
Never claim connectivity unless an actual connection has been tested.
Connection string from `MONGODB_URL` env var.

## Schema
Collections (planned): `users`, `players`, `games`, `rooms`, `moves`,
`leaderboard`. Documented in `.claude/knowledge/database-schema.md`.

## Migrations
Schema changes go through `.claude/workflows/database-migration.md`.

## No Redis
Caching layer not added without demonstrated requirement.
