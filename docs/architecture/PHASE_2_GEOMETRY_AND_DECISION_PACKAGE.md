# Phase 2 — Six-House Board Geometry and Consolidated Decision Package

> **ADOPTED BASELINE (master autonomous build directive, 2026-12-25).** This
> package is no longer awaiting approval. **G-2 Balanced 60** (`g2-balanced-60-v1`),
> **H-1** balanced active-house suggestions, the **P-01** pairing/IDs
> (Valkyrie→Red `VALKYRIE`, Drakonis→Blue `DRAKONIS`, Northwolf→Green
> `NORTHWOLF`, Eldergrove→Yellow `ELDERGROVE`, Arcanum→Purple `ARCANUM`,
> Ironclad→Orange `IRONCLAD`) and every Parts B–E recommendation are
> **`PRODUCT_DEFAULT_ADOPTED`** and implemented in
> `backend/app/game_engine/six_house/`. Statuses are limited to
> `PRODUCT_CONFIRMED`, `PRODUCT_DEFAULT_ADOPTED`, `ENGINEERING_CONFIRMED`.


**Status:** DECISION PACKAGE ONLY — **PRODUCT_DEFAULT_ADOPTED**. No value in this document
is an approved rule unless the canonical record (`docs/architecture/LUDO_GAME_RULES.md`)
already marks it approved. The product owner approved the structural product
decisions in the 2026-12-25 directive; this package supplies the single
consolidated recommendation requested for the remaining geometry, movement,
capture and match-lifecycle items.

**Date:** 2026-12-25
**Canonical rules:** `docs/architecture/LUDO_GAME_RULES.md`
**Decision tracking only:** `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md`
**Implementation plan:** `docs/architecture/PHASE_3_IMPLEMENTATION_PLAN.md`

**Approval needed before implementation:** reply with one consolidated approval
(or edits) covering: (A) pending geometry items B-01..B-12 (except already
approved B-03) and house selection P-17, (B) movement edge cases
P-04/P-05/P-07/P-08/P-11, (C) capture edge cases P-09, (D) lifecycle/order items
P-10/P-15/P-16/P-18, and the P-01 name↔colour pairing/order proposal. Items
already marked APPROVED in the canonical document are not re-asked.

---

## 0. Decision status at a glance

| Package part | Status | Items |
|--------------|--------|-------|
| Pending geometry B-01, B-02, B-04..B-12 | Recommended only — PRODUCT_DEFAULT_ADOPTED | G-2 Balanced 60 recommended |
| House selection P-17 | Recommended only — PRODUCT_DEFAULT_ADOPTED | H-1 balanced suggestions recommended |
| B-03 clockwise, B-13 permanent board / inactive houses | APPROVED | Already canonical; not re-asked |
| Founder decisions P-01 names/palette, P-02, P-06, P-12, P-13, P-14 | APPROVED | Already canonical; not re-asked |
| Movement edge cases | Recommendations only — PRODUCT_DEFAULT_ADOPTED | B.1–B.7 below |
| Capture edge cases | Recommendations only — PRODUCT_DEFAULT_ADOPTED | C.1–C.4 below |
| Match lifecycle | Recommendations only — PRODUCT_DEFAULT_ADOPTED | D.1–D.7 below |
| Resolution ordering | Recommendation only — PRODUCT_DEFAULT_ADOPTED | E.1 below |

---

# PART A — BOARD GEOMETRY (G-1, G-2, G-3)

## A.1 Common mathematical model (shared by all three proposals)

- A circular shared main track has `N = 6k` cells indexed `0..N-1` clockwise.
  House slots are `h ∈ {0..5}`. Rotation by one house moves `k = N/6` cells.
- House `h` start cell: `s_h = h·k (mod N)`.
- House `h` gateway (home-entry cell): `g_h = (s_h − 1) mod N` (cell immediately
  before its start along clockwise movement).
- Each house has `L = 6` private home-lane cells `H_h(0)..H_h(5)`, unique to that
  house. `H_h(5)` is the finish/final position. Lane cells are not shared
  main-track cells and never collide between houses.
- Safe cells: each proposal defines a shared board set `S` with 12 fixed cells
  (`s_h` and one symmetric offset per sector). Safe protection applies to every
  token on `S` and cannot be overridden by Friendly Fire.
- **Route progress model (recommended):**
  - For house `h`, progress `q` on the main track is `0..N-1`, with physical cell
    `cell_h(q) = (s_h + q) mod N`. `q = 0` is the start cell; `q = N−1` is the
    gateway cell `g_h` (an explicit main-track stop).
  - Progress `q = N + j` (`j = 0..5`) is private lane cell `H_h(j)`.
  - Positions from start through finish: `q = 0..N+5` → `N+L = N+6` positions.
  - Steps from start to finish: `(N+L−1)` = `N+5`.
- **Base exit:** a token in `BASE` may exit on die `1` or `6` and lands on `q=0`
  (`s_h`). The exit die is consumed; no extra track advance.
- **Home-lane entry (recommended):** when a token is on its own gateway
  (`q = N−1`) at the start of a move with die `d`:
  - the player may choose to enter the lane; if `d ≤ L`, the token lands on
    `q = N+(d−1)` = `H_h(d−1)`. With `d = 6` this lands exactly on `H_h(5)` and
    finishes;
  - or the player may choose to stay on the main track: new relative progress
    `q' = (q + d) mod N = (d−1)` (i.e., it passes its start and begins another
    lap).
  - If `d > L` entry would overshoot the lane and is illegal for that token;
    main-track continuation may still be legal.
