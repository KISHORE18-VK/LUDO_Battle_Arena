# Ludo Battle Arena — Canonical Game Rules (Six-House Team Design)

**Status:** Reconciled to the master autonomous build directive (2026-12-25).
Only `PRODUCT_CONFIRMED`, `PRODUCT_DEFAULT_ADOPTED` and `ENGINEERING_CONFIRMED`
statuses exist; there are no pending product approvals. The directive adopts the
Phase 2 package (G-2 Balanced 78 geometry, H-1 balanced house suggestions and
all Parts B–E recommendations) as the implementation baseline.
**Date:** 2026-12-25
**Scope:** Rules that drive the pure Python game engine in `backend/app/game_engine/`.
**Supersedes:** the earlier generic 52-cell / 2-or-4-player free-for-all record
(rejected), the earlier Phase 3B blocked-state report (stale after the
product-owner directive recorded below), and every prior provisional rule/status
statement that conflicts with this record. `PHASE_3A_DISCOVERY_REPORT.md` remains
historical evidence and is not modified.

**Supporting records (not duplicate rule definitions):**
- Decision tracking only: `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md`
- Phase 2 geometry + consolidated edge-case decision package (adopted baseline):
  `docs/architecture/PHASE_2_GEOMETRY_AND_DECISION_PACKAGE.md`
- Phase 3C–3F implementation plan: `docs/architecture/PHASE_3_IMPLEMENTATION_PLAN.md`
- `docs/game-design/rules-pending-confirmation.md` is a pointer only.

---

## 1. Authority, classification and current decision state

The authoritative product is a **permanent six-house, team-based Ludo game**
with shared team tokens, solo/duo teams, interleaved two-round scheduling,
optional Friendly Fire, a single-extra-roll bonus stacking policy, multiple
placements and team-level victory. Generic 2/4-player free-for-all Ludo must not
be used as an implicit baseline.

### 1.1 Rule classification taxonomy

| Classification | Meaning | Approval authority |
|----------------|---------|--------------------|
| `PRODUCT_CONFIRMED` | Complete player-facing behavior is established by the product owner. | Product owner |
| `ENGINEERING_CONFIRMED` | Technical/architecture requirement fixed by the engineering brief; not a player-approved gameplay rule by itself. | Engineering brief |
| `PRODUCT_DEFAULT_ADOPTED` | Player-facing behavior adopted as the implementation baseline by the product owner's master directive (2026-12-25); binding, no further approval required. | Product owner directive |

`ENGINEERING_CONFIRMED` never implies product approval of a game rule.

### 1.2 Approved product decisions (confirmed; do not re-ask)

| Area | Approved decision |
|------|-------------------|
| Board persistence | The board always contains six permanent houses. Board geometry does not change with the number of active teams. |
| Roster | Minimum 2 active teams, maximum 6; 1–2 players per team; maximum 12 players; four shared tokens per team; maximum 24 tokens. Solo and duo teams may coexist. |
| Inactive houses | No assigned players, no playable tokens, no turns, no victory eligibility, cannot capture or be captured, cannot create blockers or gaps. Main-track cells remain continuous and traversable; the inactive house base and private lane are unavailable. Main-track cells are never removed because a house is inactive. |
| House selection (P-17, H-1) | Players may select any available house; selected houses are distributed as evenly as possible; a player's selected house is never silently changed. Public matchmaking uses deterministic balanced suggestions H-1: `2→{0,3}`, `3→{0,2,4}`, `4→{0,1,3,4}`, `5→{0,1,2,3,4}`, `6→all`. Private rooms preserve explicit houses and never remap them. `PRODUCT_DEFAULT_ADOPTED`. |
| House identities (P-01) | Approved names and palette with the natural listed-order pairing adopted as the stable default: Valkyrie→Red (`VALKYRIE`), Drakonis→Blue (`DRAKONIS`), Northwolf→Green (`NORTHWOLF`), Eldergrove→Yellow (`ELDERGROVE`), Arcanum→Purple (`ARCANUM`), Ironclad→Orange (`IRONCLAD`). Stable IDs and single central configuration. |
| Visual direction | Premium 3D fantasy Ludo board with six distinct bases, house-specific home lanes, recognizable tokens, continuous central track, clearly identifiable safe cells, readable game presentation; browser + mobile; future 3D. |
| Movement direction | Clockwise. Forward-only route movement; tokens cannot move backwards or enter another team's private lane. |
| Board/route structure (G-2 Balanced 78, adopted) | `N = 78` main-track cells `0..77` clockwise in six sectors of 13 cells (60? per sector, 4.615? per cell), matching the six 3 x 6 corridor U-tracks. House `h` start `s_h = 13h` = `{0,13,26,39,52,65}`; designated home entry `e_h = (s_h + 74) mod 78` = `{74,9,22,35,48,61}`; private home lane `H_h(0..5)` of length 6 with finish `H_h(5)`; **81 route positions** (`q = 0..74` main track, `q = 75..79` lane, `q = 80` finish), **80 steps** start?finish; rotation `h?h+1` adds 13 cells. `PRODUCT_DEFAULT_ADOPTED`. |
| Safe cells (G-2, adopted) | 12 shared safe cells: each house start and its fourth-box star cell `{s_h, s_h + 8}` = `{0,8,13,21,26,34,39,47,52,60,65,73}`. Safe cells protect every occupant (including from Friendly Fire capture); leaving a safe cell loses protection. Safe cells never block passing. Occupied safe-cell landing by an opponent is illegal; same-team stacking is allowed; no capture occurs on a safe cell. Home lanes are exempt from all capture. `PRODUCT_DEFAULT_ADOPTED`. |
| Stacking (P-07, adopted) | Same-team tokens may stack (up to the four team tokens; home-lane stacking allowed). Opponent tokens can never share a cell with another team's tokens. Stacks never form blockades: opponents pass through any occupied intermediate cell. Base exit stacks on a team-occupied own start cell. |
| Home-lane entry (P-05, adopted) | The common outer route runs clockwise from each house start to its designated home-entry track cell (beside lane `H_h(0)`). A move that reaches or passes that entry continues directly into the private lane (`q = 75 + lane_index`); the token never takes another outer loop and the start cell is never used as the home-entry destination. Exact dice are required to finish and overshooting the finish is illegal. Private lanes admit only the owning team's tokens. `PRODUCT_DEFAULT_ADOPTED`. |
| Finishing | Exact dice value is required to finish a token. Overshooting the finish (lane position `j` with `j + d > 5`) is illegal. Finished tokens are immutable. |
| Token ownership | Four tokens belong to each team, not to individual players. Solo/duo players operate their team's shared tokens during their scheduled opportunities. Captured tokens return to their own team base and ownership never changes. |
| Token lifecycle | `BASE`, `MAIN_TRACK`, `HOME_LANE`, `FINISHED`; explicit models and validated transitions. Inactive teams cannot own playable tokens. |
| Base exit (P-04, adopted) | A token may leave base only on a roll of 1 or 6, landing on its house start cell (`q = 0`). On a 1 or 6 the player chooses freely between releasing a base token and moving any existing eligible token (roll-1 choice adopted). A team start cell is safe: own-team tokens stack there, an opponent on the start cell blocks base exit (no capture from base exit), and leaving base never captures. The six bonus applies only when the move was resolved with a six. `PRODUCT_DEFAULT_ADOPTED`. |
| Six & consecutive sixes (P-11, adopted) | A six grants one bonus roll to the same scheduled player. On the third consecutive six of an opportunity the third-six move (and its bonus) is cancelled, the current opportunity ends, and earlier resolved moves remain permanently; the streak then resets. A non-six roll always resets the streak to zero. The streak is scoped to one opportunity and is persisted. `PRODUCT_DEFAULT_ADOPTED`. |
| Capture — normal | An eligible opponent token on the destination is returned to its own team's base. Multiple eligible opponent tokens on a destination are captured. Resolution is deterministic and atomic. Capture is determined by team identity, not player identity. Safe-cell protection applies. |
| Friendly Fire (P-09, adopted) | Optional match-level setting, disabled by default. When enabled, landing on a non-safe main-track cell captures every other teammate token on that cell atomically together with any opponent tokens there; the mover never captures itself. Safe cells protect all occupants from Friendly Fire. Private home lanes and base exit are exempt. Disabled: teammates may share cells with no capture. Ownership never changes; captured tokens return to their own team base. `PRODUCT_DEFAULT_ADOPTED`. |
| Capture bonus accounting | A resolved capture grants the capture bonus source once per resolved action (opponent capture and Friendly Fire capture sources are recorded separately when both occur). Capturing multiple tokens in one action is one capture event for bonus purposes. `PRODUCT_CONFIRMED`. |
| Bonus sources | Four source concepts: Six, Opponent capture, Friendly Fire capture, Homecoming/finishing. A six grants another roll; any capture event grants another roll; finishing a token grants another roll. |
| Bonus stacking | Only **one additional roll per resolved action** regardless of how many sources qualify; never three rolls. Record all qualifying sources. Priority: **Six → Capture → Finish**. Extra rolls remain with the same scheduled player. A winning/completed team receives no further action or bonus roll. |
| Scheduling | Interleaved by round. Each active team gets one scheduled opportunity per round across two rounds: Round 1 first participant of every active team, Round 2 second participant. Duo teammates each receive one opportunity; a solo player represents the team in both rounds. Only active teams participate; completed teams are removed from future scheduling. |
| Opportunity lifecycle (P-10/P-16, adopted) | Explicit phases: `AWAITING_ROLL → AWAITING_MOVE → RESOLVING_ACTION → RESOLVING_CAPTURE → CHECKING_FINISH → CHECKING_PLACEMENTS → EVALUATING_BONUS → (bonus roll back in the same opportunity | OPPORTUNITY_COMPLETE → next scheduled opportunity) → MATCH_COMPLETE`. Exact order: roll → move → atomic capture → finish → placement check → termination check → bonus evaluation → bonus roll or end opportunity → scheduler advance. Bonus rolls stay with the same scheduled player and never create a new opportunity. No legal move automatically ends the current opportunity. Skip/auto-skip consumes only the current opportunity. Completed/placed teams are removed from scheduling. `PRODUCT_DEFAULT_ADOPTED`. |
| Victory / placements (P-18, adopted) | A team completes victory when all four shared tokens are `FINISHED`; the first team to do so is first place and the match continues for remaining placements. Natural end occurs when all teams are placed or only one non-abandoned unfinished team remains (it receives the next place as `REMAINING`). Abandoned teams are auto-skipped and ranked after playing teams by deterministic formula (`ABANDONED`), not silently removed. Default time cap is 90 minutes (5400 s); the application clock invokes engine termination at the limit (`TIME_LIMIT`), no timers exist in the engine. Admin termination (`ADMIN`) is explicit and audited with actor. Unfinished ranking: finished tokens descending, then progress score (`BASE=0`; main `q+1`; lane `N+1+j`; finished `N+L+1` = 67), then seeded tie-break draw fixed at match creation. A completed/terminated match is frozen. `PRODUCT_DEFAULT_ADOPTED`. |
| Reconnection (P-15, adopted) | Online reconnection window is 60 seconds, tracked from `max(opportunity start, offline since)` by an application/server sweeper (no timers in the engine). After 60 s offline, the server auto-skips the disconnected player's current opportunity (`DISCONNECT_TIMEOUT`) while preserving authoritative state; a reconnect after the skip resumes at the current scheduled opportunity. Never duplicate dice/actions/opportunities. Reconnect restores full authoritative state and event history; server state remains authoritative; stale/duplicate client actions are rejected via idempotency keys and versions. `PRODUCT_DEFAULT_ADOPTED`. |
| Game modes | Local and online play share one engine/rules. Online includes private rooms, invitation codes, public matchmaking, reconnection and authoritative state. |

