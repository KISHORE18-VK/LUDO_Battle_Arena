# Rule 14 — Performance

## Backend
- Async route handlers where I/O-bound.
- Game engine is pure computation; keep it fast and allocation-light.

## Frontend
- Lazy-load feature modules.
- Minimize bundle size.

## Database
- Index queried fields (planned).
- Avoid N+1 queries.

## No premature optimization
Measure before optimizing. No LLM for performance tuning of deterministic code.