- **Finishing (confirmed behavior, pending geometry representation):** from
  `H_h(j)`, die `d` is legal only if `j + d ≤ L−1`; `j + d = L−1` finishes
  exactly at `H_h(5)`; `j + d > L−1` is illegal overshoot. Finished tokens are
  immutable at `H_h(5)`.
- **Examples notation:** `q` denotes relative progress for the moving house.

## A.2 Proposal G-1 — Compact 54-cell board (PRODUCT_DEFAULT_ADOPTED)

1. **Track length and topology:** `N = 54`, six equal 60° sectors of `k = 9`
   cells; one continuous circular shared main track; six bases outside the ring;
   six private lanes inward; rotational six-fold symmetry.
2. **Coordinate/index scheme:** cells `0..53` clockwise; angular step
   `360°/54 = 6.666…°`; with cell 0 at top, `θ_i = i·(20/3)°` clockwise; 3D ring
   point `(R·sin θ_i, R·cos θ_i)`.
3. **Clockwise mapping:** index increases clockwise; move `d` from cell `i` on
   the main track goes to `(i+d) mod 54`.
4. **Six starts (`k=9`):**

   | House slot h | 0 | 1 | 2 | 3 | 4 | 5 |
   |---|---|---|---|---|---|---|
   | Start `s_h=9h` | 0 | 9 | 18 | 27 | 36 | 45 |
   | Gateway `g_h=(s_h−1) mod 54` | 53 | 8 | 17 | 26 | 35 | 44 |

5. **Entry gateways:** six, `g_h` above; each gateway is a shared main-track cell
   serving as house `h`'s explicit entry point.
6. **Six private lanes:** `H_h(0..5)` per house, `L=6`; unique lane cells, not
   shared; `H_h(5)` finish.
7. **Home-entry positions:** house `h` enters from cell `g_h` into `H_h(0)` with
   die 1, `H_h(d−1)` with die `d ≤ 6`; `H_h(5)` finish.
8. **Safe cells:** 12 shared cells `{s_h, s_h+4 mod 54}` =
   `{0,4,9,13,18,22,27,31,36,40,45,49}`; circular safe gaps alternate
   `4,5,4,5,…` cells.
9. **Total route:** 60 positions; main `q=0..53` (54), lane `q=54..59` (6);
   start→finish = 59 steps.
10. **Exact finish representation:** `H_h(5)`, `q=59`, team token state
    `FINISHED`; immutably fixed at finish. Finish from gateway needs exact 6;
    from `H_h(4)` exact 1; overshoot illegal.
11. **Route calculations for all houses:** `s_h` and `g_h` table in item 4;
    `cell_h(q)=(9h+q) mod 54` for `q=0..53`; lane `q=54+j → H_h(j)`; finish
    `q=59`. Example: house 2 (`s_2=18`, `g_2=17`) at `q=52` is cell
    `(18+52) mod 54 = 16`; die 1 reaches gateway 17; die 5 from gateway enters
    `H_2(4)`; die 6 finishes `H_2(5)`.
12. **Symmetry:** rotation `h→h+1` adds `k=9` cells mod 54; `s`, `g`, lane
    indices and safe offsets `{0,4}` are invariant. Sector angle 60°; cell angle
    `6.666…°` (not integer degrees).
13. **Active-team mapping 2–6:** permanent six slots; selected active houses
    keep their slots. Balanced auto-suggestion subsets (on slot indices):
    2→`{0,3}`, 3→`{0,2,4}`, 4→`{0,1,3,4}`, 5→`{0,1,2,3,4}`, 6→all. All other
    main-track cells remain traversable; inactive bases/lanes unavailable.
14. **Movement examples:**
    - House 0 base + die 1 or 6 → start cell 0 (`q=0`).
    - House 0 at cell 52 (`q=52`) + die 1 → gateway cell 53 (`q=53`); next die
      6 may enter → `H_0(5)` finish, or continue main → cell 5 (`q=5`).
    - House 3 at cell 24 (`q=51`, since `(27+51) mod 54=24`) + die 2 → gateway
      cell 26 (`q=53`).
15. **Overshoot examples:** `H_0(4)` + die 2 → `j+d=6>5` illegal; `H_0(0)` +
    die 6 → `6>5` illegal; any other legal token may still move. From gateway
    die 6 enters exactly to finish, never overshoots; die > 6 impossible.
16. **3D visual implications:** compact 54-cell rim with smallest board
    footprint; largest cells/touch targets of the three proposals; hexagonal/
    sixfold base layout; radial six-cell lanes; 12 safe cells (starts + offset-4
    stars). Non-integer degree step needs careful arc tessellation, but each cell
    still spans exactly 60°/9 = 6.666…°.

## A.3 Proposal G-2 — Balanced 60-cell board (recommended, PRODUCT_DEFAULT_ADOPTED)

1. **Track length and topology:** `N = 60`, six equal 60° sectors of `k = 10`
   cells; one continuous circular shared main track; six bases outside the ring;
   six private lanes; six-fold rotational symmetry.
2. **Coordinate/index scheme:** cells `0..59` clockwise; angular step
   `360°/60 = 6°` (integer); with cell 0 at top, `θ_i = 6°·i` clockwise; 3D ring
   point `(R·sin θ_i, R·cos θ_i)`.
3. **Clockwise mapping:** index increases clockwise; main-track move `d` goes
   `i → (i+d) mod 60`.