### 1.3 Engineering decisions (fixed technical requirements)

- Game engine is pure Python with no FastAPI, MongoDB, WebSocket, React or
  frontend dependency.
- `Board` is the single geometry authority for topology, coordinates, starts,
  gateways, private lanes, safe positions, route progress, destinations and
  finish positions.
- Explicit Player, Team/House, Token and GameState models; team-aware ownership
  and scheduling validation.
- Deterministic dice abstraction with injectable randomness; server produces
  dice results; clients never supply trusted dice.
- `RulesEngine` is the single legality authority. Legal-move generation shares
  the same legality predicate as validation/execution.
- A validated public orchestrator (`roll_dice`, `move_token`, `skip_turn`) is
  server-authoritative and never trusts client-supplied ownership, current
  player, dice, winner, match status or legal moves.
- Copy-on-write/immutable-style state transitions; central invariants after
  every accepted action; rejected actions leave original state unchanged.
- Deterministic domain events suitable for future WebSocket broadcast and 3D
  animation; no transport/persistence/timer code inside the engine.
- Scheduler/scheduling must be built independently from movement logic; bonus
  evaluation must be centralized (not duplicated across movement/capture/turn
  modules).
- Preserve existing 64-test backend baseline without weakening/deleting/skipping
  tests; compatibility migrations require an explicit documented approach.
- No LLM usage for dice, movement, capture, scheduling, legal moves, victory or
  ordinary matchmaking; normal gameplay deterministic and inexpensive.

### 1.4 Master-directive adoption record (2026-12-25)

The product owner's master autonomous build directive instructs the team to
treat the Phase 2 package as adopted baseline without re-approval:

- **Geometry G-2 Balanced 78** (`BOARD_VERSION = g2-balanced-78-v2`):
  full six-corridor topology (78 cells, 0..77 clockwise, 6 sectors ? 13
  cells, starts 13h, home entries (s_h+74) mod 78, safe cells
  {s_h, s_h+8}, lane length 6, finish H_h(5), 81 route positions, 80 steps).
- **House selection H-1**: balanced active-house suggestions 2→{0,3},
  3→{0,2,4}, 4→{0,1,3,4}, 5→{0,1,2,3,4}, 6→all for public matchmaking;
  private rooms keep explicit selections.
- **P-01 pairing/IDs**: Valkyrie→Red (`VALKYRIE`), Drakonis→Blue
  (`DRAKONIS`), Northwolf→Green (`NORTHWOLF`), Eldergrove→Yellow
  (`ELDERGROVE`), Arcanum→Purple (`ARCANUM`), Ironclad→Orange (`IRONCLAD`).
- **Parts B–E recommendations:** roll-1 base-exit choice; continuous home-entry lane
  entry (exact finish); third consecutive six cancels the third-six move and
  bonus, ends the opportunity, preserves prior moves, resets streak; stack cap
  4 per team, per-team single token per lane cell, safe-cell occupancy rules,
  base-exit stacking/blocking without capture; multi-teammate Friendly Fire
  capture on non-safe cells, private-lane exemption; seeded/persisted duo
  teammate order; reconnect-after-skip resumes current opportunity; 90-minute
  time cap via application clock; abandoned teams auto-skipped and ranked
  `ABANDONED`; deterministic placement/progress formula; seeded tie-break;
  audited admin/time-limit termination; explicit resolution phase order.
- Therefore every item carrying `PRODUCT_DEFAULT_ADOPTED` in this document is
  binding implementation baseline. Only the statuses `PRODUCT_CONFIRMED`,
  `PRODUCT_DEFAULT_ADOPTED` and `ENGINEERING_CONFIRMED` are used.

Superseded / rejected defaults:

- Generic 52-cell track, 2-or-4-player free-for-all, four-player starts, eight
  safe cells and 57-step route: **REJECTED**, never to be reused implicitly.
- Historical geometry proposals G-A (60-cell) and G-B (54-cell) recorded during
  the earlier consolidation pass: superseded, illustrative only; never implemented.
- Geometry G-2 Balanced 78 is adopted (`PRODUCT_DEFAULT_ADOPTED`); G-1 and G-3
  are not used.
- H-1 balanced suggestions, the P-01 pairing/IDs and all Part B–E edge
  recommendations are adopted (`PRODUCT_DEFAULT_ADOPTED`).
- Old rule "match ends immediately on first winner": **SUPERSEDED** by approved
  placement continuation (Section 1.2 and R-26).
- Old rule "three-consecutive-six forfeiture rejected": **SUPERSEDED** — the
  three-consecutive-six penalty is approved and the third-six handling/reset is
  adopted (`PRODUCT_DEFAULT_ADOPTED`, R-21).
- Old recommendation "at most one extra roll per resolved action rejected":
  **SUPERSEDED** — now approved with priority Six → Capture → Finish.
- Old statements "names not approved", "Friendly Fire default off pending" and
  "house pairing/order pending": superseded by Section 1.2; names, palette,
  pairing/order and IDs are settled.
- There are no pending product decisions; the decision register uses only
  `PRODUCT_CONFIRMED`, `PRODUCT_DEFAULT_ADOPTED` and `ENGINEERING_CONFIRMED`.

