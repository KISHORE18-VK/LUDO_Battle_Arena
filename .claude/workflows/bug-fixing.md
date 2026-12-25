---
name: bug-fixing
description: End-to-end workflow for fixing a bug: reproduce, isolate, fix, regression test, verify.
---

# Workflow: bug-fixing

Steps:
1. `/debug` — reproduce with failing test, isolate root cause.
2. Fix the root cause (not the symptom).
3. Add a regression test.
4. `/test` — full suite passes.
5. `/review` — code-reviewer approves.
6. `/checkpoint` — record fix and regression test.

Exit criteria: Original issue reproduced then resolved; regression test passes; no regressions.
