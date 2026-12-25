---
name: implement
description: Implement a planned feature: write code, tests, update docs and memory.
---

# Command: /implement

Purpose: Implement a planned feature following the relevant agent/skill guidance.

Steps:
1. Read `.claude/memory/CURRENT_TASK.md` and the task list.
2. Load the relevant agent and skill (progressive disclosure).
3. Implement code in the appropriate layer (domain → application → interface → infrastructure).
4. Write tests for meaningful functionality.
5. Run tests (`make test`) and verify they pass.
6. Update docs and `.claude/memory/PROGRESS.md`.
7. Request review from code-reviewer agent.

Constraint: Never duplicate existing functionality. No unverified success claims.
