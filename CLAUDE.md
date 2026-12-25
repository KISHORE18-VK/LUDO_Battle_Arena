# Ludo Battle Arena — Root Claude Instructions

This file connects Claude Code to the central engineering framework and
establishes the project operating rules. It is concise by design.

## Central framework
The full framework lives in `.claude/`:
- `CLAUDE.md` — framework overview and operating rules.
- `rules/` — 20 numbered operating rules.
- `agents/` — 12 specialist agent definitions.
- `skills/` — 15 reusable skills (progressive disclosure).
- `commands/` — slash-commands (audit, plan, implement, ...).
- `workflows/` — 10 multi-step workflows.
- `knowledge/` — durable project knowledge.
- `memory/` — working state (MEMORY.md, CURRENT_TASK.md, TASKS.md, ...).
- `quality/`, `cost/`, `hooks/` — quality gates, cost controls, hook design.

## Operating rules (concise)
1. Read project instructions before coding.
2. Load only relevant documentation (progressive disclosure).
3. Use specialized agents when beneficial.
4. Never duplicate existing functionality.
5. Never invent project facts.
6. Plan significant architectural changes.
7. Write tests for meaningful functionality.
8. Review changes before completion.
9. Update knowledge when architecture changes.
10. Update memory after significant work.
11. Maintain session checkpoints.
12. Never claim unverified success.

## Cost target
$2 maximum for development API usage. No LLM for deterministic game mechanics.
No secrets committed.

## How to start
Read `.claude/memory/MEMORY.md` and `CURRENT_TASK.md`, then select the
rule(s)/agent(s)/skill(s) relevant to the task.
