# Rule 02 — Architecture

## Layering
1. **Domain** (`backend/app/game_engine`) — pure Python, no framework imports.
2. **Application** (`backend/app/modules/*`) — use cases, orchestrates domain.
3. **Interface** (`backend/app/api/`) — FastAPI routes, OpenAPI.
4. **Infrastructure** (`backend/app/infrastructure/`) — DB, WebSocket adapters.

## Dependency rule
Dependencies point inward: infrastructure → application → domain. The domain
layer knows nothing about outer layers.

## Frontend layering
`types/` → `services/` → `store/` → `features/` → `components/` → `app/`.

## Game engine independence
The engine must run without FastAPI, React or MongoDB. It is tested directly
via pytest.

## No distributed infra without proof
No Redis, Kafka, Kubernetes or microservices until a requirement is
demonstrated and documented.
