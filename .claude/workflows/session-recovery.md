---
name: session-recovery
description: Recover context after a session break: read memory, restore checkpoint, continue.
---

# Workflow: session-recovery

Steps:
1. `/resume` — read MEMORY.md, CURRENT_TASK.md, PROGRESS.md, TASKS.md.
2. Read last checkpoint in `CHECKPOINTS.md`.
3. Read open issues in `KNOWN_ISSUES.md`.
4. Continue the current task per relevant agent/skill.
5. `/checkpoint` at end of session.

Output: Restored context summary and next action.
