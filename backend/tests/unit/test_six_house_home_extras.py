"""A-G verification for the two inserted home-path cells in all six houses.

Covers:
A. path completeness and stable ids/indices/serialization
B. sequential movement through H4 -> EXTRA_1 -> EXTRA_2 -> FINISH
C. roll-of-six behaviour (no premature finish, bonus handled normally)
D. exact home entry/finish requirement for every house
E. overshoot rejection past EXTRA_2 / FINISH
F. six-house symmetry and uniqueness
G. regressions: outer track, captures, safe cells, stacking, bonus rolls, turns
"""

from __future__ import annotations

import pytest

from app.game_engine.six_house import (
    ArenaEngine,
    BonusPrimary,
    BonusSource,
    DEFAULT_BOARD,
    EventType,
    InvalidActionError,
    MoveRoute,
    TokenState,
    TurnPhase,
    evaluate_move,
    state_from_dict,
    state_to_dict,
    validate_state,
)
from app.game_engine.six_house.board import (
    HOME_ENTRY_PROGRESS,
    HOME_EXTRA_CELL_COUNT,
    HOME_EXTRA_LANE_INDICES,
    HOME_LANE_CORRIDOR_CELLS,
    HOME_LANE_LENGTH,
    LANE_PROGRESS_OFFSET,
    LAST_LANE_PROGRESS,
    STEPS_START_TO_FINISH,
    TOTAL_ROUTE_POSITIONS,
)
from app.game_engine.six_house.scenarios import (
    base,
    finished,
    in_lane,
    new_match,
    on_track,
    place_tokens,
    set_turn,
)

BOARD = DEFAULT_BOARD
EXTRA_1 = LANE_PROGRESS_OFFSET + 5  # progress 80
EXTRA_2 = LANE_PROGRESS_OFFSET + 6  # progress 81
FINISH = BOARD.finish_progress      # progress 82


def _token(state, team_id: str, index: int = 0):
    return state.team(team_id).tokens[index]


def _movement_event(moved):
    return next(
        event
        for event in moved.events
        if event.type
        in (
            EventType.TOKEN_MOVED,
            EventType.TOKEN_ENTERED_HOME_LANE,
            EventType.TOKEN_EXITED_BASE,
        )
    )


def _roll_and_move(engine, state, actor, token_index, route):
    rolled = engine.roll_dice(state, actor)
    moved = engine.move_token(rolled.state, actor, token_index, route)
    return rolled, moved