### 1.5 Current classification counts

- **Rules R-01..R-30:** 30 total — **7 `PRODUCT_CONFIRMED`** (R-02, R-03, R-10,
  R-12, R-22, R-23, R-24), **6 `ENGINEERING_CONFIRMED`** (R-08, R-19, R-27,
  R-28, R-29, R-30), **17 `PRODUCT_DEFAULT_ADOPTED`** (R-01, R-04, R-05, R-06,
  R-07, R-09, R-11, R-13, R-14, R-15, R-16, R-17, R-18, R-20, R-21, R-25, R-26).
- **Board geometry B-01..B-13:** all resolved — B-03/B-13 `PRODUCT_CONFIRMED`,
  B-01, B-02, B-04..B-12 `PRODUCT_DEFAULT_ADOPTED` (G-2 Balanced 78).
- **Product decisions P-01..P-18:** P-02, P-06, P-12, P-13, P-14
  `PRODUCT_CONFIRMED`; P-01, P-03, P-04, P-05, P-07, P-08, P-09, P-10, P-11,
  P-15, P-16, P-17, P-18 `PRODUCT_DEFAULT_ADOPTED`. No undecided items.

---

## 2. Rule summary (R-01 .. R-30)

| ID | Rule | Classification | Depends on |
|----|------|----------------|------------|
| R-01 | House identities, names, colours, pairing and order | PRODUCT_DEFAULT_ADOPTED | R-02, R-04 |
| R-02 | Team/player configuration, membership and inactive houses | PRODUCT_CONFIRMED | R-01, R-17 |
| R-03 | Shared team tokens and ownership | PRODUCT_CONFIRMED | R-08, R-28 |
| R-04 | Board topology, main-track length and indexing | PRODUCT_DEFAULT_ADOPTED | R-05, R-06, R-07 |
| R-05 | House starting positions, symmetry and active-house mapping | PRODUCT_DEFAULT_ADOPTED | R-04, R-06 |
| R-06 | House route, private home lane, gateway and entry/finish positions | PRODUCT_DEFAULT_ADOPTED | R-04, R-05, R-11, R-12 |
| R-07 | Safe-cell set and scope | PRODUCT_DEFAULT_ADOPTED | R-04, R-05, R-14, R-16 |
| R-08 | Token lifecycle states, invariants and finished immutability | ENGINEERING_CONFIRMED | R-03, R-06, R-28 |
| R-09 | Base-exit requirement and landing interactions | PRODUCT_DEFAULT_ADOPTED | R-05, R-06, R-19, R-20 |
| R-10 | Forward-only route movement | PRODUCT_CONFIRMED | R-04, R-06, R-11, R-12 |
| R-11 | Home-lane entry choice, boundary and overshoot | PRODUCT_DEFAULT_ADOPTED | R-06, R-10 |
| R-12 | Exact finishing and finish overshoot | PRODUCT_CONFIRMED | R-06, R-10, R-26 |
| R-13 | Stacking, occupancy and non-blockade | PRODUCT_DEFAULT_ADOPTED | R-07, R-14, R-15, R-16 |
| R-14 | Safe-cell protection, occupancy and coexistence | PRODUCT_DEFAULT_ADOPTED | R-07, R-13, R-15, R-16 |
| R-15 | Capture resolution, multi-capture and atomicity | PRODUCT_DEFAULT_ADOPTED | R-03, R-07, R-13, R-14, R-16, R-28 |
| R-16 | Friendly Fire configuration and teammate capture | PRODUCT_DEFAULT_ADOPTED | R-03, R-05, R-07, R-13, R-14, R-15, R-22 |
| R-17 | Team-aware interleaved two-round scheduling | PRODUCT_DEFAULT_ADOPTED | R-01, R-02, R-18, R-25, R-27 |
| R-18 | Definition and lifecycle of a playing opportunity | PRODUCT_DEFAULT_ADOPTED | R-17, R-20, R-21, R-22, R-23, R-24, R-25 |
| R-19 | Dice validity and deterministic generation | ENGINEERING_CONFIRMED | R-20, R-28 |
| R-20 | Turn action sequence and resolution ordering | PRODUCT_DEFAULT_ADOPTED | R-09..R-12, R-17..R-25, R-27 |
| R-21 | Six bonus and consecutive-six handling | PRODUCT_DEFAULT_ADOPTED | R-09, R-19, R-20, R-23, R-24 |
| R-22 | Bonus source effects and triggers | PRODUCT_CONFIRMED | R-12, R-15, R-16, R-20, R-23, R-24 |
| R-23 | Single bonus stacking, priority and consumption | PRODUCT_CONFIRMED | R-17, R-18, R-20, R-21, R-22 |
| R-24 | No-legal-move handling | PRODUCT_CONFIRMED | R-18, R-19, R-20, R-23, R-29 |
| R-25 | Explicit skip, absence and reconnection handling | PRODUCT_DEFAULT_ADOPTED | R-17, R-18, R-20, R-23, R-27 |
| R-26 | Team victory, placement continuation and match termination | PRODUCT_DEFAULT_ADOPTED | R-03, R-08, R-12, R-27, R-28 |
| R-27 | Orchestrator authority, authorization and validation boundary | ENGINEERING_CONFIRMED | R-01..R-26, R-28, R-29 |
| R-28 | State integrity, invariants and copy-on-write transitions | ENGINEERING_CONFIRMED | R-01..R-26 |
| R-29 | Legal-move generation sharing the validation predicate | ENGINEERING_CONFIRMED | R-01..R-25, R-28 |
| R-30 | Domain events and deterministic replay contract | ENGINEERING_CONFIRMED | R-27, R-28, R-29 |

---

## 3. Rule definitions

Format: classification; target modules; confirmed / established behavior;
adopted edge behavior; test obligations. All formerly `pending` / `unresolved`
sub-items in the individual rule narratives are superseded by the adopted record
in Section 1.2 and 1.4 (G-2 geometry, H-1 suggestions, P-01 pairing/IDs,
Parts B–E) and are binding as `PRODUCT_DEFAULT_ADOPTED`.

### 3.1 Board and houses

#### R-01 — House identities, names, colours, pairing and order
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** `board.py`/house catalogue, `state.py`/configuration.
- **Confirmed:** six houses; approved names Valkyrie, Drakonis, Northwolf,
  Eldergrove, Arcanum, Ironclad; approved palette Red, Blue, Green, Yellow,
  Purple, Orange; stable IDs and central configuration; each house has distinct
  identity, base, private home lane and four shared tokens.
- **Pending (P-01):** name-to-colour pairing and ordering (natural listed order
  is only a proposed default), final stable ID format, whether house order sets
  team/scheduling order.
- **Tests:** six names/palette present exactly once; pairing/order per approved
  values; stable serialization; no duplicate/missing house.

#### R-02 — Team/player configuration, membership and inactive houses
- **Classification:** `PRODUCT_CONFIRMED`
- **Modules:** `state.py`, configuration, `turn_manager.py`.
- **Confirmed:** 2–6 active teams; 1–2 players per team; max 12 players; four
  shared tokens per team; max 24 tokens; solo and duo may coexist. Every
  participating player belongs to exactly one active team. Board always has six
  permanent houses. Inactive houses have no players or playable tokens, never
  receive turns, never participate in victory/placements, cannot capture or be
  captured, create no blockers/gaps; their main-track cells remain traversable
  and are never removed; their base/private lane are unavailable.
- **Tests:** accepted/rejected roster boundaries (1,2,6,7 teams; 0,3,13
  players; >2/team); inactive-house invariants; main track continuity across
  inactive sectors; player belongs to one team; no turn/win/capture/token for
  inactive house; config explicitly lists active houses and membership.

#### R-03 — Shared team tokens and ownership
- **Classification:** `PRODUCT_CONFIRMED`
- **Modules:** `state.py`, `rules.py`, `movement.py`.
- **Confirmed:** each active team owns exactly four shared tokens; tokens never
  belong to individual players; solo/duo players operate team tokens during
  their opportunities; captured tokens stay owned by their original team;
  ownership never changes.
- **Tests:** four tokens/team; 24 at six teams; inactive team owns zero playable
  tokens; teammate A moves token and teammate B later operates same token;
  unauthorized player/team rejected; ownership preserved through capture.

#### R-04 — Board topology, main-track length and indexing
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** `board.py`, `movement.py`, `rules.py`.
- **Confirmed:** permanent six-house board independent of active-team count;
  continuous shared main track; clockwise movement; Board is single geometry
  authority; six starts/gateways; configuration validated.
