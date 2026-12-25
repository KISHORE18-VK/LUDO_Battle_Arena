# Project Overview

Ludo Battle Arena is a deterministic, server-authoritative multiplayer Ludo game.
The approved product direction is a **permanent six-house, team-based** Ludo
experience: 2–6 active teams, 1–2 players per team (max 12 players), four shared
tokens per team (max 24), optional match-level Friendly Fire, interleaved
two-round scheduling, multi-placement matches, and one shared engine for local
and online play. Inactive houses are disabled while the six-house board remains
permanent and the main track stays continuous.

Canonical rules (single source): `docs/architecture/LUDO_GAME_RULES.md`.
Decision tracking only: `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md`.
Phase 2 geometry/edge-case package (awaiting approval):
`docs/architecture/PHASE_2_GEOMETRY_AND_DECISION_PACKAGE.md`.
Implementation plan (plan only): `docs/architecture/PHASE_3_IMPLEMENTATION_PLAN.md`.

## Current state (verified 2026-12-25)

- **Phase 0 environment/repository audit: COMPLETE.**
  - Python 3.14.4; Node v26.15.1 / npm 11.21.3 at `C:\Program Files\nodejs`;
    MongoDB reachable at `127.0.0.1:27017` (`ludo_battle_arena` has `users`);
    Docker CLI not installed; repository is not a git repo.
  - Backend baseline: **64 tests pass** (17 game engine + 28 auth + 19
    database, 155 deprecation warnings).
  - Frontend baseline defects: `npm test` (Vitest) exits 1 with "No test files
    found"; `npm run build` fails TS6306/TS6310 because
    `frontend/tsconfig.node.json` lacks `composite: true`. No test/UI
    implementation exists yet.
- **Phase 1 specification reconciliation: COMPLETE (docs/memory only).**
  - Canonical rule classification: 7 `PRODUCT_CONFIRMED` (R-02, R-03, R-10,
    R-12, R-22, R-23, R-24), 6 `ENGINEERING_CONFIRMED` (R-08, R-19, R-27,
    R-28, R-29, R-30), 17 `REQUIRES_PRODUCT_CONFIRMATION`.
  - Approved: permanent six houses; 2–6 active teams; shared team tokens;
    inactive-house rules; names + palette; clockwise movement; base exit 1/6;
    exact finish; stacking/non-blockade; safe-cell protection; optional FF
    default off; capture rules; single extra-roll bonus policy; interleaved
    scheduling; placement continuation; 60s reconnect auto-skip; one engine.
- **Phase 2 geometry + edge-case decision package: PREPARED, NOT APPROVED.**
  Three geometry proposals (G-1 54, G-2 60 recommended, G-3 66), house-selection
  options H-1..H-3 (H-1 recommended), and consolidated movement/capture/
  lifecycle/ordering recommendations — all recommendations NOT APPROVED.
- **Phase 3+ implementation: NOT STARTED / NOT AUTHORIZED** until the product
  owner approves and records the remaining decisions. No application source or
  tests were changed in Phases 0–2.

## Implemented foundation (unchanged)

- Backend: FastAPI app factory, health endpoints, config/security/logging;
  authentication (28 tests, in-memory repository) and player profile module
  (19 database tests with mocked MongoDB collections); MongoDB client/
  connection/health.
- Game engine (`backend/app/game_engine/`): legacy generic 52-cell, 2–4-player
  free-for-all foundation with defects D-01..D-14 documented in
  `PHASE_3A_DISCOVERY_REPORT.md`; not the approved six-house product engine.
- Frontend: React + TypeScript + Vite shell only (App, API service, store,
  types, placeholder features); baseline build/test defects above.
- Placeholders only: games, matchmaking, leaderboard, WebSocket infrastructure.

## Not yet implemented

Six-house engine implementation, match management/persistence, realtime
WebSockets/rooms, matchmaking, leaderboard, frontend game UI/3D board, e2e/
performance/security hardening.

## Tech stack

- Backend: Python + FastAPI
- Frontend: React + TypeScript + Vite (Node 26.15.1 available; build defect
  tracked)
- Database: MongoDB (client/repository foundation; live ping verified; app-level
  integration/match persistence not yet verified)
- Realtime: WebSockets (planned)
- Game engine: pure Python (deterministic, framework-independent)
- Testing: Pytest + Vitest
- Deployment: Docker + Docker Compose (Docker CLI not installed here)

## Principles

SOLID, DRY, KISS, YAGNI, Clean Architecture, testability, security by design,
scalability and maintainability. No Kubernetes/Kafka/Redis/microservices without
demonstrated requirement. No LLM for deterministic game mechanics. $2 max
development API usage.