# ---------------------------------------------------------------------------
# A. Path completeness and ordering (all six houses)
# ---------------------------------------------------------------------------
def test_a_path_model_completeness_and_stable_ids_for_all_six_houses():
    assert BOARD.track_length == 78
    assert HOME_ENTRY_PROGRESS == 74
    assert LANE_PROGRESS_OFFSET == 75
    assert HOME_LANE_CORRIDOR_CELLS == 5
    assert HOME_EXTRA_CELL_COUNT == 2
    assert HOME_EXTRA_LANE_INDICES == (5, 6)
    assert HOME_LANE_LENGTH == 8
    assert TOTAL_ROUTE_POSITIONS == 83
    assert BOARD.finish_progress == FINISH == 82
    assert LAST_LANE_PROGRESS == 81
    assert STEPS_START_TO_FINISH == BOARD.steps_start_to_finish == 82
    assert BOARD.finish_lane_index == 7
    assert BOARD.lane_progress_offset == 75
    assert BOARD.home_entry_progress == 74
    assert BOARD.home_extra_cell_ids("VALKYRIE") == (
        "VALKYRIE_HOME_EXTRA_1",
        "VALKYRIE_HOME_EXTRA_2",
    )

    for h in range(6):
        house = BOARD.house(h)
        expected_ids = (
            f"{house.id}_HOME_LANE_0",
            f"{house.id}_HOME_LANE_1",
            f"{house.id}_HOME_LANE_2",
            f"{house.id}_HOME_LANE_3",
            f"{house.id}_HOME_LANE_4",
            f"{house.id}_HOME_EXTRA_1",
            f"{house.id}_HOME_EXTRA_2",
            f"{house.id}_HOME_FINISH",
        )
        assert BOARD.home_lane_cell_ids(h) == expected_ids
        assert BOARD.home_lane_cell_ids(house.id) == expected_ids
        assert BOARD.home_lane_cell_ids(house.name) == expected_ids
        assert BOARD.home_extra_cell_ids(h) == expected_ids[5:7]

        path = BOARD.home_path_cells(h)
        assert len(path) == 8
        assert [row["cell_id"] for row in path] == list(expected_ids)
        assert [row["lane_index"] for row in path] == list(range(8))
        assert [row["progress"] for row in path] == list(range(75, 83))
        assert [row["is_extra"] for row in path] == [
            False, False, False, False, False, True, True, False,
        ]
        assert [row["extra_index"] for row in path] == [
            None, None, None, None, None, 1, 2, None,
        ]
        assert [row["is_finish"] for row in path] == [
            False, False, False, False, False, False, False, True,
        ]

        for lane_index in range(8):
            progress = BOARD.lane_progress(lane_index)
            assert progress == 75 + lane_index
            assert BOARD.home_lane_cell_id(h, lane_index) == expected_ids[lane_index]
            assert BOARD.home_path_cell_id_for_progress(h, progress) == expected_ids[lane_index]
        with pytest.raises(ValueError):
            BOARD.home_lane_cell_id(h, 8)
        with pytest.raises(ValueError):
            BOARD.lane_progress(8)

        # Complete ordered route from start to finish has no gaps/duplicates.
        main_cells = [BOARD.main_cell(h, q) for q in range(75)]
        assert len(set(main_cells)) == 75
        assert BOARD.main_cell(h, 74) == BOARD.house(h).home_entry_cell
        assert BOARD.home_path_cell_id_for_progress(h, FINISH) == f"{house.id}_HOME_FINISH"

    data = BOARD.to_dict()
    assert data["home_lane_length"] == 8
    assert data["home_lane_corridor_cells"] == 5
    assert data["home_extra_cell_count"] == 2
    assert data["home_extra_lane_indices"] == [5, 6]
    assert data["total_route_positions"] == 83
    assert data["finish_progress"] == 82
    assert data["steps_start_to_finish"] == 82
    for house in BOARD.houses:
        assert data["home_lane_cell_ids"][house.id] == list(
            BOARD.home_lane_cell_ids(house.id)
        )
        assert data["home_extra_cell_ids"][house.id] == list(
            BOARD.home_extra_cell_ids(house.id)
        )
        assert len(data["home_path_cells"][house.id]) == 8


def test_a_move_steps_include_both_extras_and_finish_in_order():
    engine, state, _ = new_match((1, 1), dice=[3])
    state = place_tokens(state, "t1", [in_lane(4), base(), base(), base()])
    state = set_turn(state, "t1")
    _, moved = _roll_and_move(engine, state, "p1", 0, MoveRoute.HOME_LANE)
    event = _movement_event(moved)
    steps = event.payload["steps"]
    assert [(s["progress"], s["lane_index"], s["state"]) for s in steps] == [
        (80, 5, "HOME_LANE"),
        (81, 6, "HOME_LANE"),
        (82, 7, "FINISHED"),
    ]
    assert [s["cell_id"] for s in steps] == [
        "VALKYRIE_HOME_EXTRA_1",
        "VALKYRIE_HOME_EXTRA_2",
        "VALKYRIE_HOME_FINISH",
    ]
    token = _token(moved.state, "t1", 0)
    assert (token.state, token.progress) == (TokenState.FINISHED, FINISH)
    validate_state(moved.state)