- **Pending (P-03 / B-01, B-02, B-04, B-12):** exact track length, topology,
  indexing/coordinate scheme, number of explicit entry gateways, symmetry.
  Three proposals G-1/G-2/G-3 are in the Phase 2 package; none approved.
- **Tests:** approved geometry table; invalid configuration rejected; clockwise
  step/wrap consistency; all geometry read from Board.

#### R-05 — House starting positions, symmetry and active-house mapping
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** `board.py`, configuration.
- **Confirmed:** six permanent, distinct, house-specific start positions; board
  geometry does not scale with active teams; inactive house main-track cells
  remain; arbitrary player house selection cannot be silently changed.
- **Pending (P-03/P-17 / B-05, B-12, B-13):** exact start cells and symmetry
  formula; balanced house-selection rule/mapping for 2–6 active houses (H-1/H-2/
  H-3 recommendation in the Phase 2 package, PRODUCT_DEFAULT_ADOPTED (adopted)).
- **Tests:** exact starts; rotational symmetry; active-house subsets for 2–6;
  inactive sector cells traversable; selection not silently remapped.

#### R-06 — House route, private home lane, gateway and entry/finish positions
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** `board.py`, `movement.py`, `rules.py`.
- **Confirmed:** each house has its own route and private home lane; only that
  team enters it; Board exposes route progress and finish; home-lane entry is a
  player choice when eligible; exact finish; overshoot illegal.
- **Pending (P-03 / B-06, B-09, B-10, B-11):** lane length/cell IDs; explicit
  gateway stop vs passing entry; whether gateway is a main-track landing cell;
  finish representation; total route length; exact entry timing.
- **Tests:** per-house route table; private lane isolation (no other team
  entry); monotonic progress; finish positions; dynamic lengths from Board.

#### R-07 — Safe-cell set and scope
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** `board.py`, `rules.py`, `movement.py`.
- **Confirmed:** fixed safe cells; safe positions protect tokens from every
  capture including Friendly Fire; Board owns safe geometry.
- **Pending (P-03/P-08 / B-07, B-08):** exact positions/count, shared vs
  house-specific ownership/scope, whether starts are safe, home-lane/finish
  safety, occupancy/landing on occupied safe cells (see P-07/P-08).
- **Tests:** approved safe set; protection on each safe cell incl FF; invalid
  safe config rejected; active-team count does not change set.

### 3.2 Tokens, movement and capture

#### R-08 — Token lifecycle states, invariants and finished immutability
- **Classification:** `ENGINEERING_CONFIRMED`
- **Modules:** `state.py`, `rules.py`, `movement.py`.
- **Confirmed engineering contract:** explicit Token model; lifecycle states
  `BASE`, `MAIN_TRACK`, `HOME_LANE`, `FINISHED` (compatibility aliases may be
  retained only through a documented compatibility decision); only valid
  transitions; finished tokens immutable and never selected, moved, captured or
  returned to base; captured tokens return to own team `BASE`; ownership never
  changes; malformed state/position combinations rejected.
- **Dependent on pending R-09/R-11/R-12/R-15/R-16 and geometry.**
- **Tests:** allowed transitions only; invalid state/cell combos rejected;
  finished immutability; capture returns to own team base; unknown owner
  rejected; inactive team cannot own playable token.

#### R-09 — Base-exit requirement and landing interactions
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** `rules.py`, `movement.py`, `turn_manager.py`.
- **Confirmed:** base exit legal on dice 1 or 6; base exit consumes the roll and
  places token on own start cell; on a six with eligible base token the player
  chooses release vs move existing eligible token; releasing still grants the
  six bonus roll to the same scheduled player; roll 1 also permits exit.
- **Pending (P-04):** when roll 1 allows both release and moving a board token,
  whether the player chooses either; base exit onto a start occupied by
  own/team tokens or opponent tokens; whether base exit may capture (depends on
  safe start and geometry); multiple exits only via separate bonus rolls.
  Recommendation package only, PRODUCT_DEFAULT_ADOPTED (adopted).
- **Tests:** exit legal on 1/6, illegal 2–5; roll 1/6 consumption; six choice
  release vs move; roll-1 choice once approved; start occupancy matrix; safe
  protection; rejected exit unchanged.

#### R-10 — Forward-only route movement
- **Classification:** `PRODUCT_CONFIRMED`
- **Modules:** `board.py`, `movement.py`, `rules.py`.
- **Confirmed:** tokens move clockwise/forward only along their own house route
  by the validated dice value; no backwards movement; no cross-house route or
  foreign home-lane entry; no exceeding route finish; all external movement
  validated by RulesEngine/orchestrator.
- **Tests:** step-by-step forward progression; negative/zero/oversized movement
  rejected; route destination per house; no cross-house lane; past-finish
  rejected; rejected actions unchanged.

#### R-11 — Home-lane entry choice, boundary and overshoot
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** `board.py`, `movement.py`, `rules.py`.
- **Confirmed:** player may choose whether to enter own private home lane when
  eligible; only owning team's tokens may enter; home lane is private; exact
  finish required; overshoot finish illegal.
- **Pending (P-05):** what "eligible" means (must token stand on own gateway at
  start of move, or can it enter while passing gateway?); whether gateway is an
  explicit main-track stop; whether a player can decline entry and continue
  around track; treatment of rolls that would overshoot lane entry; interaction
  with bonus rolls. Phase 2 uses continuous home-entry routing into the private lane (PRODUCT_DEFAULT_ADOPTED (adopted)).
- **Tests:** eligible entry from gateway; decline/continue around track if
  approved; foreign lane rejected; entry boundary per geometry; overshoot cases
  illegal; rejected move unchanged.

#### R-12 — Exact finishing and finish overshoot
- **Classification:** `PRODUCT_CONFIRMED`
- **Modules:** `board.py`, `movement.py`, `rules.py`.
- **Confirmed:** token finishes only with exact dice count reaching the finish
  position; short roll may advance within lane; overshooting finish is illegal;
  finished token immutable; all four team tokens finished completes team
  victory (first place and placement flow per R-26).
- **Tests:** exact finish from every lane index; short advance; every overshoot
  illegal; finished excluded from legal moves; fourth finished token triggers
  completion/placement; rejected overshoot unchanged.

#### R-13 — Stacking, occupancy and non-blockade
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** `rules.py`, `movement.py`, `state.py`.
- **Confirmed:** same-team tokens may stack; opponent tokens cannot share an
  occupied cell; stacking does not form blockades; opponents may pass through
  same-team stacks. Capture/cell scope must be deterministic.
- **Pending (P-07):** maximum stack size (recommended up to all four team
  tokens); stacking/coexistence on safe cells (with P-08); base exit onto
  occupied start (with P-04); whether private home lanes allow stacking and how
  many; capture of a stack's tokens (with P-09). All recommendations NOT
  APPROVED.
- **Tests:** own/team stacking allowed per limit; opponent cannot land on
  occupied cell unless capturing per rules; passing through stacks allowed;
  no blockade generated; home-lane stacking per decision; stack capture
  behavior; legal-move generator matches validator.

#### R-14 — Safe-cell protection, occupancy and coexistence
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** `rules.py`, `movement.py`, `board.py`.
- **Confirmed:** tokens on safe cells cannot be captured by opponent or Friendly
  Fire; safe protection cannot be overridden; protection derives from board
  position.
- **Pending (P-08):** may tokens of same team stack on a safe cell; may opponent
  land on occupied safe cell (opponent cannot share occupied cell, and cannot
  capture protected token); does leaving safe lose protection (normal rule:
  yes, once off safe cell); base exit onto occupied safe start; home-lane/finish
  safety. Recommendation: safe stack allowed for own team; occupied safe cell
  blocks opponent landing; PRODUCT_DEFAULT_ADOPTED (adopted).
- **Tests:** no capture on safe cell incl FF and multi-token; landing/stacking
  matrix; leaving safe becomes capturable; base exit on occupied safe start;
  both opponent and teammate stacking on safe.

#### R-15 — Capture resolution, multi-capture and atomicity
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** `movement.py`, `rules.py`, `state.py`.
- **Confirmed:** normal capture returns eligible opponent token(s) to their own
  team base; multiple eligible opponent tokens on destination are all captured;
  capture atomic and deterministic; ownership unchanged; unrelated tokens
  untouched; safe cells prevent capture; rejected actions unchanged.