4. **Six starts (`k=10`):**

   | House slot h | 0 | 1 | 2 | 3 | 4 | 5 |
   |---|---|---|---|---|---|---|
   | Start `s_h=10h` | 0 | 10 | 20 | 30 | 40 | 50 |
   | Gateway `g_h=(s_h−1) mod 60` | 59 | 9 | 19 | 29 | 39 | 49 |

5. **Entry gateways:** six, table above; explicit main-track gateway stop.
6. **Six private lanes:** `H_h(0..5)`, `L=6`, unique per house; index 5 finish.
7. **Home-entry positions:** from gateway `g_h`, die `d` enters `H_h(d−1)`
   (1→`H_h(0)`, 6→`H_h(5)` finish) or continues on main track.
8. **Safe cells:** 12 shared cells `{s_h, s_h+5 mod 60}` =
   `{0,5,10,15,20,25,30,35,40,45,50,55}`; every safe cell is exactly 5 cells
   from the next (uniform gap), starts at every even multiple of 5 and stars at
   odd multiples of 5.
9. **Total route:** 66 positions; main `q=0..59` (60), lane `q=60..65` (6);
   start→finish = 65 steps.
10. **Exact finish representation:** `H_h(5)`, `q=65`, state `FINISHED`,
    immutable; from gateway exact die 6 finishes; from `H_h(4)` die 1 finishes;
    any `j+d>5` illegal.
11. **Route calculations for all houses:** for `h=0..5`,
    `cell_h(q)=(10h+q) mod 60` for `q=0..59`; `q=60+j → H_h(j)`;
    `q=65=H_h(5)` finish. `s_h`/`g_h` table in item 4 applies to all houses.
    Examples: house 1 start 10, gateway 9; at `q=57`, cell `(10+57) mod 60=7`;
    die 2 → `q=59`, gateway cell `(10+59) mod 60=9`. House 4 (`s_4=40`,
    `g_4=39`) at `q=58` is cell 38; die 1 → gateway 39; die 4 from gateway
    enters `H_4(3)`; die 6 finishes.
12. **Symmetry:** `h→h+1` rotates +10 cells = 60°; `s_{h+1}=s_h+10 mod 60`,
    `g_{h+1}=g_h+10 mod 60`; lane indices and safe offsets `{0,5}` invariant;
    safe set invariant under +5 (and +10); integer 6° angles; N divisible by
    2,3,4,5,6,10,12,15,20,30.
13. **Active-team mapping 2–6:** permanent six slots; active houses keep chosen
    slots; balanced suggestion subsets on slot indices: 2→`{0,3}`, 3→`{0,2,4}`,
    4→`{0,1,3,4}`, 5→`{0,1,2,3,4}`, 6→all. Main track continuous through all
    inactive sectors; inactive base/lane unavailable.
14. **Movement examples:**
    - House 0 base + die 1/6 → cell 0 (`q=0`); roll 5 → cell 5 (`q=5`, safe).
    - House 2 start 20: at `q=58`, cell `(20+58) mod 60=18`; die 1 → gateway
      cell 19 (`q=59`). Next die 1: choose enter → `H_2(0)` (`q=60`) or continue
      → cell 20 (`q=0`). Next die 6: enter → `H_2(5)` finish (`q=65`) or
      continue → cell 25 (`q=5`, safe).
    - House 5 start 50, gateway 49: at `q=58`, cell 48; die 1 → gateway 49.
15. **Overshoot examples:** house 2 at `H_2(4)` (`q=64`): die 1 → finish
    `H_2(5)`; die 2..6 → `j+d>5` illegal. At `H_2(3)`: die 2 finishes; die 3..6
    illegal. At `H_2(0)`: die 5 finishes; die 6 illegal. Gateway entry never
    overshoots because max die 6 = `L`; a hypothetical >6 roll is invalid at
    dice validation.
16. **3D visual implications:** 60-cell rim with exactly 6° per cell and 60°
    sectors; clean integer angular placement for instanced 3D meshes; uniform
    safe-cell spacing; 12 clearly marked safe cells (six starts + six mid-sector
    stars/shields); six radial private lanes; balanced cell size for mobile
    readability; smooth camera rotation in 60° increments; natural 6-colour
    house ring.

## A.4 Proposal G-3 — Grand 66-cell board (PRODUCT_DEFAULT_ADOPTED)

1. **Track length and topology:** `N = 66`, six equal 60° sectors of `k = 11`
   cells; continuous circular main track; six bases, six private lanes; six-fold
   rotational symmetry.
2. **Coordinate/index scheme:** cells `0..65` clockwise; angular step
   `360°/66 = 60/11° = 5.4545…°`; θ_i = i·(60/11)° clockwise from top.
3. **Clockwise mapping:** index increases clockwise; main-track move `d`:
   `i → (i+d) mod 66`.
4. **Six starts (`k=11`):**

   | House slot h | 0 | 1 | 2 | 3 | 4 | 5 |
   |---|---|---|---|---|---|---|
   | Start `s_h=11h` | 0 | 11 | 22 | 33 | 44 | 55 |
   | Gateway `g_h=(s_h−1) mod 66` | 65 | 10 | 21 | 32 | 43 | 54 |

5. **Entry gateways:** six, table above; explicit main-track gateway stop.
6. **Six private lanes:** `H_h(0..5)`, `L=6`; unique per house; index 5 finish.
7. **Home-entry positions:** from gateway with die `d≤6` → `H_h(d−1)`; die 6
   finishes; or continue on main track.
8. **Safe cells:** 12 shared cells `{s_h, s_h+5 mod 66}` =
   `{0,5,11,16,22,27,33,38,44,49,55,60}`; circular safe gaps alternate 5 and 6
   cells (best possible for odd `k=11`).