# ---------------------------------------------------------------------------
# B. Sequential movement, one cell at a time
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("house_index", range(6))
def test_b_tokens_move_sequentially_through_extra_1_extra_2_then_finish(house_index):
    house_id = BOARD.house(house_index).id
    engine, state, _ = new_match(
        (1, 1),
        houses=[house_index, (house_index + 1) % 6],
        dice=[1, 1, 1],
    )
    state = place_tokens(state, "t1", [in_lane(4), base(), base(), base()])
    state = set_turn(state, "t1")

    expected = [
        (EXTRA_1, 5, f"{house_id}_HOME_EXTRA_1", TokenState.HOME_LANE),
        (EXTRA_2, 6, f"{house_id}_HOME_EXTRA_2", TokenState.HOME_LANE),
        (FINISH, 7, f"{house_id}_HOME_FINISH", TokenState.FINISHED),
    ]
    for progress, lane_index, cell_id, token_state in expected:
        state = set_turn(state, "t1")
        _, moved = _roll_and_move(engine, state, "p1", 0, MoveRoute.HOME_LANE)
        event = _movement_event(moved)
        assert len(event.payload["steps"]) == 1
        step = event.payload["steps"][0]
        assert step["progress"] == progress
        assert step["lane_index"] == lane_index
        assert step["state"] == token_state.value
        assert step["cell_id"] == cell_id
        token = _token(moved.state, "t1", 0)
        assert (token.state, token.progress) == (token_state, progress)
        assert moved.state.team("t1").finished_count == (
            1 if token_state == TokenState.FINISHED else 0
        )
        assert moved.state.team("t1").is_completed is False
        validate_state(moved.state)
        state = moved.state


