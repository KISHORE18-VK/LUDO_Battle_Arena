"""Core engine tests: creation, dice/base exit, movement, home lanes, finish, bonus, sixes."""

from __future__ import annotations

from dataclasses import replace

import pytest

from app.game_engine.six_house import (
    ArenaEngine,
    ArenaEngineError,
    BoardConfiguration,
    BonusPrimary,
    BonusSource,
    CaptureKind,
    DEFAULT_BOARD,
    EventType,
    InvalidActionError,
    MatchCompleteError,
    MoveRoute,
    PlayerSpec,
    ScriptedDice,
    TeamSpec,
    TokenState,
    TurnPhase,
    UnauthorizedActionError,
    evaluate_bonus,
    evaluate_move,
    state_from_dict,
    state_to_dict,
    validate_state,
)
from app.game_engine.six_house.scenarios import (
    base,
    current_actor,
    finished,
    in_lane,
    new_match,
    on_track,
    place_tokens,
    roll_and_move,
    set_turn,
)

BOARD = DEFAULT_BOARD


def _event_types(events):
    return [e.type for e in events]


def _token(state, team_id, index):
    return state.team(team_id).tokens[index]


# ---------------------------------------------------------------------------
# creation / configuration
# ---------------------------------------------------------------------------
def test_create_two_solo_match_defaults():
    engine, state, _ = new_match((1, 1), seed=11)
    assert state.match_id == "test-match"
    assert state.config.friendly_fire is False  # FF disabled by default
    assert state.config.seed == 11
    assert state.config.board_version == BOARD.version
    assert state.status.value == "IN_PROGRESS"
    assert state.phase == TurnPhase.AWAITING_ROLL
    assert state.version == 1
    assert state.last_event_seq == 3
    assert state.current_team_id == "t1"
    assert state.current_player_id == "p1"
    assert state.round_number == 1
    assert state.opportunity_number == 1
    assert state.dice_value is None
    assert state.consecutive_sixes == 0
    assert state.bonus_pending is False
    assert state.placements == ()
    assert state.active_house_indices == (0, 3)
    assert len(state.teams) == 2
    for team in state.teams:
        assert len(team.tokens) == 4
        assert all(t.state == TokenState.BASE and t.progress is None for t in team.tokens)
        assert all(t.team_id == team.id for t in team.tokens)
        assert len(team.players) == 1
    validate_state(state)


def test_create_match_events_sequence():
    engine, state, _ = new_match((1, 1))
    created = engine.create_match(
        match_id="evt",
        seed=3,
        teams=[TeamSpec("a", "A", 0, (PlayerSpec("pa", "PA"),)), TeamSpec("b", "B", 3, (PlayerSpec("pb", "PB"),))],
    )
    assert _event_types(created.events) == [
        EventType.MATCH_STARTED,
        EventType.PLAYER_SCHEDULED,
        EventType.TURN_STARTED,
    ]
    assert [e.seq for e in created.events] == [1, 2, 3]
    assert created.events[0].payload["team_count"] == 2
    assert created.events[0].payload["friendly_fire"] is False
    assert created.events[0].payload["active_house_indices"] == [0, 3]
    assert created.events[1].payload["player_id"] == "pa"
    assert created.events[2].payload["phase"] == "AWAITING_ROLL"


def test_six_duo_teams_twelve_players_24_tokens():
    engine, state, _ = new_match((2, 2, 2, 2, 2, 2), seed=5)
    assert len(state.teams) == 6
    assert sum(len(t.players) for t in state.teams) == 12
    assert sum(len(t.tokens) for t in state.teams) == 24
    assert state.active_house_indices == (0, 1, 2, 3, 4, 5)
    for team in state.teams:
        assert len(team.players) == 2
        assert [p.seat for p in team.players] == [0, 1]
        assert all(p.team_id == team.id for p in team.players)
        assert len(team.tokens) == 4
    # Every player is in exactly one team; every token belongs to a team.
    seen_players = set()
    for team in state.teams:
        for p in team.players:
            assert p.id not in seen_players
            seen_players.add(p.id)
    assert len(seen_players) == 12
    validate_state(state)


def test_duo_teammate_order_is_seeded_and_persisted():
    orders = []
    for _ in range(2):
        _, state, _ = new_match((2, 2, 2, 2, 2, 2), seed=1234)
        orders.append(tuple(tuple(p.id for p in team.players) for team in state.teams))
    assert orders[0] == orders[1]  # deterministic for the same seed
    different = set()
    for seed in range(1, 20):
        _, state, _ = new_match((2, 2, 2, 2, 2, 2), seed=seed)
        different.add(tuple(tuple(p.id for p in team.players) for team in state.teams))
    assert len(different) > 1  # seed actually influences the draw
    # Persisted in serialization round-trip.
    _, state, _ = new_match((2, 2), seed=77)
    restored = state_from_dict(state_to_dict(state))
    assert [tuple(p.id for p in t.players) for t in restored.teams] == [
        tuple(p.id for p in t.players) for t in state.teams
    ]