9. **Total route:** 72 positions; main `q=0..65` (66), lane `q=66..71` (6);
   start→finish = 71 steps.
10. **Exact finish representation:** `H_h(5)`, `q=71`, state `FINISHED`,
    immutable; exact die 6 from gateway; exact 1 from `H_h(4)`; overshoot
    illegal.
11. **Route calculations for all houses:** for `h=0..5`,
    `cell_h(q)=(11h+q) mod 66` for `q=0..65`; `q=66+j → H_h(j)`; `q=71` finish.
    Starts/gateways in item 4 for every house. Example: house 3 start 33,
    gateway 32; at `q=63`, cell `(33+63) mod 66=30`; die 2 → gateway 32;
    die 6 from gateway finishes `H_3(5)` or continues to cell 38 (`q=5`, safe).
12. **Symmetry:** rotation `h→h+1` adds 11 cells = 60°; `s`, `g`, lane indices
    and safe offsets `{0,5}` invariant; safe gaps 5/6 alternate; cell angle
    `60/11°` non-integer; N divisible by 2,3,6,11,22,33 (not 4 or 5).
13. **Active-team mapping 2–6:** permanent six slots; balanced suggestions:
    2→`{0,3}`, 3→`{0,2,4}`, 4→`{0,1,3,4}`, 5→`{0,1,2,3,4}`, 6→all. Inactive
    sectors remain traversable; inactive bases/lanes unavailable.
14. **Movement examples:**
    - House 0 base + die 1/6 → cell 0 (`q=0`); roll 5 → cell 5 (safe).
    - House 0 at cell 64 (`q=64`) + die 1 → gateway cell 65 (`q=65`); next die
      6 may enter → `H_0(5)` finish, or continue on main to cell 5 (`q=5`,
      safe).
    - House 5 start 55, gateway `g_5=(55−1) mod 66=54`; at `q=64` cell
      `(55+64) mod 66=53`; die 1 → gateway 54.
15. **Overshoot examples:** `H_0(4)` + die 2 → illegal (`j+d=6>5`); `H_0(3)`
    + die 3 → finish; `H_0(3)` + die 4 → illegal; `H_0(0)` + die 6 illegal.
    Gateway die 6 finishes exactly, never overshoots.
16. **3D visual implications:** largest circumference (66 cells) with more
    cells → smaller per-cell/token visuals on mobile unless board radius grows;
    longest average game length; awkward 5.4545° cell pitch complicates clean
    instancing vs 60-cell 6° pitch; 12 safe cells with 5/6 alternating gaps;
    ornate "grand" arena visual possible with more decorative cells.

## A.5 Comparative evaluation

Scores 1 (poor) to 5 (excellent). Criteria reflect approved readability,
symmetry, and 3D/browser/mobile requirements.

| Criterion (weight) | G-1 54 | G-2 60 | G-3 66 |
|--------------------|--------|--------|--------|
| Rotational/symmetry quality (20%) | 4 | **5** | 4 |
| Safe-cell spacing fairness (15%) | 4 | **5** | 4 |
| Integer-angle 3D/mesh geometry (15%) | 3 | **5** | 2 |
| Mobile readability / cell footprint (15%) | **5** | 4 | 3 |
| Game pacing / test throughput (10%) | 5 | 4 | 3 |
| Indexing divisibility/design flexibility (15%) | 3 | **5** | 3 |
| Visual richness/premium arena space (10%) | 3 | 4 | **5** |
| **Weighted score** | **3.85** | **4.65** | **3.40** |

**Recommendation: G-2 Balanced 60-cell board.** It gives perfectly uniform
safe-cell spacing (every 5 cells), integer 6° angular geometry for 3D instancing
(60 cells × 6° = 360°), 60° house sectors, and 60 is divisible by 2, 3, 4, 5, 6,
10, 12, 15, 20 and 30. It keeps the track moderately compact for mobile
readability and provides the cleanest formula set: `s_h=10h`,
`g_h=10h−1 mod 60`, safe `{s_h, s_h+5}`, 66 route positions / 65 steps. G-1 is
a credible compact alternative; G-3 is acceptable only if longer matches and
larger visual arenas are preferred. **This recommendation is PRODUCT_DEFAULT_ADOPTED.**

## A.6 Recommended geometry vector for product approval (B-01..B-12)

| B ID | Recommended G-2 value | Status |
|------|-----------------------|--------|
| B-01 | 60-cell main track | PRODUCT_DEFAULT_ADOPTED |
| B-02 | Circular; cells 0..59 clockwise; six 60° sectors of 10; 6° per cell | PRODUCT_DEFAULT_ADOPTED |
| B-03 | Clockwise movement | APPROVED |
| B-04 | Six house start/gateway entry points | PRODUCT_DEFAULT_ADOPTED |
| B-05 | Starts `s_h=10h`: 0,10,20,30,40,50 (paired to names/order per P-01) | PRODUCT_DEFAULT_ADOPTED |
| B-06 | Six private lanes `H_h(0..5)` per house, 6 cells each, index 5 finish | PRODUCT_DEFAULT_ADOPTED |
| B-07 | 12 safe cells `{0,5,10,15,20,25,30,35,40,45,50,55}` | PRODUCT_DEFAULT_ADOPTED |
| B-08 | Shared board safe cells; protect all tokens from all capture; occupancy per P-08 | PRODUCT_DEFAULT_ADOPTED |
| B-09 | Gateways `g_h=(s_h−1) mod 60`: 59,9,19,29,39,49; gateway is explicit stop; entry choice from gateway | PRODUCT_DEFAULT_ADOPTED |
| B-10 | Finish position private lane cell `H_h(5)`; state `FINISHED`, immutable | PRODUCT_DEFAULT_ADOPTED |
| B-11 | 66 route positions (60 main + 6 lane); 65 steps start→finish | PRODUCT_DEFAULT_ADOPTED |
| B-12 | Rotation `h→h+1`: +10 cells (+60°); starts/gateways/lanes/safe pattern invariant | PRODUCT_DEFAULT_ADOPTED |

