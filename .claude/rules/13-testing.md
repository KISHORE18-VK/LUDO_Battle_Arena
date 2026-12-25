# Rule 13 — Testing

## Test pyramid
- Unit: game engine domain, utilities (fast, many).
- Integration: API routes, module interactions.
- E2E: full flows (planned, `tests/e2e/`).
- Performance: `tests/performance/`.

## Backend
Pytest. `tests/unit/`, `tests/integration/`, `tests/game_engine/`. Run with
`make backend-test` or `python3 -m pytest`.

## Frontend
Vitest + jsdom. Run with `npm run test`.

## Coverage goal
Meaningful functionality must be tested. Game engine: 100% domain coverage.

## CI
Tests run on push/PR (`.github/workflows/` placeholder).
