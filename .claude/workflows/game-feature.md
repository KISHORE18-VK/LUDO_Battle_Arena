---
name: game-feature
description: Workflow for game engine features: confirm rules, implement pure domain logic, test, validate.
---

# Workflow: game-feature

Steps:
1. Read rule 07 (game engine) and rule 08 (game rules).
2. Check `docs/game-design/rules-pending-confirmation.md`; confirm any variant value with product.
3. Implement in `backend/app/game_engine/` (pure Python, no framework imports).
4. Write tests under `tests/game_engine/` and `tests/unit/`.
5. `/test` (backend).
6. `/review`.
7. `/checkpoint`.

Exit criteria: Pure deterministic engine, 100% domain test coverage, no variant assumed unconfirmed.