# ---------------------------------------------------------------------------
# C. Roll of 6 enters lane and includes extras as real steps
# ---------------------------------------------------------------------------
def test_c_roll_six_from_gateway_lands_on_extra_1_not_finish():
    engine, state, _ = new_match((1, 1), dice=[6])
    state = place_tokens(state, "t1", [on_track(HOME_ENTRY_PROGRESS), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    options = [m for m in rolled.legal_moves if m.token_index == 0]
    assert [m.route for m in options] == [MoveRoute.ENTER_LANE]
    option = options[0]
    assert option.to_progress == EXTRA_1 == 80
    assert option.to_lane_index == 5
    assert option.to_state == TokenState.HOME_LANE
    assert option.finishes is False
    assert option.enters_lane is True

    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.ENTER_LANE)
    event = _movement_event(moved)
    steps = event.payload["steps"]
    assert len(steps) == 6
    assert [s["progress"] for s in steps] == [75, 76, 77, 78, 79, 80]
    assert [s["lane_index"] for s in steps] == [0, 1, 2, 3, 4, 5]
    assert [s["state"] for s in steps] == ["HOME_LANE"] * 6
    assert [s["cell_id"] for s in steps] == [
        "VALKYRIE_HOME_LANE_0",
        "VALKYRIE_HOME_LANE_1",
        "VALKYRIE_HOME_LANE_2",
        "VALKYRIE_HOME_LANE_3",
        "VALKYRIE_HOME_LANE_4",
        "VALKYRIE_HOME_EXTRA_1",
    ]
    token = _token(moved.state, "t1", 0)
    assert (token.state, token.progress) == (TokenState.HOME_LANE, EXTRA_1)
    assert moved.state.team("t1").finished_count == 0
    assert moved.bonus.sources == (BonusSource.SIX,)
    assert moved.bonus.primary == BonusPrimary.SIX
    assert moved.bonus.granted is True
    assert moved.state.bonus_pending is True
    validate_state(moved.state)


def test_c_roll_six_from_first_lane_cell_lands_on_extra_2_not_finish_or_overshoot():
    engine, state, _ = new_match((1, 1), dice=[6])
    state = place_tokens(state, "t1", [in_lane(0), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    option = next(m for m in rolled.legal_moves if m.token_index == 0)
    assert option.route == MoveRoute.HOME_LANE
    assert option.to_progress == EXTRA_2 == 81
    assert option.to_lane_index == 6
    assert option.to_state == TokenState.HOME_LANE
    assert option.finishes is False

    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.HOME_LANE)
    steps = _movement_event(moved).payload["steps"]
    assert [s["progress"] for s in steps] == [76, 77, 78, 79, 80, 81]
    assert [s["lane_index"] for s in steps] == [1, 2, 3, 4, 5, 6]
    assert steps[-1]["cell_id"] == "VALKYRIE_HOME_EXTRA_2"
    token = _token(moved.state, "t1", 0)
    assert (token.state, token.progress) == (TokenState.HOME_LANE, EXTRA_2)
    validate_state(moved.state)


def test_c_roll_six_from_lane_1_can_finish_exactly_through_both_extras():
    engine, state, _ = new_match((1, 1), dice=[6])
    state = place_tokens(state, "t1", [in_lane(1), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    option = next(m for m in rolled.legal_moves if m.token_index == 0)
    assert option.to_progress == FINISH
    assert option.to_lane_index == 7
    assert option.finishes is True
    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.HOME_LANE)
    steps = _movement_event(moved).payload["steps"]
    assert [s["cell_id"] for s in steps] == [
        "VALKYRIE_HOME_LANE_2",
        "VALKYRIE_HOME_LANE_3",
        "VALKYRIE_HOME_LANE_4",
        "VALKYRIE_HOME_EXTRA_1",
        "VALKYRIE_HOME_EXTRA_2",
        "VALKYRIE_HOME_FINISH",
    ]
    assert _token(moved.state, "t1", 0).state == TokenState.FINISHED
    validate_state(moved.state)


# ---------------------------------------------------------------------------
# D. Exact home entry/finish (all houses, all reachable exact rolls)
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    "lane_index,die",
    [(1, 6), (2, 5), (3, 4), (4, 3), (5, 2), (6, 1)],
)
@pytest.mark.parametrize("house_index", range(6))
def test_d_exact_finish_requires_exact_die_from_every_home_path_position(
    house_index, lane_index, die
):
    house_id = BOARD.house(house_index).id
    engine, state, _ = new_match(
        (1, 1),
        houses=[house_index, (house_index + 1) % 6],
        dice=[die],
    )
    state = place_tokens(
        state, "t1", [in_lane(lane_index), finished(), finished(), finished()]
    )
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    option = next(m for m in rolled.legal_moves if m.token_index == 0)
    assert option.route == MoveRoute.HOME_LANE
    assert option.to_progress == FINISH
    assert option.to_lane_index == 7
    assert option.finishes is True
    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.HOME_LANE)
    token = _token(moved.state, "t1", 0)
    assert (token.state, token.progress) == (TokenState.FINISHED, FINISH)
    finished_event = next(
        event for event in moved.events if event.type == EventType.TOKEN_FINISHED
    )
    assert finished_event.payload["progress"] == FINISH
    assert finished_event.payload["lane_index"] == 7
    last_step = _movement_event(moved).payload["steps"][-1]
    assert last_step["cell_id"] == f"{house_id}_HOME_FINISH"
    # Four tokens finished by this move -> team completes and is placed.
    assert moved.state.team("t1").is_completed is True
    assert moved.state.placement_for("t1").finished_tokens == 4
    validate_state(moved.state)


def test_d_gateway_cannot_skip_extras_to_finish_on_any_single_roll():
    for die in range(1, 7):
        engine, state, _ = new_match((1, 1), dice=[die])
        state = place_tokens(
            state, "t1", [on_track(HOME_ENTRY_PROGRESS), base(), base(), base()]
        )
        state = set_turn(state, "t1")
        rolled = engine.roll_dice(state, "p1")
        option = next(m for m in rolled.legal_moves if m.token_index == 0)
        assert option.enters_lane is True
        assert option.to_progress == HOME_ENTRY_PROGRESS + die <= EXTRA_1
        assert option.finishes is False
        assert option.to_state == TokenState.HOME_LANE


# ---------------------------------------------------------------------------
# E. Overshoot past the finish is rejected (no arbitrary +2 offsets)
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    "lane_index,die",
    [(2, 6), (3, 5), (4, 4), (5, 3), (6, 2)],
)
def test_e_overshoot_after_extra_cells_is_rejected(lane_index, die):
    engine, state, _ = new_match((1, 1), dice=[die])
    state = place_tokens(state, "t1", [in_lane(lane_index), base(), base(), base()])
    state = set_turn(state, "t1")
    # Direct authoritative predicate rejects the overshoot.
    evaluation = evaluate_move(
        BOARD,
        state,
        state.team("t1"),
        _token(state, "t1", 0),
        die,
        MoveRoute.HOME_LANE,
    )
    assert evaluation.legal is False
    assert "overshoot" in evaluation.reason.lower()

    # No legal HOME_LANE option is generated for the token.
    rolled = engine.roll_dice(state, "p1")
    token0_moves = [
        m
        for m in rolled.legal_moves
        if m.token_index == 0 and m.route == MoveRoute.HOME_LANE
    ]
    assert token0_moves == []
    if rolled.state.phase == TurnPhase.AWAITING_MOVE:
        with pytest.raises(InvalidActionError):
            engine.move_token(rolled.state, "p1", 0, MoveRoute.HOME_LANE)
    else:
        # No token could move at all, so the turn ended cleanly.
        assert rolled.state.current_team_id == "t2"
        validate_state(rolled.state)


