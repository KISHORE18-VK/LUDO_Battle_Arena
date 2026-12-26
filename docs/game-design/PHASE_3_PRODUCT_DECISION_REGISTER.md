# Ludo Battle Arena — Phase 3 Product Decision Register

**Status:** Reconciled to the master autonomous build directive (2026-12-25).
Only `PRODUCT_CONFIRMED`, `PRODUCT_DEFAULT_ADOPTED` and `ENGINEERING_CONFIRMED`
statuses exist. No pending approvals block implementation.
**Date:** 2026-12-25
**Canonical rule specification:** `docs/architecture/LUDO_GAME_RULES.md`
**Phase 2 decision package (adopted baseline):** `docs/architecture/PHASE_2_GEOMETRY_AND_DECISION_PACKAGE.md`
**Implementation plan:** `docs/architecture/PHASE_3_IMPLEMENTATION_PLAN.md`

This register tracks decision status only. Definitions live in the canonical
rules and the Phase 2 package. `PRODUCT_DEFAULT_ADOPTED` items were adopted as
implementation baseline by the product owner's master directive (2026-12-25),
which explicitly supersedes earlier approval gates for the G-2 geometry, H-1
house suggestions, P-01 pairing/IDs and all Parts B–E recommendations.

---

## 1. Roll-up

| Area | Total | `PRODUCT_CONFIRMED` | `PRODUCT_DEFAULT_ADOPTED` | `ENGINEERING_CONFIRMED` |
|------|-------|---------------------|---------------------------|-------------------------|
| Rules R-01..R-30 | 30 | 7 | 17 | 6 |
| Board geometry B-01..B-13 | 13 | 2 (B-03, B-13) | 11 (B-01, B-02, B-04..B-12) | — |
| Product decisions P-01..P-18 | 18 | 5 (P-02, P-06, P-12, P-13, P-14) | 13 (P-01, P-03, P-04, P-05, P-07, P-08, P-09, P-10, P-11, P-15, P-16, P-17, P-18) | — |

- `PRODUCT_CONFIRMED` rules: R-02, R-03, R-10, R-12, R-22, R-23, R-24.
- `PRODUCT_DEFAULT_ADOPTED` rules: R-01, R-04, R-05, R-06, R-07, R-09, R-11,
  R-13, R-14, R-15, R-16, R-17, R-18, R-20, R-21, R-25, R-26.
- `ENGINEERING_CONFIRMED` rules: R-08, R-19, R-27, R-28, R-29, R-30.

---

## 2. Board geometry B-01..B-13 (G-2 Balanced 78, `g2-balanced-78-v2`)

| ID | Decision | Status | Adopted value |
|----|----------|--------|---------------|
| B-01 | Main-track length | `PRODUCT_DEFAULT_ADOPTED` | N = 78 cells |
| B-02 | Indexing / topology | `PRODUCT_DEFAULT_ADOPTED` | Circular `0..77` clockwise, 6 sectors ? 13 cells, 360/78? per cell |
| B-03 | Movement direction | `PRODUCT_CONFIRMED` | Clockwise increasing index |
| B-04 | Entry gateways | `PRODUCT_DEFAULT_ADOPTED` | One designated home entry per house at `(s_h + 74) mod 78` |
| B-05 | Starts for six houses | `PRODUCT_DEFAULT_ADOPTED` | `s_h = 13h` ? `{0,13,26,39,52,65}` |
| B-06 | Home-lane geometry | `PRODUCT_DEFAULT_ADOPTED` | Private `H_h(0..5)`, length 6 per house |
| B-07 | Safe-cell positions | `PRODUCT_DEFAULT_ADOPTED` | 12 cells `{s_h, s_h+8}` = `{0,8,13,21,26,34,39,47,52,60,65,73}` |
| B-08 | Safe-cell ownership/scope | `PRODUCT_DEFAULT_ADOPTED` | Shared cells; protect all occupants incl. FF; lane exempt; leaving loses protection |
| B-09 | Gateway per house | `PRODUCT_DEFAULT_ADOPTED` | `e_h = (s_h + 74) mod 78` = `{74,9,22,35,48,61}`; adjacent to lane H0, continuous entry |
| B-10 | Finish representation | `PRODUCT_DEFAULT_ADOPTED` | `H_h(5)` = progress `q = 80`, `FINISHED`, immutable |
| B-11 | Route positions / steps | `PRODUCT_DEFAULT_ADOPTED` | 81 positions; 80 steps start?finish |
| B-12 | Symmetry | `PRODUCT_DEFAULT_ADOPTED` | `h ? h+1` adds 13 cells (60?) |
| B-13 | 2–6 teams / scaling | `PRODUCT_CONFIRMED` | Permanent six-house board; no scaling; inactive houses disabled; main track continuous |

---

## 3. Product decisions P-01..P-18