def test_mixed_solo_and_duo_teams_accepted():
    engine, state, _ = new_match((1, 2, 1, 2), seed=9)
    assert [len(t.players) for t in state.teams] == [1, 2, 1, 2]
    assert len(state.teams) == 4
    assert validate_state(state) is None


@pytest.mark.parametrize(
    "composition",
    [(), (1,), (1, 1, 1, 1, 1, 1, 1)],
)
def test_invalid_team_counts_rejected(composition):
    engine = ArenaEngine()
    teams = [TeamSpec(f"t{i}", f"T{i}", i, (PlayerSpec(f"p{i}", f"P{i}"),)) for i in range(len(composition))]
    with pytest.raises(InvalidActionError):
        engine.create_match(match_id="x", seed=1, teams=teams)


def test_invalid_team_player_configuration_rejected():
    engine = ArenaEngine()
    base_team = lambda tid, house, players: TeamSpec(tid, tid, house, tuple(PlayerSpec(pid, pid) for pid in players))
    ok2 = [base_team("a", 0, ["p1"]), base_team("b", 1, ["p2"])]

    # 3 players in one team
    with pytest.raises(InvalidActionError):
        engine.create_match(match_id="x", seed=1, teams=[base_team("a", 0, ["p1", "p2", "p3"]), base_team("b", 1, ["p4"])])
    # Duplicate house
    with pytest.raises(InvalidActionError):
        engine.create_match(match_id="x", seed=1, teams=[base_team("a", 0, ["p1"]), base_team("b", 0, ["p2"])])
    # Duplicate player across teams
    with pytest.raises(InvalidActionError):
        engine.create_match(match_id="x", seed=1, teams=[base_team("a", 0, ["p1"]), base_team("b", 1, ["p1"])])
    # Duplicate team id
    with pytest.raises(InvalidActionError):
        engine.create_match(match_id="x", seed=1, teams=[base_team("a", 0, ["p1"]), base_team("a", 1, ["p2"])])
    # Empty player id / empty team id / unknown house
    with pytest.raises(InvalidActionError):
        engine.create_match(match_id="x", seed=1, teams=[base_team("a", 0, [""]), base_team("b", 1, ["p2"])])
    with pytest.raises(InvalidActionError):
        engine.create_match(match_id="x", seed=1, teams=[base_team("", 0, ["p1"]), base_team("b", 1, ["p2"])])
    with pytest.raises(InvalidActionError):
        engine.create_match(match_id="x", seed=1, teams=[base_team("a", 9, ["p1"]), base_team("b", 1, ["p2"])])
    # Duplicate player within a team
    with pytest.raises(InvalidActionError):
        engine.create_match(match_id="x", seed=1, teams=[base_team("a", 0, ["p1", "p1"]), base_team("b", 1, ["p2"])])
    # Invalid scalar configuration
    unlimited = engine.create_match(match_id="x", seed=1, teams=ok2)
    assert unlimited.state.config.time_limit_seconds == 0
    with pytest.raises(InvalidActionError):
        engine.create_match(match_id="x", seed=1, teams=ok2, time_limit_seconds=-1)
    with pytest.raises(InvalidActionError):
        engine.create_match(match_id="x", seed=1, teams=ok2, reconnect_window_seconds=0)
    with pytest.raises(InvalidActionError):
        engine.create_match(match_id="x", seed=1, teams=ok2, friendly_fire="yes")  # type: ignore[arg-type]
    with pytest.raises(InvalidActionError):
        engine.create_match(match_id="", seed=1, teams=ok2)
    # Explicitly enabling FF and a custom time limit is valid.
    valid = engine.create_match(match_id="x", seed=1, teams=ok2, friendly_fire=True, time_limit_seconds=1800)
    assert valid.state.config.friendly_fire is True
    assert valid.state.config.time_limit_seconds == 1800


def test_house_selection_by_id_and_explicit_order_preserved():
    engine = ArenaEngine()
    created = engine.create_match(
        match_id="explicit",
        seed=1,
        teams=[
            TeamSpec("a", "A", "IRONCLAD", (PlayerSpec("pa", "PA"),)),
            TeamSpec("b", "B", "VALKYRIE", (PlayerSpec("pb", "PB"),)),
            TeamSpec("c", "C", "Arcanum", (PlayerSpec("pc", "PC"),)),
        ],
    )
    assert created.state.active_house_indices == (5, 0, 4)
    assert [t.house_index for t in created.state.teams] == [5, 0, 4]
    assert created.state.team("a").house_id == "IRONCLAD"
    validate_state(created.state)


