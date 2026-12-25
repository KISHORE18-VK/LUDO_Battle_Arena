---
name: ludo-rules-validation
description: Validate Ludo rules assumptions against the canonical six-house decision register before coding or locking variant values.
---

# Skill: Ludo Rules Validation

Purpose: prevent implementing unapproved geometry, product behavior or generic
free-for-all defaults.

When to use: any game-rule/geometry/scheduling/capture/bonus/orchestrator change.

Steps:
1. Read `docs/architecture/LUDO_GAME_RULES.md` (canonical). Current
   classification: 7 `PRODUCT_CONFIRMED` (R-02, R-03, R-10, R-12, R-22, R-23,
   R-24), 6 `ENGINEERING_CONFIRMED` (R-08, R-19, R-27..R-30), 17
   `REQUIRES_PRODUCT_CONFIRMATION`.
2. Check `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md` for decision
   status. Approved product decisions in canonical §1.2 are not open questions.
   Pending values are in canonical §8 (P-01..P-18, B-01..B-12).
3. For pending items, read the consolidated recommendation in
   `docs/architecture/PHASE_2_GEOMETRY_AND_DECISION_PACKAGE.md`; all
   recommendations there are NOT APPROVED. Do not code them before the product
   owner approves and the canonical/register status is updated.
4. Never hard-code unapproved geometry (54/60/66, safe cells, route lengths) or
   edge cases (roll-1 choice, third-six treatment, stack/safe/home-lane edges,
   multi-teammate capture, private-lane capture, resolution order, placement
   termination). Keep Board/configuration authoritative.
5. Encode approved values centrally in Board/config/state; add unit/integration
   tests in `backend/tests/unit/` (and `integration/`); preserve 64-test backend
   baseline without weakening, deleting or skipping.
6. Update canonical rules, decision register, implementation plan progress and
   `.claude/memory/` after each approved phase/feature; record actual test
   command/result evidence.

Constraint: one shared engine for local and online; no LLM for deterministic
game mechanics; no code before Phase 2 approvals for geometry-dependent work.