## A.7 Active-team mapping (B-13 structural approved; balanced method P-17)

For `m` active teams among the six permanent house slots, the rotationally even
patterns (up to rotation/reflection) minimize gap variance where gap vector `d`
is the clockwise distance in house slots between consecutive active slots and
the ideal gap is `6/m`:

| Active teams `m` | Balanced slot indices | Cyclic gaps | Gap variance |
|------------------|-----------------------|-------------|--------------|
| 2 | `{0,3}` | 3,3 | 0 |
| 3 | `{0,2,4}` | 2,2,2 | 0 |
| 4 | `{0,1,3,4}` (or rotations/reflection `{0,2,3,5}`) | 1,2,1,2 | 0.25 each (minimum possible) |
| 5 | `{0,1,2,3,4}` (any rotation: omit one slot) | 1,1,1,1,2 | 0.16 each (population variance; minimum) |
| 6 | `{0,1,2,3,4,5}` | 1,1,1,1,1,1 | 0 |

Exact balanced patterns do not exist for 4 and 5 teams because 4 and 5 do not
divide 6; these patterns minimize imbalance. Geometry is never regenerated for
inactive houses: all 60 main-track cells remain, and only active houses'
bases/lanes exist.

## A.8 House selection reconciliation (P-17; recommendation PRODUCT_DEFAULT_ADOPTED)

The approved statements "players may select any available house" and "selected
houses should be distributed as evenly as possible" conflict when players pick
adjacent houses. Three policies:

| Option | Description | Pros | Cons | Status |
|--------|-------------|------|------|--------|
| **H-1 Balanced selection suggestions** (recommended) | Lobby displays/ranks maximally balanced house sets for the active team count. Players may claim any unoccupied house; final config records exact choices. Public matchmaking auto-assigns balanced slots; private rooms allow any choice with a balance warning. | Preserves every player's chosen house; no silent remap; simple config; fair default in matchmaking. | Private-room players can still choose an unbalanced set and must accept that consequence. | PRODUCT_DEFAULT_ADOPTED |
| H-2 Restricted balanced selection | Only sets whose slot gaps match the balanced patterns above are accepted; players claim houses within an allowed balanced set (or system picks one rotation). | Guarantees balanced starts in all matches. | Restricts "any available house"; premade groups may be blocked from desired houses; rotations/reflections need additional ordering rules. | PRODUCT_DEFAULT_ADOPTED |
| H-3 Balanced physical seat assignment | Teams receive balanced board seat positions (e.g. 2→opposite seats) independent of chosen house name; house name/colour becomes team branding decal, or team identity is mapped to seat. | Always balanced, even for arbitrary brand/house wishes. | Effectively changes selected house identity or severs house identity from physical base/lane; conflicts with "do not silently change a player's selected house"; confusing 3D board. | PRODUCT_DEFAULT_ADOPTED |

**Recommendation: H-1, combined with deterministic balanced auto-assignment in
public matchmaking.** Private-room hosts/players retain explicit arbitrary
choice with a clear warning if the set is not maximally balanced. Never remap a
player's house silently. If ranked modes later demand strict fairness, H-2 can be
enabled only for ranked queues as a separately approved policy. PRODUCT_DEFAULT_ADOPTED.

---

# PART B — MOVEMENT EDGE CASES

Each item records: ambiguity, why it matters, options, recommendation, status,
dependent tasks. All recommendations PRODUCT_DEFAULT_ADOPTED.

### B.1 Roll of 1 when both base and board tokens are eligible (P-04)
- **Ambiguity:** die 1 permits base exit and can also move an active token; is
  the player free to choose either?
- **Why it matters:** determines legal exits, control/blocking near start, and
  legal-move enumeration; roll 6 already grants an explicit choice.
- **Options:** (a) player chooses release or a legal board move on 1; (b) 1
  always releases a base token if one exists; (c) 1 only moves board tokens
  (base release only on 6).
- **Recommendation:** (a) player choice, symmetric with the approved roll-6
  choice and preserving agency; releasing consumes the die at start cell.
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** 3C-06, 3D-02/04, tests.
- **Dependent tasks:** RulesEngine base-exit legality, legal-move generator,
  orchestrator move selection.

### B.2 Home-lane entry eligibility and choice timing (P-05)
- **Ambiguity:** "may choose whether to enter home lane when eligible" does not
  define eligibility boundary: must the token start the move on its gateway, or
  may it enter while passing the gateway on a roll?
- **Why it matters:** changes route length, whether players can decline entry,
  and whether a long roll can finish from before the gateway.
- **Options:** (a) explicit gateway-stop model (A.1): token at own gateway may
  enter with die `d` to `H(d−1)` or continue on main track; (b) passing-entry
  from `q < N−1`: a roll reaching/passing the gateway may choose lane entry
  instead of main-track landing; (c) forced entry once exact roll lands on
  gateway.