- **Pending (P-09):** capture applicability in private home lanes; base-exit
  capture (if start is safe, none); capture when destination has same-team
  tokens with FF enabled/disabled; exact interaction with base exit onto
  opponent-occupied start; capture events reported once per action. Multi-
  opponent cardinality is confirmed (all); multiple teammate cardinality is
  under R-16/P-09.
- **Tests:** single/multiple opponent capture; all returned to own base;
  atomicity; unrelated tokens unchanged; safe/private-lane/base-exit cases per
  approved decisions; deterministic ordering; state snapshot unchanged on
  reject.

#### R-16 — Friendly Fire configuration and teammate capture
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** configuration/`state.py`, `rules.py`, `movement.py`.
- **Confirmed:** Friendly Fire optional, match-level setting, disabled by
  default; when disabled teammates cannot capture each other; when enabled
  teammate token capture is allowed, captured teammate returns to own team
  base; moving token can never capture itself; safe-cell protection always
  applies; capture determined by team identity not player ID; ownership never
  changes; atomic transitions.
- **Pending (P-09):** multiple teammate tokens on destination (recommended all
  other teammate tokens captured, mover excluded); private home-lane capture
  (recommended exempt); whether FF-enabled landing on teammate stack
  automatically captures all eligible teammates; interaction with base exit.
- **Tests:** config default disabled; enabled/disabled teammate capture; team
  ID vs player ID; self excluded; multi-teammate per decision; safe protection;
  ownership stable; FF capture counts as one capture event; private-lane per
  decision; atomic snapshot.

### 3.3 Scheduling, dice, bonus and match lifecycle

#### R-17 — Team-aware interleaved two-round scheduling
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** scheduler within `turn_manager.py` or independent scheduler
  module approved in plan, `state.py`.
- **Confirmed:** schedule interleaved by round; active teams only; two-round
  cycle; Round 1 first participant of each active team, Round 2 second
  participant; duo teammates each get one scheduled opportunity; solo player
  gets two separate opportunities, one per round; bonus rolls do not create a
  new opportunity and stay with scheduled player; no-legal ends current
  opportunity; skip consumes only current opportunity; completed teams removed;
  scheduler independent from movement; ordinary FFA round-robin invalid.
- **Pending (P-10):** which duo teammate is first in a round (player ordering
  within team); team order for active teams; treatment of active-team count
  changes/completions mid-cycle; exact solo representation across rounds
  (same player confirmed, ordering with other teams stored); reconnection
  schedule effects.
- **Tests:** schedules for two solo, two duo, one solo+two duo, six solo, six
  duo; each duo one/round, solo twice; completed team removal; unauthorized
  player rejected; player count never treated as team count; deterministic
  ordering.

##### Approved schedule examples (notation only; team/player listing order per config)
- Two solo teams: Round 1 `A → B`; Round 2 `A → B`; repeat.
- Two duo teams: Round 1 `A1 → B1`; Round 2 `A2 → B2`; repeat.
- One solo + two duo: Round 1 `S → A1 → B1`; Round 2 `S → A2 → B2`; repeat.
- Six solo teams: Round 1 `A → B → C → D → E → F`; Round 2 same order.
- Six duo teams: Round 1 `A1 → B1 → C1 → D1 → E1 → F1`; Round 2 `A2 → … → F2`.
- Four duo teams (example from directive): Round 1 `A1 → B1 → C1 → D1`; Round 2
  `A2 → B2 → C2 → D2`.

#### R-18 — Definition and lifecycle of a playing opportunity
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** scheduler/`turn_manager.py`, `state.py`.
- **Confirmed:** opportunity is a scheduled player's turn slot in the
  interleaved cycle; bonus extra rolls stay inside current opportunity and do
  not add/consume opportunities; no legal move automatically ends current
  opportunity; skip consumes only current opportunity; completed teams removed;
  match continues for remaining placements; reconnect 60s auto-skips current
  opportunity.
- **Pending (P-10/P-15/P-16):** precise start/end transitions and state fields
  reset at opportunity boundary (dice, six streak, bonus state); schedule
  advancement after no-legal/skip; reconnect after skip; absence flag; pending
  roll/move state model.
- **Tests:** opportunity start/end; bonus roll continuation; no-legal end;
  skip current only; completed removal; reset fields per approved P-16; solo
  second opportunity remains separate; reconnect auto-skip.

#### R-19 — Dice validity and deterministic generation
- **Classification:** `ENGINEERING_CONFIRMED`
- **Modules:** `dice.py`, `turn_manager.py`, `state.py`.
- **Confirmed engineering contract:** dice values 1–6; invalid `DiceRoll`
  values/sides rejected (fix D-02); injectable/seeded RNG; no global randomness
  in movement/rules; state rejects invalid dice; clients never supply trusted
  results; deterministic injection only via controlled engine/test interfaces.
- **Tests:** ranges; seed repeatability; different seeds differ; invalid
  roll/sides rejected; `roll_many(-1)` raises; state rejects invalid dice; no
  random usage outside dice abstraction.

#### R-20 — Turn action sequence and resolution ordering
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** `turn_manager.py`, `rules.py`, `movement.py`, `state.py`.
- **Established:** scheduled player rolls; then one validated legal move or
  resolution path; no move before roll; no double roll in same pending state;
  rejected actions unchanged; post-move resolution handles capture, bonus,
  placement, advancement; completed teams no further actions.
- **Pending (P-16):** exact ordering of capture → finish → win/placement check
  → bonus evaluation/grant → bonus roll → advancement; whether roll and move
  are separate pending calls or atomic; how no-legal/skip/bonus chains
  interleave; event order. Only provisional recommendation in Phase 2 package,
  PRODUCT_DEFAULT_ADOPTED (adopted).
- **Tests:** full roll→move→resolve ordering; wrong player/no roll/double
  roll/wrong token/wrong steps rejected; capture/finish/bonus/placement order;
  no-legal/skip/bonus interactions; deterministic repeat; unchanged on reject.

#### R-21 — Six bonus and consecutive-six handling
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** `turn_manager.py`, `state.py`, `rules.py`.
- **Confirmed:** rolling six grants one additional roll (subject to single
  bonus stacking); three consecutive sixes cause the player to lose the
  current turn; non-six resets streak; streak scoped so another player's rolls
  never affect current player's streak.
- **Pending (P-11):** exact treatment of the third six: whether its move is
  cancelled, whether only bonus continuation is cancelled, earlier resolved
  moves remain unchanged, exact reset point (opportunity end/player change/team
  change), and interaction with capture/finishing bonus and no-legal-move.
  Phase 2 recommendation: cancel third-six move and bonus, end current
  opportunity, retain earlier resolved state, reset streak; PRODUCT_DEFAULT_ADOPTED (adopted).
- **Tests:** first/second/third six; non-six reset; base release on six;
  bonus roll six; interactions with capture/finish bonus; opportunity end/player
  change reset; another player unaffected; no rollback of earlier resolved
  moves; three-six penalty enforced per approved P-11 only.

#### R-22 — Bonus source effects and triggers
- **Classification:** `PRODUCT_CONFIRMED`
- **Modules:** centralized bonus evaluator called by resolution/`turn_manager.py`,
  `state.py`, event models.
- **Confirmed:** Six bonus triggers on rolling six; Opponent capture bonus
  triggers on a capture event of ≥1 opponent token; Friendly Fire capture bonus
  triggers on a capture event of ≥1 teammate token with FF enabled; Homecoming/
  finishing bonus triggers on finishing a token. A six, any capture event and
  finishing each qualify for an additional roll. Capturing multiple tokens in
  one action is one capture event. All bonus evaluation must be centralized and
  deterministic with source reporting. A completed winning team gets no further
  action/bonus roll.
- **Tests:** each source triggers only on its condition; no capture bonus
  without capture; multi-capture one event; FF capture source; finish source;
  source list recorded; winning action no extra roll; deterministic events.

#### R-23 — Single bonus stacking, priority and consumption
- **Classification:** `PRODUCT_CONFIRMED`
- **Modules:** centralized bonus resolver/`turn_manager.py`, `state.py`.
- **Confirmed:** exactly one additional roll per resolved action when at least
  one source qualifies; never two or three rolls for simultaneous sources; all
  qualifying sources recorded; priority Six → Capture → Finish (primary source
  is first present in that order); extra roll remains with same scheduled
  player within same opportunity; bonus roll itself may qualify as a new
  resolved action; bonus does not create/consume scheduled opportunity; one
  bonus is consumed by its roll; no banked accumulation; completed winning team
  receives no extra roll and is removed from queue.