| ID | Decision area | Status | Adopted value |
|----|---------------|--------|---------------|
| P-01 | House identities/order | `PRODUCT_DEFAULT_ADOPTED` | Valkyrie→Red `VALKYRIE`, Drakonis→Blue `DRAKONIS`, Northwolf→Green `NORTHWOLF`, Eldergrove→Yellow `ELDERGROVE`, Arcanum→Purple `ARCANUM`, Ironclad→Orange `IRONCLAD`; listed order = team/schedule order |
| P-02 | Roster/config | `PRODUCT_CONFIRMED` | 2–6 active teams; 1–2 players/team; max 12; four shared tokens/team (max 24); solo/duo coexist; inactive-house rules |
| P-03 | Board geometry | `PRODUCT_DEFAULT_ADOPTED` | G-2 Balanced 78 (B-01..B-12) |
| P-04 | Base exit | `PRODUCT_DEFAULT_ADOPTED` | Exit on 1 or 6; free choice between release and existing move on 1 or 6; stacks on own start; opponent on safe start blocks; no base-exit capture |
| P-05 | Home-lane entry | `PRODUCT_DEFAULT_ADOPTED` | Pass the designated home entry beside lane H0 and continue directly into the private lane; exact finish only |
| P-06 | Exact finish | `PRODUCT_CONFIRMED` | Exact dice only; overshoot illegal |
| P-07 | Stacking/occupancy | `PRODUCT_DEFAULT_ADOPTED` | Same-team stack up to 4; per-team single token per lane cell; opponents never share; no blockades; pass-through; base-exit landing rules |
| P-08 | Safe cells | `PRODUCT_DEFAULT_ADOPTED` | 12 shared safe cells; all-occupant capture protection; occupied-by-opponent blocks landing; same-team stack allowed; no capture on safe; lane exempt |
| P-09 | Capture/FF edges | `PRODUCT_DEFAULT_ADOPTED` | Non-safe landing captures all opponents and (FF enabled) all other teammates atomically; mover excluded; lane/base exempt; ownership stable; multi-capture = one capture event |
| P-10 | Scheduling/opportunity | `PRODUCT_DEFAULT_ADOPTED` | Interleaved two rounds; duo order seeded/persisted at creation; solo same player both rounds; bonus same player; completed/placed teams removed; no-legal auto-ends; skip current only |
| P-11 | Six/consecutive six | `PRODUCT_DEFAULT_ADOPTED` | Third consecutive six cancels third move + bonus, ends opportunity, preserves earlier resolved state, resets streak; non-six resets; per-opportunity scoped |
| P-12 | Bonus triggers | `PRODUCT_CONFIRMED` | Six, opponent capture, FF capture, finish each grant an additional roll; multi-capture one event |
| P-13 | Bonus stacking | `PRODUCT_CONFIRMED` | At most one extra roll per resolved action; record all sources; priority Six→Capture→Finish; same player/opportunity; completed/winning team gets none |
| P-14 | No legal move | `PRODUCT_CONFIRMED` | Automatically ends current opportunity |
| P-15 | Skip/absence/reconnect | `PRODUCT_DEFAULT_ADOPTED` | 60 s window tracked from `max(opportunity start, offline since)`; auto-skip current opportunity; reconnect after skip resumes current opportunity; full restore; server authoritative |
| P-16 | Resolution ordering | `PRODUCT_DEFAULT_ADOPTED` | Explicit phases; roll → move → atomic capture → finish → placement → termination → bonus → bonus roll or end opportunity → scheduler |
| P-17 | House selection balance | `PRODUCT_DEFAULT_ADOPTED` | H-1 suggestions for public matchmaking: 2→{0,3}, 3→{0,2,4}, 4→{0,1,3,4}, 5→{0,1,2,3,4}, 6→all; private rooms preserve explicit houses |
| P-18 | Placements/termination | `PRODUCT_DEFAULT_ADOPTED` | First completed team = 1st, match continues; natural end when placements determined; 90-min cap via app clock; abandoned auto-skipped/ranked last; formula finished desc → progress score → seeded tie-break; explicit audited admin/time-limit termination; frozen end state |

---

## 4. Approval / adoption record

| Decision | Date | Authority | Status |
|----------|------|-----------|--------|
| P-02, P-06, P-12, P-13, P-14; B-03; B-13 structure | 2026-12-25 | Product Owner directive | `PRODUCT_CONFIRMED` |
| G-2 Balanced 78 (B-01..B-12), H-1, P-01 pairing/IDs, all Parts B–E recommendations (P-03, P-04, P-05, P-07..P-11, P-15..P-18) | 2026-12-25 | Product Owner master autonomous build directive | `PRODUCT_DEFAULT_ADOPTED` |
| R-08, R-19, R-27..R-30 | 2026-12-25 | Engineering brief | `ENGINEERING_CONFIRMED` |

---

## 5. Phase gate status

| Stage | Status | Evidence |
|-------|--------|----------|
| Phase 0 audit | COMPLETE | Environment verified; baseline 64 backend tests preserved |
| Phase 1 reconciliation | COMPLETE | Canonical rules + register + memory reconciled to adopted statuses |
| Phase 2 package | COMPLETE (ADOPTED) | `PHASE_2_GEOMETRY_AND_DECISION_PACKAGE.md` adopted baseline |
| Phase 3–5 domain engine | COMPLETE | `backend/app/game_engine/six_house/` + 117 new domain tests; full backend 181 passed |
| Phase 6 backend | IN PROGRESS | Match persistence/service/API/matchmaking |
| Phase 7 realtime | NOT STARTED | WebSocket manager/presence/auto-skip |
| Phase 8 frontend | NOT STARTED | tsconfig fix, UI, Vitest tests |
| Phase 9 hardening | NOT STARTED | E2E, concurrency, docs/deploy verification |

Legacy 64-test backend baseline remains untouched and passing.
