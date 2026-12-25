# Changelog

## Unreleased — Six-house specification reconciliation and Phase 2 package (2026-12-25)
- Phase 0 environment/repository audit completed:
  - Python 3.14.4 verified; Node v26.15.1 / npm 11.21.3 verified at
    `C:\Program Files\nodejs`; MongoDB reachable at `127.0.0.1:27017`;
    Docker CLI absent.
  - Backend baseline re-verified: **64 tests passed, 155 warnings** (17 engine +
    28 auth + 19 database).
  - Frontend baseline defects documented (unmodified): Vitest exits 1 with
    "No test files found"; TypeScript build fails TS6306/TS6310 because
    `frontend/tsconfig.node.json` lacks `composite: true`.
- Phase 1 specification reconciliation (docs/memory only):
  - Rewrote canonical `docs/architecture/LUDO_GAME_RULES.md` for the approved
    permanent six-house, team-based design (2–6 active teams, 1–2 players/team,
    max 12 players, four shared team tokens, solo/duo, inactive-house rules,
    names + palette, clockwise movement, base exit 1/6, exact finish, stacking/
    non-blockade, safe cells, optional FF default off, capture rules, single
    extra-roll bonus priority, interleaved scheduling, placement continuation,
    60s reconnect auto-skip/full restore, shared engine).
  - Reconciled classification: 7 `PRODUCT_CONFIRMED`, 6 `ENGINEERING_CONFIRMED`,
    17 `REQUIRES_PRODUCT_CONFIRMATION`.
  - Updated decision register `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md`
    (B-01..B-13, P-01..P-18, approval record, recommendations NOT APPROVED).
  - Updated `docs/architecture/PHASE_3_IMPLEMENTATION_PLAN.md` and synced
    memory/knowledge pointer docs; preserved `PHASE_3A_DISCOVERY_REPORT.md`.
- Phase 2 geometry/edge-case package prepared (NOT APPROVED):
  - Added `docs/architecture/PHASE_2_GEOMETRY_AND_DECISION_PACKAGE.md` with
    full proposals G-1 (54), G-2 (60, recommended), G-3 (66), H-1/H-2/H-3 house
    selection with H-1 recommended, and Parts B–E edge-case/ordering/lifecycle
    recommendations. All recommendations are NOT APPROVED; Phase 3+
    implementation not started/authorized.
- No backend application source or tests were modified by this docs/audit work.

## 0.1.0 — Bootstrap (historical, 2026-12-25)
- Initial repository structure from zero.
- Backend: FastAPI app factory, health endpoint, config/security/logging, game
  engine foundation, modules/infrastructure placeholders.
- Frontend: React + TypeScript + Vite shell.
- Initial tests: 17 backend unit tests passing.
- `.claude` framework created (rules, agents, skills, commands, workflows,
  knowledge, memory, quality, cost, hooks).
- Docs and config scaffolding created.


## 2026-12-25 - Master directive + Phases 3-5 domain engine
- Docs: adopted G-2/H-1/P-01/Parts B-E; status taxonomy reduced to
  PRODUCT_CONFIRMED / PRODUCT_DEFAULT_ADOPTED / ENGINEERING_CONFIRMED.
- Backend: new `app/game_engine/six_house/` package (13 modules) implementing
  the six-house team Ludo engine; 5 new test files (117 tests).
- Verified: backend 181 passed (64 legacy preserved), simulations complete.