- **Examples (approved policy):** `{SIX}`→1 roll (Six); `{CAPTURE}`→1 (Capture);
  `{SIX,CAPTURE}`→1 (primary Six, both recorded); `{CAPTURE,FINISH}`→1
  (primary Capture, both recorded; if 4th token/winning action, no extra roll);
  `{SIX,CAPTURE,FINISH}`→1 (primary Six, all recorded; if winning, no extra
  roll).
- **Tests:** each single source; two/three simultaneous sources; every example;
  priority/tie; record all sources; bonus roll same player; no new opportunity;
  no accumulation; winning action no extra roll; nested bonus on bonus roll;
  deterministic events.

#### R-24 — No-legal-move handling
- **Classification:** `PRODUCT_CONFIRMED`
- **Modules:** `turn_manager.py`, `rules.py`.
- **Confirmed:** when the scheduled player has no legal move, the current
  opportunity automatically ends and scheduling advances; no stuck/infinite
  state; applies even if the roll was six or would otherwise qualify for a
  bonus; does not consume another scheduled opportunity. Exact reset state and
  event fields follow P-16.
- **Tests:** no legal move with non-six, six, all base/finished, blocked bases;
  opportunity ends; next scheduled player per approved schedule; bonus state
  cleared; skip/no-legal interactions; legal-move generator empty triggers
  deterministic end; no loop.

#### R-25 — Explicit skip, absence and reconnection handling
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** application/session invokes orchestrator skip; `turn_manager.py`,
  `state.py`.
- **Confirmed:** `skip_turn` exists at orchestrator boundary; skip consumes
  current scheduled opportunity only (not teammate's or solo's second
  opportunity); no timer/network/session code in engine; online 60-second
  reconnection window; after 60s auto-skip disconnected player's current
  opportunity; preserve authoritative state; no duplicate dice/actions/
  opportunities; reconnect restores full match state and server remains
  authoritative; stale client state never accepted; post-win/post-completion
  actions rejected unchanged.
- **Pending (P-15):** who may invoke skip (current scheduled player, system/
  session layer, host/admin); whether skip allowed before roll, after roll, or
  any pending state; absence as domain flag; behaviour when player reconnects
  after their opportunity was already skipped (recommended: no replay/rollback,
  wait for next scheduled opportunity); reconnect while pending move resumes
  exact state.
- **Tests:** skip consumes current only; solo second opportunity preserved; duo
  teammate unaffected; authorization matrix; before/after roll; post-completed
  skip rejected; reset per P-16; reconnect restores all state fields; 60s
  auto-skip; reconnect-after-skip per approved decision; no timers/network in
  engine.

#### R-26 — Team victory, placement continuation and match termination
- **Classification:** `PRODUCT_DEFAULT_ADOPTED`
- **Modules:** `rules.py`, `movement.py`, scheduler/`turn_manager.py`,
  `state.py`.
- **Confirmed:** a team completes victory when all four shared tokens are
  `FINISHED`; first team to do so is first place; match continues so remaining
  teams can determine second, third and subsequent places; actions sequential,
  no simultaneous winners; completed team removed from turn queue and no
  further action accepted from it; its tokens remain finished/immutable;
  placements recorded deterministically by completion order; team wins, never
  an individual player; capturing never finishes an opponent token.
- **Pending (P-18):** final termination condition for teams that never finish;
  match timeout; abandoned-team treatment; remaining placement calculation;
  tie-breaking; administrative termination. Phase 2 proposal only, PRODUCT_DEFAULT_ADOPTED (adopted).
- **Tests:** 0–3 finished not complete; fourth token records next placement;
  match continues for remaining teams; completed team cannot roll/move/skip/
  bonus; placement order deterministic; when all placed/one remains natural
  end once approved; timeout/abandon/tie-break/admin per approved P-18; winner
  consistent with four finished tokens; player-level threshold cannot complete.

### 3.4 Engine authority and contracts

#### R-27 — Orchestrator authority, authorization and validation boundary
- **Classification:** `ENGINEERING_CONFIRMED`
- **Modules:** orchestrator facade within engine/`turn_manager.py`, `rules.py`,
  `movement.py`, `state.py`.
- **Contract:** deterministic public operations `roll_dice`, `move_token`,
  `skip_turn` plus approved lifecycle operations needed for placements/reconnect
  (exact final API fixed at 3F gate after product approvals). Validates
  authorization, active team, scheduled player, team/token ownership, dice
  state, pending state, legality, completed-team/placement status; applies
  validated transition and events; rejects stale/invalid/forged client-supplied
  ownership/player/dice/winner/match status/legal moves; server-authoritative.
- **Unresolved engineering:** API names/return shapes/placement of orchestrator;
  fixed at 3F after decisions.
- **Tests:** authorization matrix for every operation; wrong player/team/token;
  post-completion reject; forged dice/ownership/winner rejected; rejected state
  snapshot unchanged; deterministic repeated calls.

#### R-28 — State integrity, invariants and copy-on-write transitions
- **Classification:** `ENGINEERING_CONFIRMED`
- **Modules:** `state.py`, `movement.py`, `rules.py`, `turn_manager.py`,
  `board.py`.
- **Contract:** central state validation after every accepted action; copy-on-
  write/immutable-style transitions; no partial mutation. Invariants: 2–6 active
  teams; max 12 players; max 2/team; each player exactly one team; active team
  exactly 4 tokens; inactive team 0 playable tokens; ownership stable; valid
  lifecycle state/position; finished immutable; route progress valid; scheduled
  player/active team consistent; dice/consecutive-six/bonus state valid;
  placement records consistent; FF config valid; no shared mutable token
  references after transition.
- **Tests:** malformed states rejected; every accepted transition valid; input
  snapshot unchanged; copy isolation; serialization round-trip; invalid
  ownership/winner/dice/schedule/placement states rejected.

#### R-29 — Legal-move generation sharing the validation predicate
- **Classification:** `ENGINEERING_CONFIRMED`
- **Modules:** `rules.py` + orchestrator read-only call.
- **Contract:** one legal-move generator returns every legal move for current
  pending state/scheduled player using the same predicate as validation;
  deterministic order; empty when no dice pending, match/team completed or no
  legal move; every returned move executable; no second divergent rules path.
- **Tests:** exhaustive generator-vs-validator; returned moves execute; illegal
  absent; empty cases; deterministic order; base exit/home entry/exact finish/
  stacking/safe/capture/FF per approved decisions.

#### R-30 — Domain events and deterministic replay contract
- **Classification:** `ENGINEERING_CONFIRMED`
- **Modules:** engine event models (new internal module only if approved in 3F
  plan).
- **Contract:** structured domain events only on accepted transitions;
  deterministic ordering/payload; serializable; no UI/DB/transport imports;
  suitable for future WebSocket broadcast/3D animation and reconnect snapshot;
  deterministic replay from initial state + dice/actions. Candidate events:
  `MatchStarted`, `PlayerScheduled`, `TurnStarted`, `DiceRolled`,
  `TokenExitedBase`, `TokenMoved`, `TokenEnteredHomeLane`, `TokenFinished`,
  `TokenCaptured`, `FriendlyFireCapture`, `BonusGranted`, `TurnForfeited`,
  `OpportunityEnded`, `PlayerSkipped`, `TeamPlaced`, `TeamCompleted`,
  `MatchFinished`.
- **Tests:** events only on success; none on reject; ordering deterministic;
  serializable; replay reproduces state and stream; capture/FF/bonus/schedule/
  skip/placement/termination coverage; payload sufficient for 3D animations.

---

## 4. Board geometry register ? G-2 Balanced 78 (`PRODUCT_DEFAULT_ADOPTED`)

**Adopted baseline:** G-2 Balanced 78, `BOARD_VERSION = "g2-balanced-78-v2"`.

Single immutable source of truth: `backend/app/game_engine/six_house/board.py`
(`DEFAULT_BOARD`, `BoardConfiguration`). G-1 and G-3 are not used.

