# Deployment Architecture

## Verified local environment (2026-12-25 Phase 0 audit)

- Python: 3.14.4 at
  `C:\Users\KISHORE S\AppData\Local\Python\pythoncore-3.14-64\python.exe`
  (Windows `python`/`python3` store shims do not work).
- Node.js v26.15.1 and npm 11.21.3 at `C:\Program Files\nodejs`; use
  `node.exe`/`npm.cmd` (PowerShell `npm.ps1` may be blocked by execution
  policy); not on default PATH in all shells.
- MongoDB: reachable at `mongodb://127.0.0.1:27017`; `ping` returned
  `{ok: 1.0}`; database `ludo_battle_arena` currently has collection `users`.
- Docker CLI: not installed. `docker compose`/container deployment is therefore
  unverified.

## Local development commands

- Backend tests: from `backend/`,
  `& 'C:\Users\KISHORE S\AppData\Local\Python\pythoncore-3.14-64\python.exe' -m pytest`
  → 64 passed, 155 warnings (17 engine + 28 auth + 19 database).
- Backend server: `python -m uvicorn app.main:app --reload --port 8000`.
- Frontend: `npm.cmd install`, `npm.cmd run dev` (port 5173); baseline
  `npm.cmd run test` fails with no test files, and `npm.cmd run build` fails
  TS6306/TS6310 due to `frontend/tsconfig.node.json` missing `composite: true`.

## Docker Compose (configured, unverified)

- `docker-compose.yml` defines backend (FastAPI, port 8000), frontend (Vite,
  port 5173) and `mongo` (`mongo:7-jammy`, port 27017, volume `mongo_data`).
- The compose file references `../infrastructure/docker/{backend,frontend}/
  Dockerfile`; those Dockerfiles are not present in the audited tree, so
  `docker compose up --build` would need repair and cannot be verified here
  because Docker is unavailable.

## Production (planned; NOT production-ready)

- Reverse proxy/TLS, secrets management, MongoDB backups, CI/CD pipeline,
  observability, rate limiting and security hardening are not implemented.
- Match/realtime/frontend game phases (master Phases 6–9) remain unimplemented;
  Phase 2 geometry/decision approval is still pending.
- No Kubernetes/Kafka/Redis/microservices without demonstrated need.
