# Testing Strategy

## Test pyramid
- **Unit** (most): game engine domain, utilities, pure functions. Fast, isolated.
- **Integration**: API routes, module interactions, DB layer (when implemented).
- **E2E** (fewest): full user flows (planned, `tests/e2e/`).
- **Performance**: `tests/performance/` (planned).

## Backend
Pytest under `tests/unit/`, `tests/integration/`, `tests/game_engine/`.
Game engine: 100% domain test coverage.

## Frontend
Vitest + jsdom under `src/tests/` and alongside components.

## Execution
`make test` runs backend + frontend. Report honest pass/fail counts.

## Gate
No release with failing tests.
