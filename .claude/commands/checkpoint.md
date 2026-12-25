---
name: checkpoint
description: Create a session checkpoint: save progress, decisions, open questions to memory.
---

# Command: /checkpoint

Purpose: Maintain session checkpoints so work can be resumed.

Steps:
1. Update `.claude/memory/PROGRESS.md` with what was done.
2. Update `TASKS.md` with completed/in-progress tasks.
3. Record decisions in `DECISIONS.md`.
4. Record open issues in `KNOWN_ISSUES.md`.
5. Write a session summary in `SESSION_SUMMARY.md`.
6. Save a checkpoint marker in `CHECKPOINTS.md` with timestamp.
