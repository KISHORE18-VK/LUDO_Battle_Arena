# Development Roadmap

Phased implementation plan for Ludo Battle Arena. Each phase builds on the
previous one and is tracked via the `.claude/memory` files.

> **Current status (2026-12-25):** The master directive's six-house, team-based
> build supersedes the older phase list below. Phase 0 audit and Phase 1
> specification reconciliation are complete; the Phase 2 geometry/edge-case
> decision package
> (`docs/architecture/PHASE_2_GEOMETRY_AND_DECISION_PACKAGE.md`) awaits
> product-owner approval. Active canonical rules:
> `docs/architecture/LUDO_GAME_RULES.md`; tracking:
> `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md`; engine/implementation
> plan: `docs/architecture/PHASE_3_IMPLEMENTATION_PLAN.md` (plan only, NOT
> AUTHORIZED until approvals). The phase list below is retained as bootstrap
> history.

## Phase 0 — Foundation (historical bootstrap)

- Repository structure, configuration, CI/CD placeholders
- Backend: FastAPI app factory, health endpoint, config/security/logging
- Frontend: React + TypeScript + Vite shell, API service, store, types
- Game engine: Board, Dice, Movement, Rules, Turn management, State (pure Python)
- Tests: 17 unit tests passing (board, dice, movement, turn, rules)
- Claude framework: rules, agents, skills, commands, workflows, knowledge,
  memory, quality, cost, hooks
- Validation: backend imports and starts; backend tests pass

## Phase 1 — Authentication & Player Profiles

- User registration / login (JWT access tokens, password hashing)
- Player profiles (name, color, avatar)
- Protected API routes
- Password reset, email verification (optional)
- Security review of auth flow

## Phase 2 — Game Engine Completion

- Capture handling, safe cells, home progression, win detection
- Configurable Ludo variants + rules-pending-confirmation list
- Deterministic replay support (seeded dice)
- Game engine test coverage (100% of domain logic)

## Phase 3 — Matchmaking & Game Rooms

- Create/join game rooms (2–4 players)
- Player sessions and reconnection
- Lobby state (waiting, ready, in-progress, finished)
- Room persistence in MongoDB

## Phase 4 — Real-time Multiplayer (WebSockets)

- WebSocket connection management
- Server-authoritative game state broadcast
- Turn validation and duplicate-action protection
- Concurrent action handling (sequencing)
- State synchronization and delta updates

## Phase 5 — Leaderboard & Rankings

- Player ELO / ranking system
- Match history
- Leaderboard API and UI

## Phase 6 — Frontend Game Client

- Board rendering (React canvas/SVG)
- Dice roll animation
- Token movement UI
- Turn indicators and game status
- Reconnection handling UI

## Phase 7 — Hardening & Observability

- Rate limiting, input validation, security headers
- Structured logging, metrics, health checks
- Integration + end-to-end tests
- Load/performance testing

## Phase 8 — Production Deployment

- Docker Compose production profile
- Reverse proxy (Nginx/TLS), secrets management
- Backup strategy for MongoDB
- CI/CD pipeline (GitHub Actions)

## Non-goals (YAGNI at bootstrap)

- Kubernetes, Kafka, Redis, microservices
- AI opponents (planned as optional Phase 9)
- Mobile native apps
- Real-money gambling features
