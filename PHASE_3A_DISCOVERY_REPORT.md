# Phase 3A — Discovery and Rule Audit Report

**Project:** Ludo Battle Arena
**Repository:** `C:\Users\KISHORE S\OneDrive\Desktop\Ludo-Battle-Arena`
**Date:** 2026-12-25
**Scope executed:** Phase 3A only (inspect, audit rules, establish baseline)
**Phase 3 overall status:** BLOCKED — awaiting product confirmation of Ludo rules (Phase 3B)
**Application code modified:** NONE (documentation and memory files only)

---

## 0. Baseline and inputs

### 0.1 Files inspected

- Root instructions and roadmap: `CLAUDE.md`, `DEVELOPMENT_ROADMAP.md`
- Rules framework: `.claude/rules/07-game-engine.md`, `.claude/rules/08-game-rules.md`
- Memory/knowledge: `.claude/memory/{TASKS,PROGRESS,KNOWN_ISSUES}.md`,
  `.claude/knowledge/architecture.md`, `.claude/knowledge/database-schema.md`
- Game design: `docs/game-design/rules-pending-confirmation.md`
- Architecture: `docs/architecture/multiplayer.md`
- Engine source: `backend/app/game_engine/{__init__,board,dice,movement,rules,turn_manager,state}.py`
- Engine tests: `backend/tests/unit/{test_board,test_dice,test_movement_and_turn,test_rules}.py`,
  `backend/tests/game_engine/__init__.py`
- Prior phase reports: `PHASE_ZERO_AUDIT_REPORT.md`, `PHASE_1_REPORT.md`, `PHASE_2_REPORT.md`

No `AGENTS.md` exists in the repository. Git is not initialized, so review was done
against the actual source files rather than commits/diffs.

### 0.2 Test baseline (re-executed before any edits)

Command run from `backend/` with the working interpreter
`C:\Users\KISHORE S\AppData\Local\Python\pythoncore-3.14-64\python.exe`:

| Scope | Result | Notes |
|-------|--------|-------|
| Full backend suite (`pytest`) | **64 passed, 0 failed** (155 warnings, 12.33s) | 17 game-engine + 28 authentication + 19 database tests |
| Game engine tests only (board, dice, movement/turn, rules) | **17 passed, 0 failed** (1 warning, 0.13s) | 5 board + 5 dice + 4 movement/turn + 3 rules |

Warnings are environment/deprecation warnings from pytest-asyncio on Python 3.14
and Pydantic v2; none are engine failures. `backend/pyproject.toml` has
`addopts = "-q"`; passing an extra `-q` on the command line suppresses the final
summary line, so the baseline run intentionally omitted the extra `-q`.

A read-only probe script was run from the approved temp directory
(`C:\Users\KISHORE S\AppData\Local\Temp\opencode\phase3a_probe.py`). It is outside
the repository and is not part of the project; it was used only to confirm
suspected defects listed in Section A.4.

---

## A. Discovery Report

### A.1 Existing engine architecture

The engine is a pure-Python package with no imports of FastAPI, MongoDB, HTTP,
WebSocket, React, or network libraries (verified by source inspection and import
grep). It exports public names through `backend/app/game_engine/__init__.py`.

| File | Existing responsibility | Observed implementation |
|------|-------------------------|-------------------------|
| `board.py` | Board geometry and configuration | `BoardConfiguration` frozen dataclass; `Board` holds config and a safe-cell set; no token state |
| `dice.py` | Random/seedable dice | `Dice(sides=6, seed=None, rng=None)`; `DiceRoll(value, sides)` frozen with `is_six`; `reseed` helper |
| `state.py` | Game/token state models | `TokenState` string constants; `Token` plain mutable class; `PlayerState` and `GameState` mutable dataclasses |
| `movement.py` | Compute movement result | `Move`, `MoveResult` frozen dataclasses; `MovementEngine.move_token` returns a new `GameState`; capture detection only; no validation |
| `rules.py` | Move legality | `MoveValidation(legal, reason)`; `RulesEngine.validate` checks turn, dice, token, base exit, track/safe-cell and home-column rules |
| `turn_manager.py` | Turn sequencing | `TurnOutcome`; `TurnManager.roll_dice` and `next_turn`; no post-move resolution or extra-roll orchestration |
| `__init__.py` | Public exports | Re-exports engines, models and constants; no framework or DI machinery |

