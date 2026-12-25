# Model Routing

## Default selection
Use the cheapest suitable model for each task:

- Simple queries / code completion → cheapest capable model.
- Complex architecture / reasoning → higher-capability model, sparingly.
- Deterministic game mechanics → NO LLM (implement in code).

## Rules
- Never use a high-capability model for a task a cheap model can handle.
- No LLM calls for board/dice/movement/rules/turn logic.
- Route application AI (if added) through this policy.

## Review
Review routing decisions before each release.