| ID | Board decision | Status | Adopted value |
|----|----------------|--------|---------------|
| B-01 | Main track length | `PRODUCT_DEFAULT_ADOPTED` | `N = 78` cells |
| B-02 | Cell indexing / topology | `PRODUCT_DEFAULT_ADOPTED` | Circular `0..77` clockwise; 6 sectors ? 13 cells; 360/78? per cell |
| B-03 | Movement direction | `PRODUCT_CONFIRMED` | Clockwise increasing index |
| B-04 | Entry/start gateways | `PRODUCT_DEFAULT_ADOPTED` | Designated home entry per house at `(s_h + 74) mod 78` |
| B-05 | Starts for six houses | `PRODUCT_DEFAULT_ADOPTED` | `s_h = 13h` ? `0,13,26,39,52,65` |
| B-06 | Home-lane geometry | `PRODUCT_DEFAULT_ADOPTED` | Private `H_h(0..5)` per house, length 6, index 5 = finish |
| B-07 | Safe-cell positions/count | `PRODUCT_DEFAULT_ADOPTED` | 12 shared cells `{s_h, s_h+8}` = `{0,8,13,21,26,34,39,47,52,60,65,73}` |
| B-08 | Safe-cell ownership/scope | `PRODUCT_DEFAULT_ADOPTED` | Shared; protect all occupants from every capture incl. FF; leave = lose; lane exempt; opponent-occupied safe blocks landing; same-team stack allowed |
| B-09 | Home entries per house | `PRODUCT_DEFAULT_ADOPTED` | `e_h = (s_h + 74) mod 78` = `74,9,22,35,48,61`; adjacent to private lane H0 |
| B-10 | Finish representation | `PRODUCT_DEFAULT_ADOPTED` | `H_h(5)` = progress `q = 80`, `FINISHED`, immutable |
| B-11 | Route positions / steps | `PRODUCT_DEFAULT_ADOPTED` | 81 route positions; 80 steps start?finish |
| B-12 | Symmetry | `PRODUCT_DEFAULT_ADOPTED` | `h ? h+1` adds 13 cells (60?); safe cells rotate identically |
| B-13 | 2–6 active teams / scaling | `PRODUCT_CONFIRMED` | Permanent six-house board; no scaling; inactive houses disabled; main track continuous |

### 4.1 Adopted route progress model (continuous home-entry)

Relative progress `q` for a token of house `h`:

- `q = 0..74` `MAIN_TRACK`: absolute cell `(s_h + q) mod 78`; `q = 0` is the
  start and `q = 74` is the designated home-entry cell beside lane `H_h(0)`.
- `q = 75..79` `HOME_LANE`: `H_h(0)..H_h(4)` (private).
- `q = 80` `FINISHED`: `H_h(5)`.
- A main-track move advancing to `q <= 74` stays on the common outer track.
  A move whose destination passes `q = 74` continues directly into the lane
  at `q = 75 + lane_index`; the start cell is never a home-entry destination
  and no extra outer loop is taken.
- From lane index `j`, `j + d <= 5` is required; `j + d = 5` finishes;
  overshoot is illegal.

### 4.2 Balanced active-house suggestions (H-1, `PRODUCT_DEFAULT_ADOPTED`)

Public matchmaking assigns deterministically balanced houses: 2→`{0,3}`,
3→`{0,2,4}`, 4→`{0,1,3,4}`, 5→`{0,1,2,3,4}`, 6→all. Private rooms
preserve explicit house selection and never silently remap. Active teams are
2–6, each occupying a distinct house; inactive houses have no players,
tokens, turns, victory, capture, blockers or gaps — all 78 main-track cells
remain present.

---

## 5. Scheduling, opportunity lifecycle and reconnect (`PRODUCT_DEFAULT_ADOPTED`)

### 5.1 Interleaved two-round schedule

- Round 1: seat 0 participant of every eligible team in team order; Round 2:
  seat 1 participant of every eligible team; then wrap to Round 1.
- Duo teams: teammate seat order is drawn once from the seed at match creation
  and persisted; it is never recalculated mid-match.
- Solo teams: the single player is both seats and receives one separate
  opportunity in each round.
- Completed/placed and abandoned teams are skipped forever; remaining teams keep
  their relative order.
- Bonus rolls stay with the same scheduled player and opportunity; no new
  scheduled opportunity is created; opportunity number increments only when the
  opportunity ends.

### 5.2 Opportunity lifecycle

- Explicit phases and ordering: `AWAITING_ROLL → AWAITING_MOVE →
  RESOLVING_ACTION → RESOLVING_CAPTURE → CHECKING_FINISH →
  CHECKING_PLACEMENTS → EVALUATING_BONUS → (bonus roll within the same
  opportunity | OPPORTUNITY_COMPLETE → next opportunity) → MATCH_COMPLETE`.
- Order: roll → move → atomic capture → finish → placement check →
  termination check → bonus evaluation → bonus roll or end opportunity →
  scheduler advance.
- No legal move after a roll automatically ends the current opportunity (no
  move, no bonus).
- Third consecutive six: the third-six move and its bonus are cancelled, the
  current opportunity ends, earlier resolved moves stay, streak resets to 0. A
  non-six roll resets the streak; streak is scoped to one opportunity.
- Skip (`skip_turn`) consumes only the current opportunity and clears any
  pending die; allowed for the scheduled player or the system.
- Reconnection: 60-second window measured from
  `max(opportunity_started_at, offline_since)`; server sweeper auto-skips the
  disconnected player's current opportunity after 60 s; reconnect after a skip
  resumes at the current scheduled opportunity with full authoritative state and
  event history. No timers live in the engine.
- Terminal states are frozen: no further roll/move/skip/abandon/termination is
  accepted.

---

## 6. Friendly Fire and capture matrix (all resolved)

Legend: FF = Friendly Fire (match-level option, default **off**,
`PRODUCT_CONFIRMED`). Captured tokens always return to their own team's base
with unchanged team ownership. A capture is determined by team identity, never
by player identity.

| # | Scenario (mover lands on destination) | FF disabled | FF enabled | Status |
|---|----------------------------------------|-------------|------------|--------|
| 1 | Mover's own moving token | Never captures itself; mover occupies destination | Same | `PRODUCT_CONFIRMED` |
| 2 | Teammate token on non-safe main-track cell | No capture; teammates share cell (stacking allowed) | All other teammate tokens on that cell captured together with any opponents atomically | `PRODUCT_DEFAULT_ADOPTED` |
| 3 | Teammate on safe cell | No capture; stacking allowed | Safe cells protect all occupants: no FF capture | `PRODUCT_DEFAULT_ADOPTED` |
| 4 | Multiple teammate tokens on destination | None captured | All other teammates (mover excluded) captured atomically; one FF capture bonus source; one capture event per token in deterministic order | `PRODUCT_DEFAULT_ADOPTED` |
| 5 | Single opponent on non-safe cell | Captured, returned to own base | Same normal capture | `PRODUCT_CONFIRMED` |
| 6 | Multiple opponent tokens on non-safe cell | All captured atomically; one opponent-capture bonus event | Same | `PRODUCT_CONFIRMED` |
| 7 | Opponent token(s) on safe cell | No capture; landing is illegal (opponent may not share cell); if no alternative legal move, opportunity auto-ends | Same | `PRODUCT_DEFAULT_ADOPTED` |
| 8 | Token(s) in private home lane | Exempt from all capture; only owning team's tokens may occupy its lane; same-team lane stacking allowed | Same | `PRODUCT_DEFAULT_ADOPTED` |
| 9 | Finished token | Never capturable; immutable | Same | `PRODUCT_CONFIRMED` |
| 10 | Base exit onto own start cell | Start cell is safe; own tokens stack; opponent on start blocks base exit; no capture from base exit | Same | `PRODUCT_DEFAULT_ADOPTED` |
| 11 | Capture bonus source | Capture grants capture bonus source (multi-token = one event) | FF capture grants FF capture bonus source (one event per action) | `PRODUCT_CONFIRMED` |
| 12 | Leaving a safe cell | Protection is lost once the token moves off; it may be captured on a non-safe cell | Same | `PRODUCT_DEFAULT_ADOPTED` |
| 13 | Opponents passing through occupied cells | Never blocked or captured; no blockades | Same | `PRODUCT_CONFIRMED` |

---

## 7. Bonus system specification and approved examples

### 7.1 Source table

| Source | Trigger (confirmed) | Effect | Primary priority |
|--------|---------------------|--------|------------------|
| Six bonus | Resolved move made with a roll of six | Additional roll | 1 (highest) |
| Opponent capture bonus | Resolved action captures ≥1 opponent token | Additional roll | 2 |
| Friendly Fire capture bonus | Resolved action (FF enabled) captures ≥1 teammate token | Additional roll | 2 |
| Homecoming/finishing bonus | Resolved action finishes a token | Additional roll | 3 |