# ---------------------------------------------------------------------------
# base exit and dice
# ---------------------------------------------------------------------------
def test_roll_on_low_roll_with_all_tokens_in_base_auto_ends_opportunity():
    engine, state, _ = new_match((1, 1), dice=[2])
    result = engine.roll_dice(state, "p1")
    assert result.dice_value == 2
    assert result.legal_moves == ()
    assert result.state.phase == TurnPhase.AWAITING_ROLL
    assert result.state.current_player_id == "p2"
    assert result.state.current_team_id == "t2"
    assert result.state.dice_value is None
    assert result.state.opportunity_number == 2
    assert _event_types(result.events) == [
        EventType.DICE_ROLLED,
        EventType.OPPORTUNITY_ENDED,
        EventType.PLAYER_SCHEDULED,
        EventType.TURN_STARTED,
    ]
    assert result.events[1].payload["reason"] == "NO_LEGAL_MOVE"
    validate_state(result.state)


def test_roll_six_grants_bonus_roll_to_same_player():
    engine, state, _ = new_match((1, 1), dice=[6, 1])
    rolled = engine.roll_dice(state, "p1")
    assert rolled.dice_value == 6
    assert rolled.state.phase == TurnPhase.AWAITING_MOVE
    assert len(rolled.legal_moves) == 4
    assert all(m.route == MoveRoute.BASE_EXIT for m in rolled.legal_moves)
    assert rolled.state.consecutive_sixes == 1

    moved = engine.move_token(rolled.state, "p1", 0, "BASE_EXIT")
    assert moved.bonus is not None
    assert moved.bonus.sources == (BonusSource.SIX,)
    assert moved.bonus.primary == BonusPrimary.SIX
    assert moved.bonus.granted is True
    assert moved.state.bonus_pending is True
    assert moved.state.phase == TurnPhase.AWAITING_ROLL
    assert moved.state.current_player_id == "p1"  # same scheduled player
    assert moved.state.opportunity_number == 1  # bonus does not create an opportunity
    assert moved.state.dice_value is None
    assert moved.state.consecutive_sixes == 1
    assert _token(moved.state, "t1", 0) == replace(_token(moved.state, "t1", 0), state=TokenState.MAIN_TRACK, progress=0)
    assert EventType.BONUS_GRANTED in _event_types(moved.events)
    validate_state(moved.state)

    # Bonus roll is consumed by the next roll; then a new action resolves.
    bonus_rolled = engine.roll_dice(moved.state, "p1")
    assert bonus_rolled.dice_value == 1
    assert bonus_rolled.state.bonus_pending is False
    assert bonus_rolled.state.consecutive_sixes == 0  # non-six resets the streak
    rolled_event = bonus_rolled.events[0]
    assert rolled_event.type == EventType.DICE_ROLLED
    assert rolled_event.payload["is_bonus_roll"] is True
    # Roll 1: move on-track token or release a base token - both are legal.
    routes = {(m.token_index, m.route) for m in bonus_rolled.legal_moves}
    assert (0, MoveRoute.MAIN_TRACK) in routes
    assert (1, MoveRoute.BASE_EXIT) in routes

    moved2 = engine.move_token(bonus_rolled.state, "p1", 1, "BASE_EXIT")
    assert moved2.bonus.granted is False
    assert moved2.state.bonus_pending is False
    assert moved2.state.current_player_id == "p2"
    assert moved2.state.phase == TurnPhase.AWAITING_ROLL
    assert _token(moved2.state, "t1", 0).progress == 0
    assert _token(moved2.state, "t1", 1).progress == 0  # same-team stack on start
    validate_state(moved2.state)


