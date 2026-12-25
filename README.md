# Ludo Battle Arena

A deterministic, server-authoritative multiplayer Ludo game.

> **Current status (2026-12-25):** Phase 0 environment/repository audit and
> Phase 1 specification reconciliation are complete. The approved product
> direction is a permanent six-house, team-based Ludo game (2–6 active teams,
> 1–2 players/team, max 12 players, four shared team tokens, optional Friendly
> Fire, interleaved scheduling, multi-placement matches). Canonical rules:
> `docs/architecture/LUDO_GAME_RULES.md`; decision tracking:
> `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md`. The Phase 2
> geometry/edge-case package
> (`docs/architecture/PHASE_2_GEOMETRY_AND_DECISION_PACKAGE.md`) is **prepared
> but NOT APPROVED**; geometry-dependent implementation has not begun. The
> implementation sections below describe the bootstrap foundation and remain
> historical until Phase 3+ work is authorized.

> **Status at bootstrap / Foundation only.** The repository originally contained the
> application foundation (backend, frontend, game engine), the complete Claude
> Code engineering framework, tests, configuration and documentation. The full
> game (authentication, matchmaking, multiplayer, leaderboard, etc.) is NOT yet
> implemented. See `DEVELOPMENT_ROADMAP.md` for the phased implementation plan.

## What is Ludo Battle Arena?

Ludo Battle Arena is a real-time, multiplayer Ludo game where the server is
authoritative over game state. Players join rooms, roll dice, move tokens and
compete on leaderboards. The game engine is a pure, deterministic Python domain
module — independent of HTTP, databases and UI frameworks — so it can be
unit-tested, replayed and audited.

## Project structure

```
Ludo-Battle-Arena/
├── backend/              # FastAPI backend (Python)
│   ├── app/
│   │   ├── main.py               # Application factory + entry point
│   │   ├── core/                 # config, security, logging
│   │   ├── api/                  # API router assembly
│   │   ├── modules/              # auth, players, games, matchmaking, leaderboard
│   │   ├── game_engine/          # deterministic Ludo domain engine
│   │   ├── infrastructure/       # database, websocket (placeholders)
│   │   └── shared/
│   ├── tests/                    # unit, integration, game_engine tests
│   ├── pyproject.toml
│   ├── .env.example
│   └── README.md
├── frontend/             # React + TypeScript + Vite frontend
│   ├── src/
│   │   ├── app/, components/, features/, hooks/
│   │   ├── services/, store/, types/, utils/, styles/
│   │   └── tests/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   └── README.md
├── docs/                 # Engineering documentation
│   ├── architecture/, requirements/, api/, database/
│   ├── game-design/, security/, deployment/
├── infrastructure/       # docker/, scripts/
├── tests/                # e2e/, performance/
├── .claude/              # Claude Code engineering framework
├── .github/workflows/    # CI/CD (placeholder)
├── docker-compose.yml
├── .env.example
├── Makefile
├── README.md
├── DEVELOPMENT_ROADMAP.md
└── LICENSE
```

## Technology stack

| Layer | Technology | Notes |
|-------|-----------|-------|
| Backend | Python + FastAPI | ASGI web framework |
| Backend language runtime | Python 3.10+ | Tested on 3.14 |
| Frontend | React + TypeScript + Vite | Client UI |
| Database | MongoDB | Document store (planned) |
| Real-time | WebSockets | Server-authoritative multiplayer (planned) |
| Game engine | Pure Python module | Deterministic, framework-independent |
| API docs | OpenAPI (FastAPI auto) | |
| Testing | Pytest (backend), Vitest (frontend) | |
| Deployment | Docker + Docker Compose | |

Principles: SOLID, DRY, KISS, YAGNI, Clean Architecture, security by design,
scalability and maintainability. No Kubernetes, Kafka, Redis or microservices
without a demonstrated requirement.

## Prerequisites

- Python 3.10+ (3.14 tested) and pip
- Node.js 18+ and npm for the frontend (verified available here at
  `C:\Program Files\nodejs`: Node v26.15.1 / npm 11.21.3)
- MongoDB for database-backed player profile routes (verified reachable locally;
  Docker CLI not installed in this environment)

## Backend setup

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env             # adjust values; never commit secrets
python3 -m uvicorn app.main:app --reload --port 8000
```

Visit `http://localhost:8000/health` to confirm the server is running.

### Backend tests

```bash
cd backend
python3 -m pytest
```

## Frontend setup

```bash
cd frontend
npm install
npm run dev                      # http://localhost:5173
npm run test                     # vitest
```

## Docker setup

```bash
docker compose up --build
```

Runs backend, frontend and MongoDB.

## Environment configuration

Copy `.env.example` to `.env` at the repo root (and `backend/.env.example` to
`backend/.env` for the backend). All secrets must come from environment
variables; none are committed.

## Running tests

```bash
make test        # backend + frontend tests
# or individually
cd backend && python3 -m pytest
cd frontend && npm run test
```

## Development commands

See `Makefile` for `backend-start`, `backend-test`, `frontend-dev`,
`frontend-test`, `docker-up`, `docker-down`, `clean`, etc.

## Claude framework usage

This repo includes a complete Claude Code engineering framework under `.claude/`
(rules, agents, skills, commands, workflows, knowledge, memory, quality, cost,
hooks). Read `.claude/CLAUDE.md` and the root `CLAUDE.md` before making
changes. Load only the relevant rules/agents for a given task.

## Security

- Secrets are never committed.
- Report security concerns privately; do not open public issues for
  vulnerabilities.

## License

MIT License. See `LICENSE`.
