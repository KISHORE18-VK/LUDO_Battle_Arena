---
name: backend-development
description: Develop backend features: FastAPI routes, modules, configuration, security, and backend tests.
---

# Skill: Backend Development

Purpose: Implement backend functionality for Ludo Battle Arena.

When to use: Adding or modifying API routes, modules, config, security, or backend tests.

Steps:
1. Read rule 04 (backend) and rule 12 (security).
2. Use `app/core/config.py` for all configuration (env vars, never hardcoded secrets).
3. Assemble routes in `app/api/router.py` under `/api/v1`.
4. Keep domain logic in the game engine; never import FastAPI into `app/game_engine/`.
5. Write tests under `tests/unit/` or `tests/integration/`.
6. Verify `python3 -m uvicorn app.main:app` starts and `python3 -m pytest` passes.

Constraint: Never claim database connectivity unless an actual connection has been tested.