### A.2 Answers to the ten discovery questions

**1. Existing game board representation**

`BoardConfiguration` defaults:

- `track_length = 52`
- `player_count = 4` (validation currently accepts 2, 3, or 4)
- `home_entry_distance = 51`
- `home_column_length = 6`
- `tokens_per_player = 4`
- `safe_cells = frozenset()` (empty by default)

`Board` is an immutable view that answers geometry questions:

- `start_cell(player_id)` = `(player_id * (track_length // player_count)) % track_length`
- `advance(cell, steps)` = `(cell + steps) % track_length`
- `home_entry_cell(player_id)` = `(start_cell(player_id) + 51) % track_length`
- `home_column_cell(player_id, column_index)` = `-(player_id * home_column_length + column_index + 1)`
- `is_safe_cell(cell)` and `is_home_column_cell(cell)`

The board does not hold tokens or game state; all token state lives in `GameState`.

**2. Current board coordinate system**

- Main track: integers `0..51` (wraparound modulo 52).
- Home columns: negative integers. For player 0 with the default length 6:
  `-1..-6`; player 1: `-7..-12`; and so on, using the formula above.
- Base: `cell is None` with `state == "in_base"`.
- Finished: `state == "in_home"`; `movement.py` currently sets `cell` to the
  player's last home-column cell (not a dedicated home sentinel).
- Starts by player count:
  - 4P: `0, 13, 26, 39`; home entry cells `51, 12, 25, 38`.
  - 2P: `0, 26`; home entry cells `51, 25`.
  - 3P: `0, 17, 34`; home entry cells `51, 16, 33` (asymmetric; see D-11).
- Home-column decoding in `movement.py` and `rules.py` uses `(-cell - 1) % 6`,
  hard-coded to length 6 (see D-04).

**3. Existing dice implementation**

- `Dice(sides=6, seed=None, rng=None)` wraps `random.Random` and returns
  `DiceRoll(value=rng.randint(1, sides), sides=sides)`.
- Seeded construction is deterministic; an existing probe with an injected
  `rng` object (`randint` method returning a fixed value) also worked, so
  randomness is test-injectable at the `Dice` boundary.
- `DiceRoll` has no validation: `DiceRoll(value=99, sides=6)` constructs
  successfully (see D-08).
- `Dice.reseed(seed)` mutates the RNG state.
- Roll timing/gating is intended to live in `TurnManager`.

**4. Current token movement logic**

`MovementEngine(board).move_token(state, player_id, token_index, steps)`:

- Returns a `MoveResult(new_state, captured_player_id, captured_token_index, won)`.
- `IN_HOME`: returns the token unchanged.
- `IN_BASE`: places the token on `board.start_cell(player_id)` as `ON_TRACK`.
  It does not check the dice value, player, or steps — that is left to rules.
- `ON_TRACK`: computes `target = board.advance(cell, steps)`. If
  `target == board.home_entry_cell(player_id)`, the token becomes
  `IN_HOME_COLUMN` at column index 0; otherwise it stays `ON_TRACK` at `target`.
  It does not detect wrapping past the home entry.
- `IN_HOME_COLUMN`: decodes the column index with a hard-coded `% 6`; if
  `column_index + steps >= home_column_length` it becomes `IN_HOME` at the last
  column cell, otherwise it advances inside the column.
- Capture: `_resolve_capture` finds the first opponent `ON_TRACK` token on the
  same non-safe cell and returns its `(player_id, token_index)`, but **the
  captured token is never moved or returned to base**.
- Win: `_has_won` just returns the existing `player_state.finished` flag, which
  no engine code ever sets.
- There is no validation of player ownership, turn, dice presence, or payload
  bounds; invalid `player_id`/`token_index` raise `IndexError`.

**5. Existing turn-management implementation**

- `TurnManager(dice).roll_dice(state, player_id)` rejects a finished match,
  a wrong player, or an already-pending dice; otherwise it rolls and returns a
  new state with `dice_value` set and `pending_six_roll = roll.is_six`.
  `TurnOutcome.turn_continues` is set from `roll.is_six`.