def test_e_extra_1_with_die_2_finishes_but_die_3_overshoots_and_extra_2_with_die_1_finishes():
    for lane_index, good_die, bad_die in [(5, 2, 3), (6, 1, 2)]:
        engine, state, _ = new_match((1, 1), dice=[good_die])
        state = place_tokens(state, "t1", [in_lane(lane_index), base(), base(), base()])
        team = state.team("t1")
        good = evaluate_move(
            BOARD, state, team, _token(state, "t1", 0), good_die, MoveRoute.HOME_LANE
        )
        assert good.legal is True and good.option is not None
        assert good.option.finishes is True and good.option.to_progress == FINISH
        bad = evaluate_move(
            BOARD, state, team, _token(state, "t1", 0), bad_die, MoveRoute.HOME_LANE
        )
        assert bad.legal is False
        assert "overshoot" in bad.reason.lower()


# ---------------------------------------------------------------------------
# F. Six-house symmetry and uniqueness
# ---------------------------------------------------------------------------
def test_f_home_extra_cells_are_symmetric_and_unique_for_all_six_houses():
    all_ids: list[str] = []
    all_extra_ids: list[str] = []
    all_steps: list[list[str]] = []
    for h in range(6):
        house = BOARD.house(h)
        ids = BOARD.home_lane_cell_ids(h)
        all_ids.extend(ids)
        extras = BOARD.home_extra_cell_ids(h)
        assert len(extras) == 2
        assert extras == (f"{house.id}_HOME_EXTRA_1", f"{house.id}_HOME_EXTRA_2")
        all_extra_ids.extend(extras)
        assert BOARD.lane_progress(5) == EXTRA_1
        assert BOARD.lane_progress(6) == EXTRA_2
        assert BOARD.home_path_cells(h)[5]["extra_index"] == 1
        assert BOARD.home_path_cells(h)[6]["extra_index"] == 2

        engine, state, _ = new_match(
            (1, 1), houses=[h, (h + 1) % 6], dice=[2]
        )
        state = place_tokens(state, "t1", [in_lane(5), base(), base(), base()])
        state = set_turn(state, "t1")
        _, moved = _roll_and_move(engine, state, "p1", 0, MoveRoute.HOME_LANE)
        steps = _movement_event(moved).payload["steps"]
        step_ids = [s["cell_id"] for s in steps]
        assert step_ids == [
            f"{house.id}_HOME_EXTRA_2",
            f"{house.id}_HOME_FINISH",
        ]
        all_steps.append(step_ids)

    assert len(all_ids) == 48
    assert len(set(all_ids)) == 48
    assert len(all_extra_ids) == 12
    assert len(set(all_extra_ids)) == 12
    assert len({tuple(step) for step in all_steps}) == 6


