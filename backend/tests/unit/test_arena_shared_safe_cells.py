"""Shared start/star occupancy rules, capture exclusions and private safe blocks.

These tests use the authoritative 78-cell board geometry and derive positions
through ``at_cell``/``on_track`` so they stay valid for the configured board.
"""

from __future__ import annotations

from app.game_engine.six_house import (
    CaptureKind,
    DEFAULT_BOARD,
    EventType,
    MoveRoute,
    TokenState,
)
from app.game_engine.six_house.scenarios import (
    at_cell,
    base,
    new_match,
    on_track,
    place_tokens,
    set_turn,
)

BOARD = DEFAULT_BOARD


def _tok(state, team_id, index):
    return state.team(team_id).tokens[index]


def _events(result, event_type):
    return [event for event in result.events if event.type == event_type]


def _star_cell() -> int:
    return next(cell for cell in BOARD.safe_cell_list if not BOARD.is_start_cell(cell))


def test_shared_safe_predicates_cover_starts_and_stars_but_not_home_entries():
    start = BOARD.start_cell(0)
    star = _star_cell()
    gateway = BOARD.home_entry_cell(0)
    assert BOARD.is_start_cell(start)
    assert BOARD.is_shared_safe_cell(start)
    assert not BOARD.is_star_cell(start)
    assert BOARD.is_star_cell(star)
    assert BOARD.is_shared_safe_cell(star)
    assert BOARD.is_safe_position(gateway)
    assert not BOARD.is_shared_safe_cell(gateway)


def test_base_exit_is_allowed_and_capture_free_when_an_opponent_is_on_start():
    engine, state, _ = new_match((1, 1), houses=[0, 1], dice=[1])
    start = BOARD.start_cell(0)
    opponent_progress = at_cell(1, start)[1]
    state = place_tokens(
        state,
        "t2",
        [on_track(opponent_progress), base(), base(), base()],
    )
    state = set_turn(state, "t1")

    rolled = engine.roll_dice(state, "p1")
    exits = [m for m in rolled.legal_moves if m.route == MoveRoute.BASE_EXIT]
    assert [m.token_index for m in exits] == [0, 1, 2, 3]
    option = exits[0]
    assert option.to_cell == start
    assert option.captures == ()

    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.BASE_EXIT)
    mover = _tok(moved.state, "t1", 0)
    opponent = _tok(moved.state, "t2", 0)
    assert mover.state == TokenState.MAIN_TRACK and mover.progress == 0
    assert opponent.state == TokenState.MAIN_TRACK
    assert opponent.progress == opponent_progress
    assert BOARD.main_cell(0, mover.progress) == start
    assert BOARD.main_cell(1, opponent.progress) == start
    assert moved.captures == ()
    assert _events(moved, EventType.TOKEN_CAPTURED) == []


def test_landing_on_shared_star_shares_cell_and_never_captures_even_with_friendly_fire():
    engine, state, _ = new_match(
        (1, 1), houses=[0, 1], friendly_fire=True, dice=[1]
    )
    star = _star_cell()
    state = place_tokens(state, "t1", [on_track(at_cell(0, star - 1)[1]), on_track(at_cell(0, star)[1]), base(), base()])
    state = place_tokens(
        state,
        "t2",
        [on_track(at_cell(1, star)[1]), base(), base(), base()],
    )
    state = set_turn(state, "t1")

    rolled = engine.roll_dice(state, "p1")
    option = next(
        m
        for m in rolled.legal_moves
        if m.token_index == 0 and m.route == MoveRoute.MAIN_TRACK
    )
    assert option.to_cell == star
    assert option.captures == ()

    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.MAIN_TRACK)
    assert moved.captures == ()
    assert _events(moved, EventType.TOKEN_CAPTURED) == []
    assert _events(moved, EventType.FRIENDLY_FIRE_CAPTURE) == []
    for team_id, house_index, index in (("t1", 0, 0), ("t1", 0, 1), ("t2", 1, 0)):
        token = _tok(moved.state, team_id, index)
        assert token.state == TokenState.MAIN_TRACK
        assert BOARD.main_cell(house_index, token.progress) == star