- Despite the docstring ("otherwise the turn passes to the next player"),
  `roll_dice` does **not** advance the turn; `current_player` and `dice_value`
  remain until the caller invokes `next_turn`.
- `next_turn(state)` returns a new state with the next player index modulo
  `len(players)`, `dice_value=None`, `pending_six_roll=False`; it is a no-op
  once `winner is not None`.
- Missing: move application/finalization, extra roll after move, consecutive-six
  handling, extra turns after capture/home, no-legal-move pass, skipping
  finished/absent players, and any integration with `MovementEngine`.

**6. Existing game-state model**

- `TokenState`: plain class with string constants `IN_BASE`, `ON_TRACK`,
  `IN_HOME_COLUMN`, `IN_HOME`. Not an enum.
- `Token`: plain class `(player_id, index, state, cell)` with value `__eq__`.
  Mutable.
- `PlayerState`: dataclass `(player_id, tokens, home_tokens=0, finished=False)`.
- `GameState`: dataclass `(players, current_player=0, dice_value=None,
  pending_six_roll=False, winner=None, move_count=0)` and a `player()` helper.
- `home_tokens`, `finished`, `pending_six_roll`, `winner` and `move_count` are
  never updated meaningfully by movement/turn logic (`move_count` is incremented
  in `MovementEngine.move_token`; the rest are inert).
- `state.py` describes the model as immutable, but every class is mutable and
  existing tests mutate tokens/dice directly.

**7. Existing rule validation**

`RulesEngine.validate(state, move)` currently checks, in order:

1. `state.winner is None` ("Game already won").
2. Player index in range.
3. `move.player_id == state.current_player`.
4. `state.dice_value is not None`.
5. Token index in range.
6. `move.steps == state.dice_value`.
7. Token is not `IN_HOME`.
8. `IN_BASE` requires `dice_value == 6`.
9. `ON_TRACK`: legal if landing exactly on the player's entry cell; rejects
   landing on a safe cell occupied by another player's token; otherwise legal.
10. `IN_HOME_COLUMN`: rejects `column_index + steps > 6` (literal 6).
11. Unknown token state rejected.

Not present: capture eligibility/effect, legal-move generation, win checks,
extra-turn resolution, home-entry overshoot rejection, passed-cell/blockade
logic, dice-value range validation, token owner consistency, safe-cell
coexistence semantics, and any policy for no-legal-move turns.

**8. Current test coverage**

| Test file | Tests | Covered behavior | Notable gaps |
|-----------|-------|------------------|--------------|
| `test_board.py` | 5 | Default config constants; starts are distinct; custom safe cells `{1,2,3}`; wrap `advance(50,4)==2`; invalid player id raises | Exact starts/entry cells; home-column IDs; invalid config; safe-cell defaults; 2P/3P geometry; `is_home_column_cell` misuse |
| `test_dice.py` | 5 | Values in 1..6; seed determinism; different seeds differ; reseed repeatable; invalid sides raises | Invalid `DiceRoll`; injected fixed RNG; `roll_many` edge cases; sides other than 6 |
| `test_movement_and_turn.py` | 4 | Roll sets dice; wrong player roll rejected; direct base exit on six; `next_turn` advances and clears dice | Capture effect; wraparound/home entry; home column; overshoot; win; finished tokens; direct-movement misuse; extra rolls; no legal move; six-turn behavior |
| `test_rules.py` | 3 | Roll required before move; six required to leave base; steps must equal dice | Wrong player, invalid token index, finished token; safe-cell behavior; home column; overshoot; win; token owner mismatch |
| `tests/game_engine/__init__.py` | 0 collected | Contains a `test_engine_imports` function in `__init__.py` | Not collected because `python_files = ["test_*.py"]` and file is an `__init__.py`; actual engine tests live in `tests/unit/` |

The existing suite is a foundation smoke suite. It passes, but most Phase 3
acceptance behaviors are untested because they are not implemented.

**9. Missing game mechanics (summary)**

- Capture effect (returning captured tokens to base); multi-capture.
- Safe-cell set defaults and safe-cell coexistence/protection semantics.
- Home-entry boundary check and rejection of overshoot before the home column.
- Exact finish with configurable home-column length; removal of literal `6`.
- Win detection: `home_tokens`, `finished`, `winner` updates and match-end lock.
- Legal-move generation shared with validation/execution.
- Complete turn orchestration: roll → move → resolve, extra roll on six (and
  capture/home if confirmed), consecutive-six penalty, no-legal-move pass,
  explicit skip.
