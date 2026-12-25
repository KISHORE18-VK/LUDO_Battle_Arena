# Rule 11 — API Contracts

## Style
REST over HTTP/JSON for CRUD; WebSockets for real-time game events.

## Versioning
All API under `/api/v1`.

## Documentation
OpenAPI generated automatically by FastAPI. Keep `docs/api/` in sync with code.

## Contracts
Request/response schemas defined per module. Breaking changes require a
minor/major version bump and documentation update.

## Validation
All input validated at the API boundary (Pydantic models).
