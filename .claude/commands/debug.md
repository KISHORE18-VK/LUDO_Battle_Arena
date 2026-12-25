---
name: debug
description: Debug an issue: reproduce, isolate root cause, fix, add regression test, verify.
---

# Command: /debug

Purpose: Diagnose and resolve a defect.

Steps:
1. Reproduce the issue with a failing test or minimal repro.
2. Read logs and relevant source.
3. Isolate the domain layer (game engine is pure and testable in isolation).
4. Fix the root cause.
5. Add a regression test.
6. Run the full test suite and verify.

Constraint: Never claim a fix works unless verified by tests.