- Dice/state validation, invariant enforcement, and a guarded execution path.
- Typed errors/reason codes (current rejection reasons are free-form strings).
- Team play, rankings, and anything multiplayer-related (out of scope for Phase 3).

**10. Existing bugs and architectural weaknesses**

Detailed evidence is in Section A.4. Highest-impact items:

- Capture is detected but never applied.
- Win detection can never become true.
- Rolling past the home entry wraps to another lap and is accepted as legal.
- Home-column decoding hard-codes length 6 in two modules.
- `MovementEngine` can be called directly with illegal actions and still
  produces a new state.
- `TurnManager.roll_dice` does not pass the turn on a non-six despite its
  docstring, and there is no post-move resolution.

### A.3 Existing architecture assessment

**Strengths to preserve**

- Clean domain-only package; no framework, DB or transport imports.
- Small modules with the intended separation: board geometry, dice, movement,
  rules, turn manager, state.
- Frozen `BoardConfiguration`; `Board` is a read-only geometry view.
- Deterministic dice via seed and injectable RNG.
- Pure-return style in `MovementEngine`/`TurnManager` (return new objects rather
  than mutating inputs in place), which is the right foundation for replay.
- Existing public names and tests provide a compatibility baseline.

**Weaknesses to address after rule confirmation**

- **No enforced validation boundary.** `RulesEngine` and `MovementEngine` are
  independent public classes; nothing prevents a caller from moving without
  validating. `MovementEngine` should become an internal executor (or assert its
  preconditions) behind a single orchestrator.
- **Mutable state contradicts the documented model.** `Token`, `PlayerState`
  and `GameState` are mutable; `MovementEngine` shallow-copies the player list
  and shares untouched `PlayerState`/`Token` objects. Capture is not applied, so
  the copy-on-write capture rebuild is still to be designed.
- **Duplicated geometry knowledge.** Home-column decode logic (`% 6`) is copied
  in `movement.py` and `rules.py`, independent of `Board`; this violates single
  source of truth and breaks configured lengths.
- **Turn state is not modeled.** `dice_value` + `pending_six_roll` +
  `turn_continues` cannot express whose move is pending, whether an extra roll
  is owed, consecutive-six count, or match-finished transitions.
- **String rejection reasons are not stable API.** Tests assert substrings; no
  reason code enum exists. Existing messages should be preserved while adding
  stable codes if needed.
- **Permissive dataclasses.** Invalid states can be constructed (wrong dice
  values, empty players, mismatched tokens, inconsistent flags); there is no
  invariant validator.
- **Documentation drift.** See D-14.

### A.4 Confirmed defects and weaknesses (with evidence)

