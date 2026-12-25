---
name: debugging
description: Debug issues across backend, frontend, and game engine using logs, tests, and reproduction steps.
---

# Skill: Debugging

Purpose: Diagnose and resolve defects efficiently.

When to use: A test fails, a feature misbehaves, or startup breaks.

Steps:
1. Reproduce the issue with a failing test or minimal repro.
2. Read relevant logs (backend stdout, browser console).
3. Isolate the domain layer (game engine is pure and easy to test in isolation).
4. Fix the root cause, not the symptom.
5. Add a regression test.
6. Verify the full test suite passes.

Constraint: Never claim a fix works unless verified by tests.
