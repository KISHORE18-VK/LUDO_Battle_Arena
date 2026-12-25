---
name: testing-and-validation
description: Workflow for testing and validation: run suites, report results, check coverage, gate release.
---

# Workflow: testing-and-validation

Steps:
1. `/test` — backend pytest + frontend vitest; report pass/fail counts.
2. Check game engine domain coverage (target 100%).
3. `/security-check` if security-relevant.
4. `/audit` for overall quality.
5. Record results in `.claude/memory/PROGRESS.md`.
6. Gate: no release with failing tests.

Exit criteria: All tests pass, results reported honestly.