| ID | Severity | Location | Finding | Evidence / impact |
|----|----------|----------|---------|-------------------|
| D-01 | Critical | `movement.py:88-94`, `158-183` | **Capture is detected but not applied.** `_resolve_capture` returns `(other_id, other_index)`; no code changes the opponent token. | Probe (using the current empty safe-cell default; under the recommended R-14 safe set cell 13 would be a safe start): player 0 token moved from cell 10 by 3 to cell 13, where player 1 had a token on a non-safe cell. Result reported `captured_player_id=1`, `captured_token_index=0`, but opponent token remained `ON_TRACK` at cell 13. |
| D-02 | Critical | `movement.py:69-94`, `191-193`; `state.py:52-71` | **Win detection never triggers.** `home_tokens` and `finished` are never updated; `winner` is never set; `MoveResult.won` reads a stale flag. | Probe: player with two tokens `IN_HOME` (all tokens for that state) returned `finished=False`, `winner=None`, `home_tokens=0`. |
| D-03 | Critical | `rules.py:70-88`; `movement.py:120-136` | **Overshoot past the home entry wraps around and stays legal.** No relative-progress check; modulo arithmetic turns an overshoot into another lap. | Probe: player 0 token at cell 50 (entry cell 51), dice 6 → `RulesEngine.validate` returned `legal=True`; movement produced `ON_TRACK` at cell 4. This contradicts the exact-entry intent and the recommended R-10 rule. |
| D-04 | High | `movement.py:185-189`; `rules.py:98-101`; `board.py:109-121` | **Home-column length 6 is hard-coded in both decode paths**, while `Board` encodes with the configured `home_column_length`. | Probe: `Board(BoardConfiguration(home_column_length=5))`, player 1 token at its last column cell (`-10`), roll 1 → token stayed `IN_HOME_COLUMN` at `-10` and never finished. Configurable variants are broken. |
| D-05 | High | `movement.py:52-94` | **`MovementEngine.move_token` is an unguarded mutation path.** No player/turn/dice/ownership/state validation; out-of-range indices raise `IndexError`. | Probe: state `current_player=1`, player 0 base token, dice 3; direct `move_token(state, 0, 0, 3)` returned a state with player 0's token `ON_TRACK` at its start cell. Existing test `test_movement_engine_leaves_base_on_six` calls this path directly. |
| D-06 | High | `turn_manager.py:35-75` | **Non-six roll does not pass the turn; pending dice stays set; six extra-roll flag is not actionable.** | Probe with fixed RNG roll 3: result had `dice_value=3`, `current_player=0`, `turn_continues=False`. Caller must call `next_turn`; no method clears dice after a move or grants an extra roll. `pending_six_roll` is written but never read. |
| D-07 | Medium | `turn_manager.py:14`, `24` | **`Optional` is used in `TurnOutcome` without import.** Runtime works only because `from __future__ import annotations` postpones evaluation. | Probe: `typing.get_type_hints(TurnOutcome)` raised `NameError: name 'Optional' is not defined`. Breaks type-introspection tooling. |
| D-08 | Medium | `dice.py:19-28` | **`DiceRoll` accepts invalid values.** No `__post_init__` bounds check. | Probe: `DiceRoll(value=99, sides=6)` constructed; `is_six` was `False`. `GameState.dice_value` is also unvalidated. |
| D-09 | Medium | `state.py` throughout | **State is mutable despite "immutable" docstring; no invariant validation.** Token state/cell combos, owner fields, player counts, dice range and winner consistency are unchecked. | Existing tests assign `state.dice_value = 5`, `state.players[0].tokens[0].state = ...` directly. `MovementEngine` shares untouched player objects across old/new states. |
| D-10 | Medium (needs rule decision) | `board.py:36`; `rules.py:75-87`; `movement.py:171-172` | **Safe cells default to none, and the current occupied-safe-cell rule is an unconfirmed invention.** Rules reject an opponent landing on an occupied safe cell; capture detection skips capture on safe cells; own stacking is implicitly allowed. | Default config `safe_cells=frozenset()` means no real-board safe cells are active. Recommended R-15 (coexist on safe cells) differs from current rules; do not change until confirmed. |
| D-11 | Low–Medium | `board.py:38-44`, `80-127` | **Board/config validation gaps.** Only `track_length > 0`, `2 <= player_count <= 4`, `tokens_per_player > 0` are checked. No validation of `home_entry_distance`, `home_column_length`, safe-cell range/uniqueness, or distinct starts. `is_home_column_cell(-999)` returns `True`; `advance` accepts negative cells; 3P geometry is asymmetric. | Probe: 2P starts `[0, 26]`; 3P starts `[0, 17, 34]`, entries `[51, 16, 33]`; 4P starts `[0, 13, 26, 39]`. A config such as `track_length=2, player_count=4` yields spacing 0 (all starts identical). |
| D-12 | Low–Medium | `rules.py:52-68`; `movement.py:65-67` | **Token owner mismatch is not validated.** The engine fetches a token from the current player's list without checking `token.player_id == player_id`. | Only malformed/constructed states are affected, but `GameState` currently permits them. Should be covered by R-29 invariants. |
| D-13 | Low | `turn_manager.py:77-89` | **`next_turn` on an empty players list raises `ZeroDivisionError`; finished players are not skipped.** | `(current_player + 1) % len(players)` with `players=[]`; `GameState` permits empty lists. Whether finished players are skipped depends on confirmed turn rules. |
| D-14 | Low (docs/tests) | `rules-pending-confirmation.md`; `backend/tests/game_engine/__init__.py`; `DEVELOPMENT_ROADMAP.md` | **Documentation/test layout drift.** (a) The old pending-rules doc claims no changes to `movement.py`/`rules.py` are needed beyond configuration, which is false for capture effect, overshoot, win, legal moves and turn resolution. (b) The `test_engine_imports` function sits in `tests/game_engine/__init__.py` and is not collected by pytest. (c) Roadmap phase numbering (game engine as Phase 2) differs from execution numbering (Phase 2 Database, Phase 3 Game Engine). | Verified from pytest collection counts (17 engine tests, none from `tests/game_engine/__init__.py`) and file contents. Old rules doc is superseded by `docs/architecture/LUDO_GAME_RULES.md`. |

