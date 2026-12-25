# Rule 20 — Agent Coordination

## One agent per concern
Use the specialist agent matching the task (architect, backend-engineer,
frontend-engineer, game-engineer, multiplayer-engineer, ai-engineer,
database-engineer, qa-engineer, security-engineer, devops-engineer,
code-reviewer, technical-writer).

## No duplication
Never re-implement functionality another agent owns. Check `.claude/agents/`
and existing code first.

## Handoffs
When switching agents, update `.claude/memory/CURRENT_TASK.md` so context is
preserved.

## Escalation
Architectural disagreements are resolved by the architect agent + documented
decision in `.claude/memory/DECISIONS.md`.
