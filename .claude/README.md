# Claude Framework — Ludo Battle Arena

This framework turns Claude Code into a coordinated, multi-role engineering
team for the Ludo Battle Arena project. It encodes operating rules, specialist
agents, reusable skills, slash-commands, workflows, knowledge, memory, quality
gates, cost controls and hook guidance.

## Quick start

1. Read `.claude/CLAUDE.md` (this project's operating rules).
2. Read `.claude/memory/MEMORY.md` for the current project state.
3. Select the rule(s), agent(s) and skill(s) relevant to your task.
4. Execute the task, then update `.claude/memory/` and `.claude/knowledge/`.

## Progressive disclosure

Load only what is relevant:

- Backend work → rules 04-backend, agents/backend-engineer, skills/backend-development
- Frontend work → rules 05-frontend, agents/frontend-engineer, skills/frontend-development
- Game engine → rules 07-game-engine, 08-game-rules, agents/game-engineer, skills/game-engine-development, skills/ludo-rules-validation
- Multiplayer → rules 09-multiplayer, agents/multiplayer-engineer, skills/multiplayer-development
- Database → rules 06-database, agents/database-engineer, skills/database-design
- Testing → rules 13-testing, agents/qa-engineer, skills/testing
- Security → rules 12-security, agents/security-engineer, skills/security-audit
- DevOps → rules 19-deployment, agents/devops-engineer, skills/deployment
- Architecture → rules 02-architecture, agents/architect, skills/architecture-design

## Cost awareness

See `.claude/cost/`. Default target: $2 max development API usage. Use the
cheapest suitable model; no LLM for deterministic game mechanics.