- **Recommendation:** (a) explicit gateway-stop model; simple, deterministic,
  testable, preserves choice to make one more lap; entry overshoot (`d>L`)
  illegal only for lane entry, main-track move still legal.
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** geometry B-09; 3C-05/06; 3D-06.
- **Dependent tasks:** Board route helpers, MovementEngine transition, finish
  validation.

### B.3 Third consecutive six treatment (P-11)
- **Ambiguity:** player loses current turn on third consecutive six, but is the
  third-six move itself cancelled, or resolved then turn ends?
- **Why it matters:** impacts capture/finish ability on the third six, bonus
  state, fairness and event history; rollback of earlier moves must be avoided.
- **Options:** (a) cancel third-six move and all bonus; end opportunity; earlier
  resolved moves/captures/finishes remain permanently; (b) resolve the third-six
  move normally (may capture/finish), then cancel bonus roll and end
  opportunity; (c) cancel only the bonus roll, resolve the move, then lose the
  turn (adds complexity and still ends the opportunity).
- **Recommendation:** (a) cancel third-six movement and all bonus, end current
  opportunity immediately, keep all earlier resolved state; emit `TurnForfeited`.
  No rollback of earlier moves. If a team had already completed via earlier
  moves, standard placement processing applies before any further roll.
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** R-21/P-11; 3E-03, 3E-06.

