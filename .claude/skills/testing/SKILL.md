---
name: testing
description: Write and execute backend (pytest) and frontend (vitest) tests; maintain test strategy and quality gates.
---

# Skill: Testing

Purpose: Ensure meaningful functionality is tested and verified.

When to use: Adding features, fixing bugs, preparing for release.

Steps:
1. Read rule 13 (testing) and `.claude/quality/testing-strategy.md`.
2. Backend: pytest under `tests/unit/`, `tests/integration/`, `tests/game_engine/`.
3. Frontend: vitest + jsdom.
4. Game engine: 100% domain coverage.
5. Run `make test` and report honest pass/fail counts.
6. Block release on failing tests per `.claude/quality/release-checklist.md`.

Constraint: Never claim unverified success. Report actual results.