# ---------------------------------------------------------------------------
# G. Regressions
# ---------------------------------------------------------------------------
def test_g_outer_track_geometry_and_safe_cells_are_unchanged():
    assert [h.start_cell for h in BOARD.houses] == [0, 13, 26, 39, 52, 65]
    assert [h.home_entry_cell for h in BOARD.houses] == [74, 9, 22, 35, 48, 61]
    expected_safe = sorted(
        {start for start in (0, 13, 26, 39, 52, 65)}
        | {(start + 8) % 78 for start in (0, 13, 26, 39, 52, 65)}
    )
    assert expected_safe == [0, 8, 13, 21, 26, 34, 39, 47, 52, 60, 65, 73]
    assert BOARD.safe_cell_list == tuple(expected_safe)
    assert len(BOARD.all_sector_cells()) == 78
    for h in range(6):
        assert [BOARD.main_cell(h, q) for q in range(75)] == [
            (BOARD.start_cell(h) + q) % 78 for q in range(75)
        ]
        assert BOARD.main_progress(h, BOARD.home_entry_cell(h)) == 74


def test_g_capture_on_normal_cell_and_no_capture_on_shared_safe_cell():
    engine, state, _ = new_match((1, 1), houses=[0, 1], dice=[2])
    state = place_tokens(state, "t1", [on_track(3), base(), base(), base()])
    state = place_tokens(
        state, "t2", [on_track((5 - 13) % 78), base(), base(), base()]
    )
    state = set_turn(state, "t1")
    moved = engine.move_token(
        engine.roll_dice(state, "p1").state, "p1", 0, MoveRoute.MAIN_TRACK
    )
    assert [(c.cell, c.team_id, c.token_index) for c in moved.captures] == [
        (5, "t2", 0)
    ]
    assert _token(moved.state, "t2", 0).state == TokenState.BASE
    assert moved.bonus.sources == (BonusSource.OPPONENT_CAPTURE,)
    assert moved.bonus.granted is True
    validate_state(moved.state)

    # Landing on star safe cell 8 shares it without capture.
    engine, state, _ = new_match((1, 1), houses=[0, 1], dice=[2])
    state = place_tokens(state, "t1", [on_track(6), base(), base(), base()])
    state = place_tokens(
        state, "t2", [on_track((8 - 13) % 78), base(), base(), base()]
    )
    state = set_turn(state, "t1")
    moved = engine.move_token(
        engine.roll_dice(state, "p1").state, "p1", 0, MoveRoute.MAIN_TRACK
    )
    assert moved.captures == ()
    assert _token(moved.state, "t1", 0).progress == 8
    assert _token(moved.state, "t2", 0).state == TokenState.MAIN_TRACK
    validate_state(moved.state)


def test_g_home_safe_opponent_blocks_landing_at_home_entry():
    engine, state, _ = new_match((1, 1), houses=[0, 1], dice=[1])
    state = place_tokens(state, "t1", [on_track(73), base(), base(), base()])
    state = place_tokens(
        state, "t2", [on_track((74 - 13) % 78), base(), base(), base()]
    )
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    token0 = [m for m in rolled.legal_moves if m.token_index == 0]
    assert token0 == []
    # Base tokens can still exit on a 1; the blocked token 0 cannot move.
    assert any(m.token_index > 0 for m in rolled.legal_moves)
    with pytest.raises(InvalidActionError):
        engine.move_token(rolled.state, "p1", 0, MoveRoute.MAIN_TRACK)


