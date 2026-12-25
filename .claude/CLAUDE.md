# Ludo Battle Arena — Claude Code Framework

This directory contains the complete Claude Code engineering framework for the
Ludo Battle Arena project. It is the single source of truth for how Claude
agents, skills, commands, workflows, knowledge and memory operate in this
repository.

## Operating rules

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

## Directory map

| Directory | Purpose |
|-----------|---------|
| `rules/` | Project operating rules (20 numbered rule files) |
| `agents/` | Claude Code subagent definitions (12 agents) |
| `skills/` | Reusable skill definitions (SKILL.md each, progressive disclosure) |
| `commands/` | Slash-commands (audit, plan, implement, ...) |
| `workflows/` | Multi-step workflows (new-feature, bug-fixing, ...) |
| `knowledge/` | Durable project knowledge (architecture, schema, contracts, ...) |
| `memory/` | Working memory (MEMORY.md, CURRENT_TASK.md, TASKS.md, ...) |
| `quality/` | Acceptance criteria, checklists, strategies |
| `cost/` | Budget, model routing, token optimization, usage tracking |
| `hooks/` | Hook design documentation |

## Cost target

Target budget: $2 maximum for development API usage unless changed. Prefer
open-source/local models; no LLM for deterministic game mechanics.

## How to use

- Start work by reading `.claude/memory/MEMORY.md` and `CURRENT_TASK.md`.
- Pick the rule(s) and agent(s) relevant to the task (progressive disclosure).
- Use commands in `.claude/commands/` to drive common operations.
- Record progress in `.claude/memory/` after significant work.
