---
name: resume
description: Resume work after a break: read memory, restore context, continue the current task.
---

# Command: /resume

Purpose: Resume work after a session break.

Steps:
1. Read `.claude/memory/MEMORY.md` and `CURRENT_TASK.md`.
2. Read `.claude/memory/PROGRESS.md` and `TASKS.md`.
3. Restore context from the last checkpoint (`CHECKPOINTS.md`).
4. Continue the current task per the relevant agent/skill.

Output: A restored context summary and next action.