def test_g_stacking_on_track_and_on_extra_cells_with_friendly_fire_exempt():
    engine, state, _ = new_match((1, 1), dice=[2])
    state = place_tokens(state, "t1", [on_track(3), on_track(5), base(), base()])
    state = set_turn(state, "t1")
    moved = engine.move_token(
        engine.roll_dice(state, "p1").state, "p1", 0, MoveRoute.MAIN_TRACK
    )
    assert moved.captures == ()
    assert _token(moved.state, "t1", 0).progress == 5
    assert _token(moved.state, "t1", 1).progress == 5
    validate_state(moved.state)

    # Friendly fire is disabled by rule in private home lanes, including extras.
    engine, state, _ = new_match((1, 1), friendly_fire=True, dice=[1])
    state = place_tokens(
        state,
        "t1",
        [
            (TokenState.HOME_LANE, EXTRA_1),
            (TokenState.HOME_LANE, EXTRA_1),
            base(),
            base(),
        ],
    )
    state = set_turn(state, "t1")
    moved = engine.move_token(
        engine.roll_dice(state, "p1").state, "p1", 0, MoveRoute.HOME_LANE
    )
    assert moved.captures == ()
    assert _token(moved.state, "t1", 0).progress == EXTRA_2
    assert _token(moved.state, "t1", 1).progress == EXTRA_1
    validate_state(moved.state)


def test_g_extra_roll_after_roll_six_entering_extra_cell_and_turn_handover():
    engine, state, _ = new_match((1, 1), dice=[6, 1])
    state = place_tokens(state, "t1", [on_track(HOME_ENTRY_PROGRESS), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.ENTER_LANE)
    assert _token(moved.state, "t1", 0).progress == EXTRA_1
    assert moved.bonus.granted is True
    assert moved.state.bonus_pending is True
    assert moved.state.current_player_id == "p1"
    assert moved.state.phase == TurnPhase.AWAITING_ROLL
    validate_state(moved.state)

    bonus_roll = engine.roll_dice(moved.state, "p1")
    assert bonus_roll.events[0].payload["is_bonus_roll"] is True
    moved2 = engine.move_token(bonus_roll.state, "p1", 0, MoveRoute.HOME_LANE)
    assert _token(moved2.state, "t1", 0).progress == EXTRA_2
    assert moved2.state.bonus_pending is False
    assert moved2.state.current_team_id == "t2"
    assert moved2.state.current_player_id == "p2"
    assert moved2.state.phase == TurnPhase.AWAITING_ROLL
    validate_state(moved2.state)


def test_g_non_six_step_onto_extra_and_overshoot_no_move_end_turn():
    engine, state, _ = new_match((1, 1), dice=[1])
    state = place_tokens(state, "t1", [in_lane(4), base(), base(), base()])
    state = set_turn(state, "t1")
    moved = engine.move_token(
        engine.roll_dice(state, "p1").state, "p1", 0, MoveRoute.HOME_LANE
    )
    assert _token(moved.state, "t1", 0).progress == EXTRA_1
    assert moved.bonus.sources == ()
    assert moved.bonus.granted is False
    assert moved.state.current_team_id == "t2"
    assert moved.state.phase == TurnPhase.AWAITING_ROLL

    # Overshoot from extra 1 with die 3 leaves no legal move -> turn ends.
    engine, state, _ = new_match((1, 1), dice=[3])
    state = place_tokens(state, "t1", [(TokenState.HOME_LANE, EXTRA_1), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    assert rolled.legal_moves == ()
    assert rolled.state.current_team_id == "t2"
    assert _token(rolled.state, "t1", 0).progress == EXTRA_1
    validate_state(rolled.state)


def test_g_serialization_round_trip_preserves_extra_cell_progress():
    engine, state, _ = new_match((1, 1))
    state = place_tokens(
        state,
        "t1",
        [
            (TokenState.HOME_LANE, EXTRA_1),
            (TokenState.HOME_LANE, EXTRA_2),
            in_lane(4),
            base(),
        ],
    )
    validate_state(state)
    restored = state_from_dict(state_to_dict(state))
    validate_state(restored)
    tokens = restored.team("t1").tokens
    assert [(t.state, t.progress) for t in tokens[:3]] == [
        (TokenState.HOME_LANE, EXTRA_1),
        (TokenState.HOME_LANE, EXTRA_2),
        (TokenState.HOME_LANE, LANE_PROGRESS_OFFSET + 4),
    ]