def test_normal_cell_keeps_same_team_stacking_and_captures_only_opponents_without_ff():
    engine, state, _ = new_match((1, 1), houses=[0, 1], friendly_fire=False, dice=[1])
    destination = BOARD.start_cell(0) + 4
    state = place_tokens(
        state,
        "t1",
        [on_track(at_cell(0, destination - 1)[1]), on_track(at_cell(0, destination)[1]), base(), base()],
    )
    state = place_tokens(
        state,
        "t2",
        [on_track(at_cell(1, destination)[1]), base(), base(), base()],
    )
    state = set_turn(state, "t1")

    rolled = engine.roll_dice(state, "p1")
    option = next(
        m
        for m in rolled.legal_moves
        if m.token_index == 0 and m.route == MoveRoute.MAIN_TRACK
    )
    assert option.to_cell == destination
    assert [(c.kind, c.team_id, c.token_index) for c in option.captures] == [
        (CaptureKind.OPPONENT, "t2", 0)
    ]

    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.MAIN_TRACK)
    assert moved.captures and moved.captures[0].token_id == "t2:token:0"
    assert _tok(moved.state, "t1", 0).state == TokenState.MAIN_TRACK
    assert _tok(moved.state, "t1", 0).progress == at_cell(0, destination)[1]
    assert _tok(moved.state, "t1", 1).state == TokenState.MAIN_TRACK
    assert _tok(moved.state, "t1", 1).progress == at_cell(0, destination)[1]
    assert _tok(moved.state, "t2", 0).state == TokenState.BASE
    assert len(_events(moved, EventType.TOKEN_CAPTURED)) == 1


def test_normal_cell_with_friendly_fire_captures_other_teammates_but_never_the_mover():
    engine, state, _ = new_match((1, 1), houses=[0, 1], friendly_fire=True, dice=[1])
    destination = BOARD.start_cell(0) + 4
    state = place_tokens(
        state,
        "t1",
        [on_track(at_cell(0, destination - 1)[1]), on_track(at_cell(0, destination)[1]), base(), base()],
    )
    state = place_tokens(
        state,
        "t2",
        [on_track(at_cell(1, destination)[1]), base(), base(), base()],
    )
    state = set_turn(state, "t1")

    rolled = engine.roll_dice(state, "p1")
    option = next(
        m
        for m in rolled.legal_moves
        if m.token_index == 0 and m.route == MoveRoute.MAIN_TRACK
    )
    captured = {(c.kind, c.team_id, c.token_index) for c in option.captures}
    assert captured == {
        (CaptureKind.FRIENDLY_FIRE, "t1", 1),
        (CaptureKind.OPPONENT, "t2", 0),
    }
    assert all(c.token_index != 0 or c.team_id != "t1" for c in option.captures)

    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.MAIN_TRACK)
    mover = _tok(moved.state, "t1", 0)
    assert mover.state == TokenState.MAIN_TRACK
    assert mover.progress == at_cell(0, destination)[1]
    assert _tok(moved.state, "t1", 1).state == TokenState.BASE
    assert _tok(moved.state, "t2", 0).state == TokenState.BASE
    assert len(moved.captures) == 2
    assert len(_events(moved, EventType.FRIENDLY_FIRE_CAPTURE)) == 1
    assert len(_events(moved, EventType.TOKEN_CAPTURED)) == 1


def test_home_safe_gateway_still_blocks_opponents_but_allows_own_stacking():
    gateway = BOARD.home_entry_cell(0)
    engine, state, _ = new_match((1, 1), houses=[0, 1], dice=[1])
    state = place_tokens(
        state,
        "t1",
        [on_track(at_cell(0, gateway - 1)[1]), base(), base(), base()],
    )
    state = place_tokens(
        state,
        "t2",
        [on_track(at_cell(1, gateway)[1]), base(), base(), base()],
    )
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    assert not any(
        m.token_index == 0 and m.route == MoveRoute.MAIN_TRACK
        for m in rolled.legal_moves
    )

    engine, state, _ = new_match((1, 1), houses=[0, 1], dice=[1])
    state = place_tokens(
        state,
        "t1",
        [
            on_track(at_cell(0, gateway - 1)[1]),
            on_track(at_cell(0, gateway)[1]),
            base(),
            base(),
        ],
    )
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    option = next(
        m
        for m in rolled.legal_moves
        if m.token_index == 0 and m.route == MoveRoute.MAIN_TRACK
    )
    assert option.to_cell == gateway
    assert option.captures == ()
    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.MAIN_TRACK)
    assert _tok(moved.state, "t1", 0).progress == at_cell(0, gateway)[1]
    assert _tok(moved.state, "t1", 1).progress == at_cell(0, gateway)[1]
    assert moved.captures == ()
