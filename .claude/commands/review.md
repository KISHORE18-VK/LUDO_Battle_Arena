---
name: review
description: Review changes against principles, quality, security, testing, and documentation before completion.
---

# Command: /review

Purpose: Review a change set before it is considered complete.

Steps:
1. Read `.claude/rules/00-core-principles.md`, `03-code-quality.md`, `12-security.md`, `13-testing.md`, `15-error-handling.md`.
2. Check for duplicated functionality.
3. Verify tests exist and pass for meaningful functionality.
4. Verify no secrets committed.
5. Verify docs and memory updated if architecture changed.
6. Approve or request changes.

Output: Approve / request-changes with reasons.