- Finishing means moving a token to `FINISHED` (`H_h(5)`); entering the lane does
  not by itself grant a roll.
- Multiple tokens captured in one action = one capture event for bonus purposes;
  all qualifying sources are recorded.
- A third consecutive six is cancelled: it is not a resolved move and grants no
  bonus.

### 7.2 Approved policy (`evaluate_bonus`)

For each resolved action:

1. If no source qualifies → no bonus roll.
2. If at least one source qualifies and the action does not complete the team's
   victory → exactly one additional roll; all qualifying sources are recorded;
   primary source = first present in order Six → Capture → Finish; the bonus
   roll belongs to the same scheduled player within the same opportunity.
3. If the action completes the team's victory → the team is placed and removed
   from the queue; sources are recorded but no bonus roll or further action is
   granted.
4. A bonus roll resolves as a new roll/action and can qualify again under this
   same policy; no banked or accumulated bonuses.

Bonus evaluation is centralized in `bonus.py`; no duplicate bonus logic exists
in movement/capture/turn modules.

### 7.3 Approved example matrix

| Example | Qualifying sources `Q` | Bonus rolls granted | Primary source | Notes |
|---------|------------------------|---------------------|----------------|-------|
| Six only | `{SIX}` | 1 | Six | Same player; same opportunity. |
| Capture only | `{OPPONENT_CAPTURE}` or `{FRIENDLY_FIRE_CAPTURE}` | 1 | Capture | One event even if multiple tokens captured. |
| Six + capture | `{SIX, OPPONENT_CAPTURE}` | 1 (not 2) | Six | Both sources recorded. |
| Six + finish | `{SIX, FINISH}` | 1 (not 2) | Six | Both recorded. |
| Capture + finish | `{OPPONENT_CAPTURE, FINISH}` | 1 (not 2) | Capture | If finishing the 4th team token, no extra roll; team placed. |
| Six + capture + finish | `{SIX, OPPONENT_CAPTURE, FINISH}` | 1 (not 3) | Six | All recorded; if winning action, no extra roll. |

---

## 8. Product decision register (P-01..P-18, all resolved)

| ID | Decision area | Status | Adopted value / summary |
|----|---------------|--------|-------------------------|
| P-01 | House identities/order | `PRODUCT_DEFAULT_ADOPTED` | Valkyrie→Red `VALKYRIE`, Drakonis→Blue `DRAKONIS`, Northwolf→Green `NORTHWOLF`, Eldergrove→Yellow `ELDERGROVE`, Arcanum→Purple `ARCANUM`, Ironclad→Orange `IRONCLAD`; listed order = team/schedule order |
| P-02 | Roster/config | `PRODUCT_CONFIRMED` | 2–6 active teams; 1–2 players/team; max 12; four shared tokens/team (max 24); solo/duo coexist; inactive-house rules |
| P-03 | Board geometry | `PRODUCT_DEFAULT_ADOPTED` | G-2 Balanced 78 (B-01..B-12) |
| P-04 | Base exit | `PRODUCT_DEFAULT_ADOPTED` | Exit on 1 or 6; free choice release vs existing move on 1 or 6; stacks on own start; opponent on safe start blocks; no base-exit capture |
| P-05 | Home-lane entry | `PRODUCT_DEFAULT_ADOPTED` | Continuous home-entry route: pass the designated entry beside lane H0 and continue directly into the private lane; exact finish only |
| P-06 | Exact finish | `PRODUCT_CONFIRMED` | Exact dice required; overshoot illegal |
| P-07 | Stacking/occupancy | `PRODUCT_DEFAULT_ADOPTED` | Same-team stack up to 4; per-team single token per lane cell; opponents never share; no blockades; pass-through; base-exit edges |
| P-08 | Safe cells | `PRODUCT_DEFAULT_ADOPTED` | 12 shared safe cells; protect all occupants incl. FF; opponent-occupied blocks landing; same-team stack allowed; no capture on safe; lane exempt; leaving loses protection |
| P-09 | Capture/FF edges | `PRODUCT_DEFAULT_ADOPTED` | Non-safe landing captures all opponents and (FF) all other teammates atomically; mover excluded; lane/base exempt; ownership stable; multi-capture = one capture event |
| P-10 | Scheduling/opportunity | `PRODUCT_DEFAULT_ADOPTED` | Interleaved two rounds; seeded persisted duo order; solo same player both rounds; bonus same player; completed/placed teams removed; no-legal auto-ends; skip current only |
| P-11 | Six/consecutive six | `PRODUCT_DEFAULT_ADOPTED` | Third consecutive six cancels third move + bonus, ends opportunity, preserves earlier moves, resets streak; non-six resets; per-opportunity scoped |
| P-12 | Bonus triggers | `PRODUCT_CONFIRMED` | Six, opponent capture, FF capture, finish each grant a roll; multi-capture one event |
| P-13 | Bonus stacking | `PRODUCT_CONFIRMED` | One extra roll per resolved action; all sources recorded; priority Six→Capture→Finish; same player/opportunity; no bank; winning team gets none |
| P-14 | No legal move | `PRODUCT_CONFIRMED` | Automatically ends current opportunity |
| P-15 | Skip/absence/reconnect | `PRODUCT_DEFAULT_ADOPTED` | 60 s window from `max(opportunity start, offline since)`; auto-skip current opportunity; reconnect after skip resumes current opportunity; full restore; server authoritative |
| P-16 | Resolution ordering | `PRODUCT_DEFAULT_ADOPTED` | Explicit phases; roll → move → atomic capture → finish → placement → termination → bonus → bonus roll or end opportunity → scheduler |
| P-17 | House selection balance | `PRODUCT_DEFAULT_ADOPTED` | H-1 public matchmaking suggestions 2→{0,3}, 3→{0,2,4}, 4→{0,1,3,4}, 5→{0,1,2,3,4}, 6→all; private rooms preserve explicit houses |
| P-18 | Placements/termination | `PRODUCT_DEFAULT_ADOPTED` | First completed team = 1st, match continues; natural end when placements determined; 90-min time cap via application clock; abandoned auto-skipped/ranked last; formula finished desc → progress score → seeded tie-break; audited admin/time-limit termination; frozen end state |

Tracking register: `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md`.

---

## 9. Rule-to-test traceability (current evidence)

Domain tests: `backend/tests/unit/test_arena_*.py` (117 new tests) plus the
untouched legacy 64-test baseline; total **181 passed**.

| File | Tests | Rules covered |
|------|-------|---------------|
| `test_arena_board.py` | 16 | R-01, R-04..R-07, B-01..B-13, H-1, route math |
| `test_arena_engine_core.py` | 42 | R-02, R-03, R-08..R-12, R-19, R-20, R-21, R-22, R-23, R-24, R-27..R-30 |
| `test_arena_capture_ff_bonus.py` | 14 | R-07, R-13..R-16, R-22, R-23, gateway/lane privacy, FF |
| `test_arena_scheduling_and_lifecycle.py` | 23 | R-17, R-18, R-20, R-25, R-26 (dual order, skip, abandon, placements, time/admin termination, frozen state) |
| `test_arena_serialization_and_simulation.py` | 22 | R-19, R-28, R-30 (JSON roundtrip, corruption detection, deterministic resume, full-match simulations incl. 6 duo teams / 24 tokens, replay equality) |

Backend API/persistence/realtime tests are added under `backend/tests/` in
Phases 6–9 and tracked in memory.

---

## 10. Implementation and phase status (updated 2026-12-25)

- **Phase 0 audit:** COMPLETE. Python 3.14.4; Node 26.15.1 / npm 11.21.3; MongoDB
  reachable at `127.0.0.1:27017`; Docker not installed. Baseline 64 backend tests.
- **Phase 1 reconciliation:** COMPLETE (canonical + register + memory).
- **Phase 2 package:** ADOPTED baseline (G-2, H-1, P-01 IDs, Parts B–E).
- **Phases 3–5 domain engine: COMPLETE.** New pure-Python package
  `backend/app/game_engine/six_house/`: `board.py`, `errors.py`, `models.py`,
  `dice.py`, `events.py`, `bonus.py`, `movement.py`, `scheduler.py`,
  `invariants.py`, `serialization.py`, `engine.py`, `scenarios.py`. Legacy
  engine modules and their 17 tests remain untouched for compatibility.
- **Phases 6–9:** see `.claude/memory/PROGRESS.md` for current status.
- **Baseline floor:** all 64 legacy backend tests continue to pass unchanged.