No application code was changed during discovery.

---

## B. Rule Decisions

### B.1 Selected variant

**None selected.** No Ludo variant has product sign-off yet. The complete rule
decision record is `docs/architecture/LUDO_GAME_RULES.md`.

### B.2 Rule status summary

`docs/architecture/LUDO_GAME_RULES.md` defines 30 rules (`R-01` through `R-30`).

| Category | Count | Rule IDs |
|----------|-------|----------|
| Decision `CONFIRMED` (fixed by Phase 3 brief / invariants) | 10 | R-05, R-09, R-12, R-13, R-17, R-19, R-20, R-21, R-29, R-30 |
| Decision `REQUIRES_CONFIRMATION` | 20 | R-01, R-02, R-03, R-04, R-06, R-07, R-08, R-10, R-11, R-14, R-15, R-16, R-18, R-22, R-23, R-24, R-25, R-26, R-27, R-28 |
| Code `IMPLEMENTED` as currently documented | 10 | R-02, R-03, R-04, R-05, R-07, R-09, R-12, R-13, R-17, R-19 |
| Code `NOT_IMPLEMENTED` (missing, partial or defective) | 20 | R-01, R-06, R-08, R-10, R-11, R-14, R-15, R-16, R-18, R-20, R-21, R-22, R-23, R-24, R-25, R-26, R-27, R-28, R-29, R-30 |

Each pending rule in `LUDO_GAME_RULES.md` includes the required decision,
alternatives, recommended default, engine effect and required tests.

### B.3 Recommended baseline (NOT CONFIRMED)

For convenience in Phase 3B, the recommended baseline is:

- 2 or 4 players, free-for-all, no teams; 4 tokens per player.
- 52-cell main track, clockwise; 4P starts `0,13,26,39`; 2P starts `0,26`.
- Safe cells `{0, 8, 13, 21, 26, 34, 39, 47}` for both 2P and 4P.
- 57-step route: 51 steps to home column 0, then 6 home-column cells to
  `FINISHED`; exact entry to the home column and exact finish; overshoot illegal.
- Six required to leave base and consumed; six grants one extra roll after the
  move; three consecutive sixes forfeits the turn on the third six before any
  move.
- No extra roll for capture or finishing a token.
- Captures send all opponent tokens on the non-safe landing cell back to base;
  safe-cell tokens cannot be captured; no own-token capture; stacking allowed,
  no blockades; tokens may coexist on safe cells.
- No legal move ends the turn immediately (no re-roll, even after a six).
- First to finish all 4 tokens wins; match ends immediately and rejects further
  actions.
- Explicit skip operation only; no timers in the engine.

### B.4 Decisions blocking Phase 3C

All 20 `REQUIRES_CONFIRMATION` decisions need sign-off before their dependent
behavior can be implemented. The most structurally blocking ones are:

- **R-06 / R-10 / R-11** — home path length, entry overshoot, exact finish.
  These determine board geometry, rules, movement, legal-move generation and
  many tests.
- **R-14 / R-15 / R-16 / R-18** — safe cells, coexistence, capture effect and
  stacking/blockades. These determine capture, base exit and legal moves.
- **R-22 / R-23 / R-24 / R-25 / R-26** — extra rolls, consecutive sixes and
  no-legal-move handling. These determine the turn state machine.
- **R-28** — win condition and match end.
- **R-01 / R-02 / R-03 / R-04 / R-07** — board setup and base exit.

The confirmation checklist is at the end of `docs/architecture/LUDO_GAME_RULES.md`.
A reply of "Approve recommended baseline" (or changes by rule ID) is sufficient
to proceed to Phase 3B.

---

## C. Implementation Report (Phase 3A only)

