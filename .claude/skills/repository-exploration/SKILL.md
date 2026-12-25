---
name: repository-exploration
description: Explore the repository structure, existing files, and conventions before making changes. Progressive disclosure: load only relevant subsections.
---

# Skill: Repository Exploration

Purpose: Understand the repository layout, existing source, tests, docs, and the .claude framework before coding.

When to use: At the start of any task, and whenever entering an unfamiliar area.

Steps:
1. Read the root README.md and DEVELOPMENT_ROADMAP.md.
2. List the top-level directories (backend/, frontend/, docs/, .claude/, infrastructure/, tests/).
3. Read the relevant .claude rule(s) for the task (e.g., 04-backend, 05-frontend, 07-game-engine).
4. Read the relevant agent definition (.claude/agents/<role>.md).
5. Check .claude/memory/MEMORY.md and CURRENT_TASK.md for current state.

Output: A brief summary of relevant files, conventions, and open questions. Never assume files exist; verify by reading.

Constraint: Do not perform repository-wide analysis unless necessary. Load only relevant documentation (progressive disclosure).
