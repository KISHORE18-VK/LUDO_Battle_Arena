# Rule 08 — Game Rules

## Canonical source
`docs/architecture/LUDO_GAME_RULES.md` (updated 2026-12-25). Six-house team-based
design: permanent six-house board; 2–6 active teams; 1–2 players/team; max 12
players; four shared team tokens; solo/duo; inactive-house rules; clockwise;
base exit 1/6; exact finish; stacking/no blockades; safe cells protected from all
capture; FF optional match-level default off; capture multi-opponent all/atomic;
single extra-roll bonus policy (priority Six→Capture→Finish); interleaved
two-round scheduling; bonus stays with scheduled player; no legal ends
opportunity; skip current only; first team completes = 1st, match continues for
placements; completed teams removed; 60s reconnect auto-skip/full restore; local
and online share engine.

## Current classification
- **7 `PRODUCT_CONFIRMED`**: R-02, R-03, R-10, R-12, R-22, R-23, R-24.
- **6 `ENGINEERING_CONFIRMED`**: R-08, R-19, R-27, R-28, R-29, R-30.
- **17 `REQUIRES_PRODUCT_CONFIRMATION`**: remaining rules; see canonical §1.5.
- Decision tracking only: `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md`.
- Pending consolidated package: `docs/architecture/PHASE_2_GEOMETRY_AND_DECISION_PACKAGE.md`
  (G-2 60 recommended; H-1 recommended; Parts B–E; all NOT APPROVED).
- Historical Phase 3A report preserved; old first-winner-match-end, old
  three-six-not-approved, old names-not-approved and old bonus-recommendation-
  not-approved statements are superseded by canonical §1.4.

## Engine encodes rules
`RulesEngine` validates; `MovementEngine` computes pure results; scheduler/
`TurnManager` sequences opportunities; centralized bonus evaluator applies
approved policy. Existing engine is still legacy FFA foundation (D-01..D-14);
no geometry-dependent implementation until Phase 2 approval.

## Updates
When decisions are approved: update canonical + register + memory + tests first.
Never implement a NOT APPROVED recommendation; never default pending values.
Preserve 64-test backend baseline without weakening/skipping/deleting tests.
