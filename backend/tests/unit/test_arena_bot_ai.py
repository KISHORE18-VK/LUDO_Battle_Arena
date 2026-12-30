"""Deterministic heuristic AI: legality-first move selection and tactics."""

from __future__ import annotations

from app.game_engine.six_house import (
    DEFAULT_BOARD,
    TokenState,
    TurnPhase,
    choose_bot_action,
    choose_move,
    score_move,
)
from app.game_engine.six_house.scenarios import (
    at_cell,
    base,
    in_lane,
    new_match,
    on_track,
    place_tokens,
    set_turn,
)


def test_choose_move_prefers_finishing_a_token_over_normal_progress():
    engine, state, _ = new_match((1, 1), dice=[2])
    state = place_tokens(state, "t1", [in_lane(5), on_track(3), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")

    option = choose_move(rolled.state)

    assert option is not None
    assert option.token_index == 0
    assert option.finishes is True
    assert option.to_state == TokenState.FINISHED
    assert option.to_progress == DEFAULT_BOARD.finish_progress
    # The finishing move must outrank the plain progress option.
    other = next(m for m in rolled.legal_moves if m.token_index == 1)
    assert score_move(DEFAULT_BOARD, rolled.state, option) > score_move(
        DEFAULT_BOARD, rolled.state, other
    )


def test_choose_move_completing_the_team_is_weighted_higher():
    engine, state, _ = new_match((1, 1), dice=[1])
    # Three tokens finished: the last lane token can finish and complete the team.
    state = place_tokens(
        state,
        "t1",
        [
            in_lane(6),
            (TokenState.FINISHED, DEFAULT_BOARD.finish_progress),
            (TokenState.FINISHED, DEFAULT_BOARD.finish_progress),
            (TokenState.FINISHED, DEFAULT_BOARD.finish_progress),
        ],
    )
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    option = choose_move(rolled.state)
    assert option is not None
    assert option.finishes is True
    assert score_move(DEFAULT_BOARD, rolled.state, option) >= 1750


def test_choose_move_prefers_opponent_capture_and_captures_all_stacked_tokens():
    engine, state, _ = new_match((1, 1), dice=[2])
    t2_house = state.team("t2").house_index
    state = place_tokens(state, "t1", [on_track(2), on_track(3), base(), base()])
    state = place_tokens(
        state,
        "t2",
        [at_cell(t2_house, 4), at_cell(t2_house, 4), base(), base()],
    )
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")

    capturing = [m for m in rolled.legal_moves if m.captures]
    assert len(capturing) == 1
    assert len(capturing[0].captures) == 2
    option = choose_move(rolled.state)
    assert option is not None
    assert option.token_index == capturing[0].token_index
    assert option.to_cell == 4
    assert len(option.captures) == 2


def test_choose_move_avoids_friendly_fire_when_an_alternative_exists():
    engine, state, _ = new_match((1, 1), dice=[2], friendly_fire=True)
    state = place_tokens(state, "t1", [on_track(2), on_track(4), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")

    friendly = [
        m
        for m in rolled.legal_moves
        if m.captures and any(c.kind.value == "FRIENDLY_FIRE" for c in m.captures)
    ]
    assert len(friendly) == 1, [m.to_dict() for m in rolled.legal_moves]
    option = choose_move(rolled.state)
    assert option is not None
    assert option.token_index == 1
    assert not option.captures
    assert score_move(DEFAULT_BOARD, rolled.state, friendly[0]) < score_move(
        DEFAULT_BOARD, rolled.state, option
    )


def test_choose_move_avoids_landing_within_opponent_striking_range():
    engine, state, _ = new_match((1, 1), dice=[2])
    t2_house = state.team("t2").house_index
    # Token 0 lands on cell 12, four cells ahead of an opponent on cell 8
    # (within the opponent's 1..6 forward reach). Token 1 lands on cell 7,
    # which that opponent cannot reach in one roll.
    state = place_tokens(state, "t1", [on_track(10), on_track(5), base(), base()])
    state = place_tokens(
        state, "t2", [at_cell(t2_house, 8), base(), base(), base()]
    )
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")

    option = choose_move(rolled.state)
    assert option is not None
    assert option.token_index == 1
    assert option.to_cell == 7


def test_choose_move_activates_base_tokens_and_breaks_ties_deterministically():
    engine, state, _ = new_match((1, 1), dice=[6])
    state = place_tokens(state, "t1", [base(), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")

    option = choose_move(rolled.state)
    assert option is not None
    assert option.exits_base is True
    assert option.token_index == 0
    # Repeated evaluation is stable.
    assert choose_move(rolled.state).token_index == 0


def test_choose_bot_action_rolls_then_moves_using_only_legal_options():
    engine, state, _ = new_match((1, 1), dice=[6])
    state = set_turn(state, "t1")
    action = choose_bot_action(state)
    assert action == ("roll_dice", None)

    rolled = engine.roll_dice(state, "p1")
    assert rolled.state.phase == TurnPhase.AWAITING_MOVE
    kind, option = choose_bot_action(rolled.state)
    assert kind == "move_token"
    assert option is not None
    assert option in rolled.legal_moves