### C.1 Files created

| File | Purpose |
|------|---------|
| `docs/architecture/LUDO_GAME_RULES.md` | Canonical 30-rule decision record with statuses, recommended baseline and confirmation checklist |
| `PHASE_3A_DISCOVERY_REPORT.md` | This discovery and baseline report |

### C.2 Files modified (documentation/memory only)

| File | Change |
|------|--------|
| `docs/game-design/rules-pending-confirmation.md` | Replaced with a short pointer to the canonical decision record (removes contradictory "no code changes needed" claim) |
| `.claude/memory/TASKS.md` | Phase 3A complete; Phase 3B awaiting confirmation; Phase 3C–3F not started |
| `.claude/memory/PROGRESS.md` | Records Phase 3A discovery status, baseline and blocking rule decisions |
| `.claude/memory/KNOWN_ISSUES.md` | Adds confirmed engine defects and rule-confirmation blocker; corrects stale MongoDB wording |

### C.3 Features implemented

None. Phase 3 implementation (3C–3F) has not started and must wait for rule
confirmation. No application file under `backend/` or `frontend/` was modified.

### C.4 Architectural changes

None applied. Section E records the recommended direction for Phase 3C onward;
these are proposals pending rule confirmation, not current code.

---

## D. Test Report

| Item | Result |
|------|--------|
| Previous baseline (re-run at start of 3A) | 64 passed, 0 failed (full backend); 17 passed, 0 failed (game engine) |
| New unit tests added | 0 (rule-dependent behavior not implemented yet) |
| Tests executed at end of 3A | Full backend suite re-run after documentation-only edits: 64 passed, 0 failed; engine files: 17 passed, 0 failed |
| Failing tests | None |
| Application regressions | None (no application files changed) |

### D.1 Coverage gaps to close in Phase 3E

| Area | Required coverage (currently absent) |
|------|--------------------------------------|
| Board | Exact starts/entry for 2P/4P; home-column IDs across players; config validation; dynamic home length; different player counts rejected |
| Dice | `DiceRoll` invalid values; injected/scripted RNG; roll_many edge cases; state dice bounds |
| Movement | Base exit via validation; wraparound; home entry; exact finish; overshoot rejection; dynamic column length; finished token immovable; wrong token/player rejection |
| Capture | Single and multi-capture reset to base; safe-cell protection; no own capture; home-column immunity; original state unchanged |
| Safe cells | Confirmed safe set; coexist/landing on occupied safe cell; base exit onto safe start |
| Turns | Roll → move → resolve for six/non-six; extra rolls; three sixes; capture/home extra rolls if confirmed; no-legal-move pass; skip; post-win lock |
| Win | Partial tokens, all tokens, winner flag, `MoveResult.won`, actions after win |
| Legal moves | Every generated move validates and executes; exhaustiveness; empty cases; deterministic order |
| State integrity | Parameterized invalid actions leave state snapshot unchanged; every valid transition passes invariant checks; malformed states rejected |

### D.2 Existing tests that constrain the implementation

- `tests/unit/test_movement_and_turn.py::test_movement_engine_leaves_base_on_six`
  calls `MovementEngine.move_token` directly, bypassing `RulesEngine`. The
  existing test must keep passing; the guarded public path should be added as an
  orchestrator above both engines rather than by deleting/weakening this test.
- `tests/unit/test_rules.py` mutates `state.dice_value` and token `.state`
  directly and asserts substrings `"Dice not rolled"` and `"six"` in rejection
  reasons. Keep those reason strings (or maintain compatible messages) and avoid
  making existing dataclasses incompatible unless tests are updated deliberately
  with approval.
- `tests/unit/test_board.py::test_is_safe_cell` uses arbitrary custom safe cells
  `{1,2,3}`. Configurable custom safe cells must remain supported even when the
  default becomes the confirmed board set.

---

## E. Engineering Review (Phase 3C guidance)

### E.1 Performance considerations

- At most 16 tokens (4 players × 4 tokens); all operations are O(players ×
  tokens) or smaller. Pure Python copy-on-write state is negligible at this
  scale.
- No I/O, network, DB, or hidden global mutable state exists in the engine.
- Legal-move generation by validating each token is at most 4 checks per move;
  no optimization or caching is warranted.
