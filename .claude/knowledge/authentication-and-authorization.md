# Authentication and Authorization

## Status (verified 2026-12-25)

Authentication backend is implemented in `backend/app/modules/authentication/`
(28 tests passing) with JWT access/refresh tokens, bcrypt password hashing,
in-memory rate limiting on registration/login, and protected profile routes.
Persistence currently uses an in-memory repository; MongoDB persistence for auth
and refresh tokens is not yet implemented.

The player profile module exposes `GET /api/v1/players/{player_id}` through a
MongoDB repository (19 database tests use mocked collections).

## Authentication

- JWT access tokens (HS256) via `app/core/security.py`.
- Configurable expiry (default 30 minutes).
- Passwords hashed with bcrypt.
- Refresh tokens stored in memory at present.

## Authorization

- Protected endpoints require valid Bearer JWT (401 on missing/invalid/expired).
- Profile update is scoped to the authenticated player.
- Future match/gameplay actions must be server-authorized by scheduled player,
  team membership and token ownership at the orchestrator boundary; clients
  cannot assert ownership/player/dice/winner/status.

## Secrets

- `SECRET_KEY` from env var; never committed.
- Real secrets belong in a secret manager in production (not implemented).