### B.4 Consecutive-six counter scope and reset point (P-11)
- **Ambiguity:** where the counter lives and when it resets (opportunity, player
  change, team block, solo's second opportunity, non-six, skip).
- **Why it matters:** incorrect scope lets another participant's rolls influence
  the current player's streak or carries penalty across opportunities.
- **Options:** (a) per scheduled-player opportunity; reset on any non-six, any
  opportunity start/end, skip/no-legal, team removal or match end; (b) per player
  identity across opportunities; (c) per team block.
- **Recommendation:** (a) per current opportunity; no other player's roll ever
  touches it; solo's second scheduled opportunity starts fresh; counters are
  zeroed whenever an opportunity ends/is skipped/no legal move; third-six
  forfeit resets at end before next scheduled player. Note: first and second six
  increment across the same opportunity including bonus rolls.
- **Status:** PRODUCT_DEFAULT_ADOPTED (interacts with B.3). **Depends on:** 3E-02/03/06.

### B.5 Maximum same-team stack size (P-07)
- **Ambiguity:** "same-team tokens can stack" has no stated cap.
- **Why it matters:** occupancy checks, visual stacking, legality and capture
  cardinality need a defined limit.
- **Options:** (a) no cap beyond four team tokens (all 4 may share a cell);
  (b) cap 2; (c) cap 1 outside base/start.
- **Recommendation:** (a) up to all four team tokens (natural cap = 4) on main
  track, safe cells, and private lane cells; no separate cap; no blockade.
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** geometry/P-07; 3D-02/03.

### B.6 Occupancy and landing on an occupied safe cell (P-08)
- **Ambiguity:** safe cells prevent capture, but may an opponent land there if
  occupied? Can own/team stack there?
- **Why it matters:** without coexistence/capture ability, landing on an occupied
  opponent safe cell is impossible; need explicit legality.
- **Options:** (a) own/team may stack up to cap on safe cell; opponents may not
  land on a safe cell occupied by any token (cannot capture protected token, and
  opponents cannot share); passage through still allowed (no blockade);
  (b) opponents may coexist on safe cells; (c) any occupied safe cell blocks
  landing for everyone.
- **Recommendation:** (a): safe cells remain capturable-protected; same-team
  stacking allowed; opponent landing blocked only while occupied by another
  token (no blockade to passing through); leaving the safe cell removes
  protection.
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** R-07/R-13/R-14; 3D-02.

### B.7 Base-exit landing interactions (P-04/P-07/P-08)
- **Ambiguity:** what if own/team tokens or opponent tokens occupy the start
  cell when a token exits base on 1/6?
- **Why it matters:** base exit could otherwise capture protected tokens or
  violate opponent occupancy.
- **Options:** (a) with recommended starts safe (B-07): own/team exit stacks on
  own/team-occupied start; exit illegal while an opponent occupies the start
  (cannot capture safe, cannot share occupied cell); no capture on base exit;
  (b) base exit always allowed by displacing opponent; (c) base exit prohibited
  whenever any token is on start.
- **Recommendation:** (a); release consumes die at start, no extra movement; if
  start were non-safe under another geometry, apply normal capture rules
  instead. Start cells are safe in G-2.
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** B-07/P-08; 3D-04.

---

# PART C — CAPTURE EDGE CASES

### C.1 Multiple teammate tokens on destination with Friendly Fire enabled (P-09)
- **Ambiguity:** "multiple eligible opponent tokens are captured" is approved,
  but cardinality for multiple teammate tokens under FF is unspecified.
- **Why it matters:** determines fairness, atomic capture set, bonus event count.
- **Options:** (a) all other teammate tokens on destination captured atomically
  (mover excluded); (b) only one chosen/deterministic teammate token captured;
  (c) no multi-teammate capture (landing disallowed if >1).
- **Recommendation:** (a); all other teammate tokens on the destination return to
  their own team base; mover never captured; one capture event/bonus source;
  unrelated tokens unchanged; FF disabled = no capture, teammates protected.
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** R-13/R-16/P-09; 3D-04/05.
- **Dependent tasks:** capture resolver, FF config, bonus evaluator.

### C.2 Capture applicability in private home lanes (P-09)
- **Ambiguity:** can a token in its private home lane be captured (by opponent
  or teammate via FF)?
- **Why it matters:** home-lane entry is a private route; capture there would
  require cross-lane entry rules and could undermine private-lane geometry.
- **Options:** (a) private home lanes are exempt from all capture (opponents
  cannot enter; teammates may occupy/stack but no capture events there);
  (b) Friendly Fire capture applies inside own lane; (c) normal capture applies.
- **Recommendation:** (a) home lanes are private and exempt from all capture
  (including FF); no capture bonus source triggers from lane behavior; finished
  tokens immutable. Home-lane stacking per B.5 (up to 4 team tokens).
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** geometry B-06/B-09; 3D-02/04/05.

### C.3 Landing on a safe cell with same-team stack / FF-enabled teammate stack (P-08/P-09)
- **Ambiguity:** if FF is enabled and teammate tokens occupy destination, does
  landing automatically capture all eligible teammates? What if destination is
  safe?
- **Why it matters:** FF is "allowed", not necessarily forced; safe protection
  is absolute; bonus could be wrongly granted.
- **Options:** (a) automatic capture of all eligible teammates on non-safe
  destination when FF enabled, none on safe; (b) player may choose capture or
  merely stack even on non-safe; (c) teammate stacks are never captured.
- **Recommendation:** (a) automatic on non-safe; on safe cells safe protection
  overrides FF so teammates stack and no capture/bonus occurs. Opponent landing
  on occupied safe cell blocked (B.6). FF disabled: landing on teammate stack
  allowed (same-team stack) with no capture.
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** B.6; 3D-02/04/05.

### C.4 Base-exit capture (P-04/P-09)
- **Ambiguity:** does releasing a token from base capture tokens already on its
  start cell?
- **Why it matters:** base exit is not a normal dice move along track; start may
  be safe and/or occupied.
- **Options:** (a) no capture on base exit when start is safe (G-2); opponent on
  start blocks exit; own/team stack allowed; (b) base exit captures eligible
  opponents and grants bonus; (c) base exit ignores occupancy.
- **Recommendation:** (a) for G-2 (start cells in safe set). If a future geometry
  makes start non-safe, apply normal capture atomically to all eligible tokens
  on start. No bonus from base release itself unless a capture event occurs.
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** B.7/P-04; 3C/4.

---

# PART D — MATCH LIFECYCLE

### D.1 Duo player ordering within a team (P-10)
- **Ambiguity:** in "Round 1 A1→B1…, Round 2 A2→B2…", which teammate is A1 vs
  A2, and does order alternate?
- **Why it matters:** interleaved rounds place first members earlier; same
  opportunity ordering needed for deterministic scheduler/reconnect.
- **Options:** (a) server-seeded deterministic order fixed at match start
  (stored in config; Round 1 first, Round 2 second; repeat each cycle);
  (b) lobby/join order; (c) lower player ID; (d) alternate each cycle.
- **Recommendation:** (a) deterministic seeded order at match start, persisted in
  match config; no mid-match reordering; solo's two rounds use same player.
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** 3E-02.

### D.2 Reconnect after the player's opportunity was already skipped (P-15)
- **Ambiguity:** 60-second timeout auto-skips current opportunity; what if player
  reconnects later?
- **Why it matters:** must not replay/duplicate actions or alter turn order;
  client needs clear status.
- **Options:** (a) no replay/rollback; restore full state; wait for next regular
  scheduled opportunity; skipped opportunity not restored/refunded; (b) restore
  skipped opportunity immediately out of order; (c) forfeit team's future turns.
- **Recommendation:** (a). Within the 60s window, reconnect resumes exact pending
  state (dice/move indistinguishable); after skip, reconnect restores authoritative
  state/placement/event sequence and waits for the next scheduled opportunity;
  unrelated turn order unchanged. Duo teammate still keeps own opportunity.
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** 3E-04 / 3F-05; Phase 7 reconnect.

### D.3 Match timeout and final termination (P-18)
- **Ambiguity:** match continues after first place; what ends it if some teams
  never finish?
- **Why it matters:** otherwise match could never terminate; placements must be
  deterministic and final actions frozen.
- **Options:** (a) natural end when only one unfinished team remains (its rank
  determined) OR all teams finished; plus configurable server-side match time
  cap enforced by application layer, which freezes state and computes remaining
  placements; (b) fixed maximum rounds; (c) admin termination only.
- **Recommendation:** (a): natural end when placements are fully determined (all
  teams finished, or one unfinished team remains after completions); overall
  match time cap configurable per room/matchmaking (no value hard-coded in
  engine; application clock invokes termination), default proposed 90 minutes
  pending product choice; per-opportunity inactivity handled by reconnect/skip
  layer. Engine provides deterministic termination operation/event, no timers.
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** R-26/P-18; Phase 5/6/9.

### D.4 Abandoned team treatment (P-18)
- **Ambiguity:** what if all players of a team disconnect permanently or leave?
- **Why it matters:** affects queue, placements and whether teammates can
  continue/return.
- **Options:** (a) keep team in cycle with auto-skip on expired opportunities;
  mark `ABANDONED` only for display after a full cycle of misses; allow reconnect
  until match end; never auto-victory; (b) remove team after missed cycle and
  assign last place; (c) allow teammate takeover.
- **Recommendation:** (a) for disconnect/absence: auto-skip each scheduled
  opportunity after 60s; team remains in remaining scheduling; if host/admin
  explicitly removes/abandons a team, apply deterministic bottom placement by
  progress formula and remove from queue; no silent team deletion from mere
  disconnect before match termination. Explicit leave/abandon status in match
  config pending approval.
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** P-15/P-18; Phase 5/7.

### D.5 Remaining placement calculation (P-18)
- **Ambiguity:** how to rank teams that have not finished four tokens when match
  ends by timeout/admin/one-remaining?
- **Why it matters:** final standings need deterministic, testable ordering.
- **Options:** (a) finished teams ranked by completion order; unfinished teams by
  finished-token count desc, then total route progress desc, then earliest
  sequence reaching last checkpoint / seeded tie-break; (b) by finish count then
  capture count; (c) random.
- **Recommendation:** (a) with normalized per-token route progress:
  `BASE=0`; main-track progress `q+1` (`1..N`); lane `H(j)=N+1+j`; finished
  `N+L+1`; sum across four tokens (0..4·(N+L+1)). Ordering key for unfinished
  teams: (1) more finished tokens, (2) higher total progress, (3) earlier
  sequence reaching the latest token/finish if available, (4) seeded deterministic
  draw fixed at match start. Natural-end remaining team receives next available
  place. Ties broken deterministically, never silently shared unless P-18 says
  so.
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** geometry values; 3E-05/3F.

### D.6 Tie-breaking (P-18)
- **Ambiguity:** exact ties in progress/finished count possible.
- **Why it matters:** placement determinism and event/replay consistency.
- **Options:** share placement, seeded random draw, slot index order, earliest
  match-point reached.
- **Recommendation:** deterministic seeded draw (seed stored in match config)
  after the objective keys in D.5; no random calls outside injected seeded RNG;
  no shared places. PRODUCT_DEFAULT_ADOPTED.

### D.7 Administrative termination (P-18)
- **Ambiguity:** host/admin/system may need to stop a broken or abusive match.
- **Why it matters:** must freeze state consistently and assign final places.
- **Options:** (a) authorized server admin/host termination with reason,
  freezing state and computing placements via D.5, emitting `MatchFinished`;
  no further actions; (b) void match no placements.
- **Recommendation:** (a) with audit event (actor/reason/timestamp at application
  layer); no rollback; placements computed/frozen; host may terminate only in
  private rooms if authorized by match service; engine operation deterministic.
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** 3F/6/7.

---

# PART E — RESOLUTION ORDERING

### E.1 Turn resolution order and pending-state model (P-16, R-20)
- **Ambiguity:** exact ordering of roll validation, legal-move validation,
  movement, capture, finish, bonus evaluation, bonus roll, placement/completion,
  and schedule advancement; whether roll and move are separate pending states.
- **Why it matters:** event order, nested bonus rolls, winning/placement checks,
  no-legal-move, skip and reconnect resumption all depend on it.
- **Options:** separate pending states `AWAITING_ROLL → AWAITING_MOVE → resolve`
  (recommended) vs atomic roll+move action.
- **Recommendation:** keep separate server-authoritative pending states:
  1. Scheduler starts opportunity for active scheduled player (sets active team,
     player, round; clears dice/pending flags; emits `PlayerScheduled`/`TurnStarted`).
  2. `roll_dice`: validate scheduled player/active team/no pending roll/not
     removed; generate/record dice (client never supplies). The approved
     penalty is loss of turn on three consecutive sixes; under recommendation
     B.3 (PRODUCT_DEFAULT_ADOPTED), cancel the third-six move and bonus and end the
     opportunity immediately. Otherwise compute legal moves using the shared
     predicate. If no legal move, auto-end opportunity (R-24) and advance
     schedule. Else wait `AWAITING_MOVE`.
  3. `move_token`: validate scheduled player/team ownership, pending dice/state,
     token, exact move legality; apply movement atomically (base exit, track,
     gateway entry choice, finish, safe protection, stacking, capture per P-09/
     P-04/P-05/P-07/P-08).
  4. Resolve capture atomically; finish token state; evaluate bonus sources
     (`Q`) from this resolved action after capture/finish; evaluate team
     completion/placement. If team completed: record placement, remove from
     future queue, emit completion/placement, no bonus roll for that team; if
     match placements now complete, terminate match.
  5. If not completed and `Policy(Q)` grants one bonus roll: consume bonus state,
     stay with same scheduled player/opportunity, emit `BonusGranted` with all
     sources and primary source, transition to `AWAITING_ROLL` for bonus roll.
     Otherwise end opportunity, clear opportunity-scoped dice/six/bonus fields,
     advance scheduler to next active/non-completed opportunity; if active teams
     remain continue, else finalize.
  6. Rejected actions at any step return state/events unchanged.
- **Status:** PRODUCT_DEFAULT_ADOPTED. **Depends on:** P-04/P-05/P-07/P-08/P-09/P-10/P-11/
  P-15/P-18 approvals; 3E-06/3F-02/03.

---

## Approval summary (single response requested)

Recommended choices for product-owner decision:

1. **Geometry:** approve G-2 Balanced 60 vector B-01..B-12; confirm B-03/B-13
   already approved.
2. **P-01:** confirm natural name→colour pairing and listed order (or specify
   changes).
3. **P-17:** approve H-1 balanced suggestions + public auto-assignment (or H-2/
   H-3).
4. **P-04/P-05/P-07/P-08/P-11:** approve B.1–B.7 recommendations.
5. **P-09:** approve C.1–C.4 recommendations.
6. **P-10/P-15/P-16/P-18:** approve D.1–D.7 and E.1 recommendations.

Once approved, update canonical §1.5/§4/§8 and the decision register to record
the approvals, then begin implementation plan Phase 3C (now Phase 3 in the
master roadmap). No geometry-dependent code has been or will be written before
that approval.
