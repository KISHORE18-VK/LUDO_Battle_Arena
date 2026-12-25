# Game Rules

Canonical specification and decision record:
`docs/architecture/LUDO_GAME_RULES.md` (updated 2026-12-25).

The product is a **permanent six-house, team-based** Ludo game:
- 2–6 active teams; 1–2 players/team; max 12 players; four shared tokens/team
  (max 24); solo/duo coexist; inactive houses have no players/tokens/turns/
  victory/capture/blockers; main track stays continuous through inactive
  sectors; permanent board never scales.
- Approved names: Valkyrie, Drakonis, Northwolf, Eldergrove, Arcanum, Ironclad;
  palette Red, Blue, Green, Yellow, Purple, Orange; natural pairing/order is
  proposed only (P-01 pending).
- Clockwise movement; base exit die 1 or 6; private home lane entry choice;
  exact finish/overshoot illegal; same-team stacking/no blockades/pass-through;
  safe cells protected from all capture; FF optional match-level default off,
  team-identity, no self-capture; multi-opponent capture all/atomic; one bonus
  extra roll per resolved action with priority Six→Capture→Finish, all sources
  recorded, same scheduled player; no legal move ends opportunity; interleaved
  two-round schedule; bonus stays within opportunity; skip current opportunity;
  first completed team is 1st and match continues for placements; completed
  teams removed; 60s reconnect auto-skip with full authoritative restore.

**Rule classification:** 30 rules — **7 `PRODUCT_CONFIRMED`** (R-02, R-03,
R-10, R-12, R-22, R-23, R-24), **6 `ENGINEERING_CONFIRMED`** (R-08, R-19,
R-27, R-28, R-29, R-30), **17 `REQUIRES_PRODUCT_CONFIRMATION`**.

**Pending approvals:** geometry B-01..B-12 (G-2 recommended NOT APPROVED);
P-01 pairing/order; P-03; P-04/P-05/P-07/P-08/P-09/P-10/P-11/P-15 residual;
P-16; P-17 house selection; P-18 placements/termination. Consolidated package:
`docs/architecture/PHASE_2_GEOMETRY_AND_DECISION_PACKAGE.md`. Tracking only:
`docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md`.

## Engine status
- Current engine (`backend/app/game_engine/`) remains the unmodified generic
  2–4-player free-for-all foundation with defects D-01..D-14
  (`PHASE_3A_DISCOVERY_REPORT.md`); no six-house/team/FF/bonus/scheduling code.
- Implementation plan: `docs/architecture/PHASE_3_IMPLEMENTATION_PLAN.md`
  (plan only; Phase 3+ not authorized until Phase 2 approvals recorded).

Constraint: never implement a NOT APPROVED recommendation or generic 52-cell
free-for-all default; never infer player-approved behavior from engineering
requirements.
