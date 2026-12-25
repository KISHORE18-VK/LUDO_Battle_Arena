# Technology Stack

| Layer | Technology | Version/Constraint | Verified status (2026-12-25) |
|-------|-----------|-------------------|------------------------------|
| Backend language | Python | 3.14.4 verified | Implemented foundation |
| Backend framework | FastAPI | ASGI | Implemented foundation |
| Config | pydantic-settings | env vars + .env | Implemented |
| Security | python-jose / bcrypt | JWT HS256 | Implemented auth module (in-memory repo) |
| Database | MongoDB | Motor async driver | Client/health + player repo implemented; live ping verified; app-level persistence not yet verified |
| Frontend | React + TypeScript | Vite scaffold | Shell only; build defect TS6306/TS6310 |
| Frontend build | Vite | Configured | Not passing (tsconfig.node.json composite issue) |
| Runtime tooling | Node.js / npm | v26.15.1 / 11.21.3 verified | Installed at `C:\Program Files\nodejs`; not on default PATH |
| Realtime | WebSockets | server-authoritative | Planned (not implemented) |
| Game engine | Pure Python | framework-independent | Legacy generic 2–4-player FFA foundation only; approved six-house engine pending Phase 2 approval |
| API docs | OpenAPI | FastAPI auto | Configured |
| Backend tests | Pytest | 64 tests pass (155 warnings) | 17 engine + 28 auth + 19 database |
| Frontend tests | Vitest + jsdom | Configured | No test files found (exits 1) |
| Deployment | Docker + Compose | Dockerfile references incomplete | Docker CLI not installed; unverified |

## Constraints

- No Kubernetes, Kafka, Redis or microservices without demonstrated requirement.
- $2 max development API usage; no LLM for deterministic game mechanics.
- No secrets committed; no unverified connectivity/success claims.
- Preserve the 64-test backend baseline without weakening/deleting/skipping
  tests.