- Replay/multiplayer will benefit from deterministic transitions and the
  already-injectable dice RNG.

### E.2 Maintainability considerations

- Preserve the six module boundaries. Do not collapse logic into one large
  class and do not add new third-party libraries.
- Make `Board` the single source of geometry (including dynamic home-column
  length, relative progress/steps-to-entry, safe cells) so no other module uses
  literal `6` or duplicates negative-ID math.
- Keep `RulesEngine` as the single legality authority and add centralized
  legal-move generation that shares its predicate. Avoid a second rule
  implementation in movement or turn code.
- Add a single deterministic orchestrator (for example on `TurnManager` or a
  small `GameEngine` facade in the same package) as the only public entry for
  roll/move/skip. It should validate first, call movement only for legal moves,
  apply capture/win, then resolve extra-roll or turn-pass. This is what future
  WebSocket handlers and AI will call; no transport or persistence code belongs
  in the engine.
- Keep `MoveResult` backward-compatible for existing fields while adding a list
  of all captures and finished-token information if needed.
- Prefer copy-on-write over mutating inputs. Keep constructor compatibility with
  existing tests; add `GameState.validate()`/invariant checks and call them at
  transition boundaries so malformed states cannot silently propagate.
- Represent token states and rejection reason codes clearly (string-valued enum
  for states); keep existing reason substrings for test compatibility.

### E.3 State consistency assessment

- Current state is *partially* consistent only when callers follow the intended
  rules path: `RulesEngine` rejects many invalid actions, but state is mutable
  and `MovementEngine` has no guard, so invalid transitions are possible.
- Capture and win bookkeeping are absent, so `new_state` is not a complete
  representation of the intended game after those events.
- After confirmation, each accepted action should satisfy the invariants listed
  under R-29; each rejected action should return the exact prior state. Capture
  must rebuild every affected opponent `PlayerState` so no token is shared and
  later mutated.

### E.4 Multiplayer readiness

- Keeping the engine deterministic, pure and independent of transport/DB is the
  correct foundation for server-authoritative play.
- The planned single-action orchestrator (`roll`, `move`, `skip`) maps cleanly
  to future WebSocket actions; idempotency (`clientMsgId`), sessions, room
  locking and persistence belong in the application/infrastructure layers
  (Phase 4+), not in this package.
- `GameState` serialization (JSON-friendly string enum values, plain ints/lists)
  and deterministic transitions support snapshots, replay and delta broadcast.
- No WebSocket, room, matchmaking, MongoDB, or frontend work was performed or is
  proposed for Phase 3.

### E.5 Security considerations

- No secrets, network calls, or persistence in the engine.
- A direct `MovementEngine` call with untrusted indexes can raise unhandled
  `IndexError`; the orchestrator must validate player/token/dice before
  execution to avoid 500s at the API boundary in later phases.
- Turn ownership and dice are server-authoritative inputs; validation must
  happen before mutation.

---

## F. Phase Status

| Phase | Status | Notes |
|-------|--------|-------|
| Phase 3A — Discovery and Rule Audit | **COMPLETE** | Engine inspected, baseline re-run (64 backend / 17 engine tests passing), 14 defect/gap findings documented, rule record written |
| Phase 3B — Rule Confirmation | **PENDING** | Awaiting product confirmation of the 20 `REQUIRES_CONFIRMATION` rules; no variant selected |
| Phase 3C — Core Mechanics | **NOT STARTED** | Blocked on 3B |
| Phase 3D — Turn and Win Logic | **NOT STARTED** | Blocked on 3B |
| Phase 3E — Validation and Testing | **NOT STARTED** | No new tests added yet |
| Phase 3F — Architecture Review | **NOT STARTED** | Will review actual diffs after implementation |
| **Phase 3 overall** | **BLOCKED / NOT COMPLETE** | No implementation work is claimed; acceptance criteria remain unverified until 3B–3F complete |

### Next action

1. Product owner reviews `docs/architecture/LUDO_GAME_RULES.md` and either
   approves the recommended baseline or records changes by rule ID (especially
   R-06, R-10, R-11, R-14–R-16, R-18, R-22–R-26, R-28).
2. Phase 3B finalizes the confirmed rule set and acceptance criteria.
3. Phase 3C begins core mechanics implementation against the confirmed rules.
