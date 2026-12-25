---
name: test
description: Run the full test suite (backend pytest + frontend vitest) and report results.
---

# Command: /test

Purpose: Execute all tests and report honest results.

Steps:
1. Backend: `cd backend && python3 -m pytest`.
2. Frontend: `cd frontend && npm run test` (requires Node).
3. Report pass/fail counts for each suite.
4. Update `.claude/memory/PROGRESS.md` with results.

Constraint: Report actual results; never claim unverified success.
