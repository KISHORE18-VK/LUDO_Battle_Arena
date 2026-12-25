---
name: game-engine-development
description: Develop the deterministic Ludo domain engine: board, dice, movement, rules, turn management, state.
---

# Skill: Game Engine Development

Purpose: Implement and extend the pure-Python Ludo game engine.

When to use: Adding or modifying board geometry, dice, movement, rules, turn management, or game state.

Steps:
1. Read rule 07 (game engine) and rule 08 (game rules).
2. Work in `backend/app/game_engine/` only.
3. Keep all functions pure (return new state, no mutation).
4. Support deterministic seeded dice for reproducibility.
5. Write tests under `tests/game_engine/` and `tests/unit/`.
6. Confirm variant values via `docs/game-design/rules-pending-confirmation.md`; do not invent a variant.

Constraint: Zero imports of FastAPI, React, or database drivers in the engine. No LLM for deterministic game mechanics.