def test_roll_one_allows_base_exit_or_board_move_choice():
    engine, state, _ = new_match((1, 1), dice=[1, 1, 3])
    state = place_tokens(state, "t1", [on_track(10), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    assert rolled.dice_value == 1
    options = {(m.token_index, m.route) for m in rolled.legal_moves}
    assert (0, MoveRoute.MAIN_TRACK) in options
    assert (1, MoveRoute.BASE_EXIT) in options
    assert (2, MoveRoute.BASE_EXIT) in options
    assert (3, MoveRoute.BASE_EXIT) in options
    # Choose to move the board token instead of releasing a base token.
    moved = engine.move_token(rolled.state, "p1", 0, "MAIN_TRACK")
    assert _token(moved.state, "t1", 0).progress == 11
    assert _token(moved.state, "t1", 1).state == TokenState.BASE
    assert moved.bonus.granted is False
    assert moved.state.current_player_id == "p2"
    validate_state(moved.state)


def test_roll_six_allows_release_or_existing_token_move():
    engine, state, _ = new_match((1, 1), dice=[6])
    state = place_tokens(state, "t1", [on_track(10), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    options = {(m.token_index, m.route) for m in rolled.legal_moves}
    assert (0, MoveRoute.MAIN_TRACK) in options
    assert (1, MoveRoute.BASE_EXIT) in options
    # Choose existing token move.
    moved = engine.move_token(rolled.state, "p1", 0, "MAIN_TRACK")
    assert _token(moved.state, "t1", 0).progress == 16
    assert _token(moved.state, "t1", 1).state == TokenState.BASE
    assert moved.bonus.sources == (BonusSource.SIX,)
    assert moved.bonus.granted is True
    assert moved.state.current_player_id == "p1"
    validate_state(moved.state)


def test_base_exit_is_blocked_by_opponent_on_start_and_not_captured():
    engine, state, _ = new_match((1, 1), dice=[1, 6])
    # Team 2 (house 3, start 30) puts a token on team 1's start cell 0.
    progress_at_zero = BOARD.main_progress(3, 0)
    state = place_tokens(state, "t2", [on_track(progress_at_zero), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    # All t1 tokens are in base and every exit is blocked -> no legal move.
    assert rolled.legal_moves == ()
    assert rolled.state.current_player_id == "p2"
    assert _token(rolled.state, "t2", 0).state == TokenState.MAIN_TRACK
    assert rolled.events[1].payload["reason"] == "NO_LEGAL_MOVE"


def test_base_exit_stacks_on_team_occupied_start():
    engine, state, _ = new_match((1, 1), dice=[1])
    state = place_tokens(state, "t1", [on_track(0), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    exits = [m for m in rolled.legal_moves if m.token_index == 1 and m.route == MoveRoute.BASE_EXIT]
    assert len(exits) == 1
    moved = engine.move_token(rolled.state, "p1", 1, "BASE_EXIT")
    assert _token(moved.state, "t1", 0).progress == 0
    assert _token(moved.state, "t1", 1).progress == 0
    assert moved.captures == ()
    validate_state(moved.state)


# ---------------------------------------------------------------------------
# main-track movement, gateway, lanes, finish
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("house_index", range(6))
def test_single_route_enters_the_correct_home_lane_for_every_house(house_index):
    engine, state, _ = new_match(
        (1, 1), houses=[house_index, (house_index + 1) % 6], dice=[1]
    )
    state = place_tokens(
        state,
        "t1",
        [on_track(BOARD.home_entry_progress), base(), base(), base()],
    )
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    options = [move for move in rolled.legal_moves if move.token_index == 0]
    assert [move.route for move in options] == [MoveRoute.ENTER_LANE]
    assert options[0].to_lane_index == 0
    assert options[0].to_progress == BOARD.lane_progress_offset
    assert BOARD.main_cell(house_index, BOARD.home_entry_progress) == BOARD.house(house_index).home_entry_cell

    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.ENTER_LANE)
    token = _token(moved.state, "t1", 0)
    assert token.state == TokenState.HOME_LANE
    assert token.progress == BOARD.lane_progress_offset


def test_exact_finish_roll_is_legal_but_oversized_home_lane_roll_is_rejected():
    engine, state, _ = new_match((1, 1), dice=[6])
    state = place_tokens(
        state,
        "t1",
        [(TokenState.MAIN_TRACK, BOARD.home_entry_progress), base(), base(), base()],
    )
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    entry = next(move for move in rolled.legal_moves if move.token_index == 0)
    assert entry.route == MoveRoute.ENTER_LANE
    assert entry.finishes is True
    assert entry.to_lane_index == BOARD.finish_lane_index

    engine, state, _ = new_match((1, 1), dice=[2])
    state = place_tokens(
        state,
        "t1",
        [(TokenState.HOME_LANE, BOARD.lane_progress_offset + 4), finished(), finished(), finished()],
    )
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    assert not any(move.token_index == 0 for move in rolled.legal_moves)


def test_token_landing_on_gateway_does_not_auto_enter_lane():
    engine, state, _ = new_match((1, 1), dice=[1])
    state = place_tokens(state, "t1", [on_track(58), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    token0_options = [m for m in rolled.legal_moves if m.token_index == 0]
    assert len(token0_options) == 1
    option = token0_options[0]
    assert option.route == MoveRoute.MAIN_TRACK
    assert option.to_progress == 59
    assert option.to_cell == BOARD.gateway_cell(0) == 59
    assert option.enters_lane is False


def test_gateway_offer_both_entry_and_continuation_in_deterministic_order():
    engine, state, _ = new_match((1, 1), dice=[3])
    state = place_tokens(state, "t1", [on_track(59), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    options = [m for m in rolled.legal_moves if m.token_index == 0]
    # Base tokens cannot exit on a 3, so exactly two choices remain.
    assert [m.route for m in options] == [MoveRoute.MAIN_TRACK, MoveRoute.ENTER_LANE]
    decline, enter = options
    assert decline.to_progress == 2 and decline.to_cell == 2
    assert enter.to_progress == 62 and enter.to_lane_index == 2 and enter.to_state == TokenState.HOME_LANE
    assert enter.enters_lane is True and enter.finishes is False

    # Enter the lane.
    entered = engine.move_token(rolled.state, "p1", 0, MoveRoute.ENTER_LANE)
    t0 = _token(entered.state, "t1", 0)
    assert t0.state == TokenState.HOME_LANE and t0.progress == 62
    assert entered.bonus.granted is False  # die 3, no capture, no finish
    assert entered.state.current_player_id == "p2"
    assert EventType.TOKEN_ENTERED_HOME_LANE in _event_types(entered.events)


def test_gateway_choice_can_decline_lane_and_continue_around_track():
    engine, state, _ = new_match((1, 1), dice=[3])
    state = place_tokens(state, "t1", [on_track(59), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.MAIN_TRACK)
    t0 = _token(moved.state, "t1", 0)
    assert t0.state == TokenState.MAIN_TRACK and t0.progress == 2
    assert moved.state.current_player_id == "p2"
    assert moved.bonus.granted is False


def test_passing_gateway_without_stopping_cannot_enter_lane():
    engine, state, _ = new_match((1, 1), dice=[3])
    state = place_tokens(state, "t1", [on_track(57), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    token0_options = [m for m in rolled.legal_moves if m.token_index == 0]
    assert [m.route for m in token0_options] == [MoveRoute.MAIN_TRACK]
    assert token0_options[0].to_progress == 0  # 57 -> 58 -> 59 -> 0
    assert _token(rolled.state, "t1", 0).state == TokenState.MAIN_TRACK


def test_gateway_roll_six_can_finish_exactly():
    engine, state, _ = new_match((1, 1), dice=[6, 1])
    state = place_tokens(state, "t1", [on_track(59), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    options = {(m.route): m for m in rolled.legal_moves if m.token_index == 0}
    assert set(options) == {MoveRoute.MAIN_TRACK, MoveRoute.ENTER_LANE}
    assert options[MoveRoute.ENTER_LANE].finishes is True
    assert options[MoveRoute.ENTER_LANE].to_progress == 65
    assert options[MoveRoute.ENTER_LANE].to_state == TokenState.FINISHED
    assert options[MoveRoute.MAIN_TRACK].to_progress == 5

    finished_move = engine.move_token(rolled.state, "p1", 0, MoveRoute.ENTER_LANE)
    t0 = _token(finished_move.state, "t1", 0)
    assert t0.state == TokenState.FINISHED and t0.progress == 65
    # Not the fourth token: six + finish => one bonus (primary SIX) with both sources.
    assert finished_move.bonus.sources == (BonusSource.SIX, BonusSource.FINISH)
    assert finished_move.bonus.primary == BonusPrimary.SIX
    assert finished_move.bonus.granted is True
    assert finished_move.state.bonus_pending is True
    assert finished_move.state.current_player_id == "p1"
    assert EventType.TOKEN_FINISHED in _event_types(finished_move.events)
    validate_state(finished_move.state)


def test_gateway_roll_six_decline_lane_lands_on_safe_offset():
    engine, state, _ = new_match((1, 1), dice=[6])
    state = place_tokens(state, "t1", [on_track(59), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.MAIN_TRACK)
    t0 = _token(moved.state, "t1", 0)
    assert t0.state == TokenState.MAIN_TRACK and t0.progress == 5
    assert BOARD.main_cell(0, 5) == 5
    assert moved.bonus.sources == (BonusSource.SIX,)
    assert moved.bonus.granted is True


@pytest.mark.parametrize("lane_index", [0, 1, 2, 3, 4])
def test_exact_finish_from_every_lane_position(lane_index):
    die = 5 - lane_index
    engine, state, _ = new_match((1, 1), dice=[die])
    state = place_tokens(state, "t1", [in_lane(lane_index), finished(), finished(), finished()])
    # Three finished tokens already -> this finish is NOT the fourth token unless
    # lane_index is used with a fresh match; here it is the 4th token, so no bonus.
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    finish_options = [
        m for m in rolled.legal_moves
        if m.token_index == 0 and m.route == MoveRoute.HOME_LANE and m.finishes
    ]
    assert len(finish_options) == 1
    assert finish_options[0].to_progress == 65
    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.HOME_LANE)
    t0 = _token(moved.state, "t1", 0)
    assert t0.state == TokenState.FINISHED and t0.progress == 65
    assert moved.state.team("t1").is_completed
    # Fourth token completes the team: no bonus roll for the winning action.
    assert moved.bonus.granted is False
    assert moved.state.placement_for("t1").place == 1
    assert moved.state.placements[0].method.value == "FINISHED"


@pytest.mark.parametrize("lane_index,die", [(3, 3), (4, 2), (4, 3), (4, 6), (2, 4), (0, 6)])
def test_overshoot_from_lane_is_illegal(lane_index, die):
    engine, state, _ = new_match((1, 1), dice=[die])
    state = place_tokens(state, "t1", [in_lane(lane_index), finished(), finished(), finished()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    # Base tokens have no moves (all finished here); the lane move overshoots,
    # so there must be no legal move at all and the opportunity ends unchanged.
    assert all(m.token_index != 0 for m in rolled.legal_moves)
    assert rolled.state.current_player_id == "p2"
    assert _token(rolled.state, "t1", 0).progress == 60 + lane_index


def test_home_lane_move_to_finish_grants_finish_bonus_when_not_fourth_token():
    engine, state, _ = new_match((1, 1), dice=[2, 1])
    state = place_tokens(state, "t1", [in_lane(3), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    moved = engine.move_token(rolled.state, "p1", 0, "HOME_LANE")
    assert _token(moved.state, "t1", 0).state == TokenState.FINISHED
    assert moved.bonus.sources == (BonusSource.FINISH,)
    assert moved.bonus.primary == BonusPrimary.FINISH
    assert moved.bonus.granted is True
    assert moved.state.current_player_id == "p1"
    assert moved.state.bonus_pending is True
    # Bonus roll 1: a base token may exit; moving it ends the opportunity.
    bonus_roll = engine.roll_dice(moved.state, "p1")
    moved2 = engine.move_token(bonus_roll.state, "p1", 1, "BASE_EXIT")
    assert _token(moved2.state, "t1", 1).state == TokenState.MAIN_TRACK
    assert moved2.state.current_player_id == "p2"


def test_lane_stacking_allowed_and_lane_exempt_from_friendly_fire():
    engine, state, _ = new_match((1, 1), friendly_fire=True, dice=[1])
    state = place_tokens(state, "t1", [in_lane(2), in_lane(1), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    options = [m for m in rolled.legal_moves if m.token_index == 1]
    assert len(options) == 1
    option = options[0]
    assert option.route == MoveRoute.HOME_LANE and option.to_progress == 62
    assert option.captures == ()  # private home lane is exempt from all capture
    moved = engine.move_token(rolled.state, "p1", 1, "HOME_LANE")
    assert _token(moved.state, "t1", 0).progress == 62
    assert _token(moved.state, "t1", 1).progress == 62
    assert moved.captures == ()
    assert moved.bonus.sources == ()
    validate_state(moved.state)


def test_finished_token_never_moves():
    engine, state, _ = new_match((1, 1), dice=[1])
    state = place_tokens(state, "t1", [finished(), on_track(0), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    assert all(m.token_index != 0 for m in rolled.legal_moves)
    with pytest.raises(InvalidActionError):
        engine.move_token(rolled.state, "p1", 0, "MAIN_TRACK")
    with pytest.raises(InvalidActionError):
        engine.move_token(rolled.state, "p1", 0, "HOME_LANE")
    with pytest.raises(InvalidActionError):
        engine.move_token(rolled.state, "p1", 0, "ENTER_LANE")


# ---------------------------------------------------------------------------
# bonus matrix (central evaluator)
# ---------------------------------------------------------------------------
def test_bonus_matrix_priority_single_roll_and_all_sources_recorded():
    def ev(**kw):
        defaults = dict(dice_value=2, capture_kinds=[], finished_token=False, team_completed=False)
        defaults.update(kw)
        return evaluate_bonus(**defaults)

    six = ev(dice_value=6)
    assert six.sources == (BonusSource.SIX,) and six.primary == BonusPrimary.SIX and six.granted

    opp = ev(capture_kinds=[CaptureKind.OPPONENT])
    assert opp.sources == (BonusSource.OPPONENT_CAPTURE,)
    assert opp.primary == BonusPrimary.CAPTURE and opp.granted

    ff = ev(capture_kinds=[CaptureKind.FRIENDLY_FIRE])
    assert ff.sources == (BonusSource.FRIENDLY_FIRE_CAPTURE,)
    assert ff.primary == BonusPrimary.CAPTURE and ff.granted

    fin = ev(finished_token=True)
    assert fin.sources == (BonusSource.FINISH,)
    assert fin.primary == BonusPrimary.FINISH and fin.granted

    multi = ev(capture_kinds=[CaptureKind.OPPONENT, CaptureKind.OPPONENT, CaptureKind.OPPONENT])
    assert multi.sources == (BonusSource.OPPONENT_CAPTURE,)
    assert multi.captured_opponents == 3 and multi.granted

    six_cap = ev(dice_value=6, capture_kinds=[CaptureKind.OPPONENT])
    assert six_cap.sources == (BonusSource.SIX, BonusSource.OPPONENT_CAPTURE)
    assert six_cap.primary == BonusPrimary.SIX and six_cap.granted

    cap_fin = ev(capture_kinds=[CaptureKind.OPPONENT], finished_token=True)
    assert cap_fin.sources == (BonusSource.OPPONENT_CAPTURE, BonusSource.FINISH)
    assert cap_fin.primary == BonusPrimary.CAPTURE and cap_fin.granted

    all_three = ev(
        dice_value=6,
        capture_kinds=[CaptureKind.OPPONENT, CaptureKind.FRIENDLY_FIRE],
        finished_token=True,
    )
    assert all_three.sources == (
        BonusSource.SIX,
        BonusSource.OPPONENT_CAPTURE,
        BonusSource.FRIENDLY_FIRE_CAPTURE,
        BonusSource.FINISH,
    )
    assert all_three.primary == BonusPrimary.SIX and all_three.granted

    none = ev()
    assert none.sources == () and none.primary is None and none.granted is False

    winning = ev(dice_value=6, capture_kinds=[CaptureKind.OPPONENT], finished_token=True, team_completed=True)
    assert winning.sources == (
        BonusSource.SIX,
        BonusSource.OPPONENT_CAPTURE,
        BonusSource.FINISH,
    )
    assert winning.granted is False  # completed team receives no further action


def test_winning_action_with_six_finishes_team_without_bonus():
    engine, state, _ = new_match((1, 1, 1), dice=[6])
    # Team 1 has three finished tokens and one on the gateway; roll 6 finishes it.
    state = place_tokens(state, "t1", [on_track(59), finished(), finished(), finished()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.ENTER_LANE)
    assert moved.state.team("t1").is_completed
    assert moved.bonus.sources == (BonusSource.SIX, BonusSource.FINISH)
    assert moved.bonus.granted is False
    assert moved.state.bonus_pending is False
    assert moved.state.placements[0].team_id == "t1"
    assert moved.state.status.value == "IN_PROGRESS"  # 3 teams -> 2 remain
    assert EventType.BONUS_GRANTED not in _event_types(moved.events)
    assert moved.state.current_team_id == "t2"
    validate_state(moved.state)


# ---------------------------------------------------------------------------
# consecutive sixes
# ---------------------------------------------------------------------------
def test_three_consecutive_sixes_cancel_third_move_and_end_opportunity():
    engine, state, _ = new_match((1, 1), dice=[6, 6, 6, 6])
    r1 = engine.roll_dice(state, "p1")
    m1 = engine.move_token(r1.state, "p1", 0, "BASE_EXIT")
    assert m1.state.consecutive_sixes == 1 and m1.state.bonus_pending
    assert _token(m1.state, "t1", 0).progress == 0

    r2 = engine.roll_dice(m1.state, "p1")
    assert r2.events[0].payload["is_bonus_roll"] is True
    m2 = engine.move_token(r2.state, "p1", 1, "BASE_EXIT")
    assert m2.state.consecutive_sixes == 2 and m2.state.bonus_pending
    assert _token(m2.state, "t1", 1).progress == 0

    r3 = engine.roll_dice(m2.state, "p1")
    assert r3.dice_value == 6
    assert r3.legal_moves == ()  # third-six move is cancelled
    assert r3.state.current_player_id == "p2"
    assert r3.state.phase == TurnPhase.AWAITING_ROLL
    assert r3.state.consecutive_sixes == 0
    assert r3.state.bonus_pending is False
    assert r3.state.dice_value is None
    assert r3.state.opportunity_number == 2
    # Earlier resolved moves remain permanently; no third token left base.
    assert _token(r3.state, "t1", 0).progress == 0
    assert _token(r3.state, "t1", 1).progress == 0
    assert _token(r3.state, "t1", 2).state == TokenState.BASE
    assert _token(r3.state, "t1", 3).state == TokenState.BASE
    types = _event_types(r3.events)
    assert types == [
        EventType.DICE_ROLLED,
        EventType.TURN_FORFEITED,
        EventType.OPPORTUNITY_ENDED,
        EventType.PLAYER_SCHEDULED,
        EventType.TURN_STARTED,
    ]
    assert r3.events[1].payload["reason"] == "THREE_CONSECUTIVE_SIXES"
    assert r3.events[2].payload["reason"] == "THREE_CONSECUTIVE_SIXES"
    assert EventType.BONUS_GRANTED not in types
    validate_state(r3.state)

    # The next player's streak is isolated and starts at zero.
    assert r3.state.consecutive_sixes == 0
    assert engine.roll_dice(r3.state, "p2").state.consecutive_sixes == 1


def test_three_consecutive_six_rules_with_non_six_bonus_reset():
    # Roll sequence: 6 (exit) -> bonus 2 captures (resets streak, grants capture bonus)
    # -> 6 -> 6 -> 6 (third consecutive -> forfeit).
    engine, state, _ = new_match((1, 1), dice=[6, 2, 6, 6, 6])
    state = place_tokens(state, "t1", [base(), base(), base(), base()])
    state = set_turn(state, "t1")
    # Put one opponent on cell 2 so the bonus roll of 2 captures it.
    t2_progress = BOARD.main_progress(3, 2)
    state = place_tokens(state, "t2", [on_track(t2_progress), base(), base(), base()])

    r = engine.roll_dice(state, "p1")
    m = engine.move_token(r.state, "p1", 0, "BASE_EXIT")
    assert m.state.consecutive_sixes == 1 and m.state.current_player_id == "p1"
    assert _token(m.state, "t1", 0).progress == 0

    r = engine.roll_dice(m.state, "p1")  # bonus roll = 2 -> non-six resets streak
    m = engine.move_token(r.state, "p1", 0, "MAIN_TRACK")  # 0 -> 2 capture
    assert _token(m.state, "t2", 0).state == TokenState.BASE
    assert m.bonus.sources == (BonusSource.OPPONENT_CAPTURE,)
    assert m.bonus.granted is True
    assert m.state.consecutive_sixes == 0
    assert m.state.bonus_pending is True and m.state.current_player_id == "p1"

    r = engine.roll_dice(m.state, "p1")  # bonus roll = 6 -> streak 1
    m = engine.move_token(r.state, "p1", 0, "MAIN_TRACK")  # 2 -> 8
    assert _token(m.state, "t1", 0).progress == 8
    assert m.bonus.sources == (BonusSource.SIX,)
    assert m.state.consecutive_sixes == 1 and m.state.bonus_pending

    r = engine.roll_dice(m.state, "p1")  # bonus roll = 6 -> streak 2
    m = engine.move_token(r.state, "p1", 1, "BASE_EXIT")  # token 1 leaves base
    assert m.state.consecutive_sixes == 2 and m.state.bonus_pending
    assert _token(m.state, "t1", 1).progress == 0

    r = engine.roll_dice(m.state, "p1")  # third consecutive six -> forfeit
    assert r.state.current_player_id == "p2"
    assert r.state.consecutive_sixes == 0
    assert _token(r.state, "t1", 0).progress == 8
    assert _token(r.state, "t1", 1).progress == 0
    assert _token(r.state, "t1", 2).state == TokenState.BASE
    assert EventType.TURN_FORFEITED in _event_types(r.events)
    validate_state(r.state)


# ---------------------------------------------------------------------------
# rejected actions leave state unchanged
# ---------------------------------------------------------------------------
def test_rejected_actions_raise_and_leave_state_unchanged():
    engine, state, _ = new_match((1, 1), dice=[1, 1])
    snapshot = state

    with pytest.raises(UnauthorizedActionError):
        engine.roll_dice(state, "p2")
    assert state == snapshot

    with pytest.raises(InvalidActionError):
        engine.move_token(state, "p1", 0, "BASE_EXIT")  # no roll yet
    assert state == snapshot

    r = engine.roll_dice(state, "p1")
    rolled_state = r.state
    with pytest.raises(InvalidActionError):
        engine.move_token(rolled_state, "p1", 0, "MAIN_TRACK")  # base token cannot move on track
    with pytest.raises(InvalidActionError):
        engine.move_token(rolled_state, "p1", 9, "BASE_EXIT")
    with pytest.raises(InvalidActionError):
        engine.move_token(rolled_state, "p1", 0, "NOT_A_ROUTE")
    with pytest.raises(UnauthorizedActionError):
        engine.move_token(rolled_state, "p2", 0, "BASE_EXIT")
    with pytest.raises(InvalidActionError):
        engine.roll_dice(rolled_state, "p1")  # double roll while move pending
    assert rolled_state == r.state

    moved = engine.move_token(rolled_state, "p1", 0, "BASE_EXIT")
    with pytest.raises(UnauthorizedActionError):
        engine.skip_turn(moved.state, "p3")
    assert moved.state == moved.state

    with pytest.raises(ArenaEngineError):
        engine.abandon_team(moved.state, "host", "missing-team")
    with pytest.raises(ArenaEngineError):
        engine.terminate_match(moved.state, "", "ADMIN")
    with pytest.raises(InvalidActionError):
        engine.terminate_match(moved.state, "admin", "NOT_A_REASON")


def test_legal_move_generator_matches_validator():
    engine, state, _ = new_match((1, 1), dice=[6])
    state = place_tokens(state, "t1", [on_track(59), on_track(20), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    team = rolled.state.team("t1")
    for option in rolled.legal_moves:
        evaluation = evaluate_move(BOARD, rolled.state, team, team.tokens[option.token_index], 6, option.route)
        assert evaluation.legal and evaluation.option == option
    # Every (token, route) combination not returned must be rejected.
    from app.game_engine.six_house import MoveRoute as MR
    generated = {(m.token_index, m.route) for m in rolled.legal_moves}
    for token in team.tokens:
        for route in MR:
            if (token.index, route) in generated:
                continue
            evaluation = evaluate_move(BOARD, rolled.state, team, token, 6, route)
            assert not evaluation.legal
    # Executing every generated option on a copy succeeds.
    for option in rolled.legal_moves:
        result = engine.move_token(rolled.state, "p1", option.token_index, option.route)
        validate_state(result.state)
