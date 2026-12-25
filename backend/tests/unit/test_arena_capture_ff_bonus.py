"""Capture, stacking, safe cells, gateway/lanes and Friendly Fire tests."""

from __future__ import annotations

import pytest

from app.game_engine.six_house import (
    BonusPrimary,
    BonusSource,
    CaptureKind,
    DEFAULT_BOARD,
    EventType,
    InvalidActionError,
    MoveRoute,
    TokenState,
)
from app.game_engine.six_house.scenarios import (
    at_cell,
    base,
    finished,
    in_lane,
    new_match,
    on_track,
    place_tokens,
    set_turn,
)

BOARD = DEFAULT_BOARD


def _types(events):
    return [e.type for e in events]


def _tok(state, team_id, index):
    return state.team(team_id).tokens[index]


# ---------------------------------------------------------------------------
# Opponent capture
# ---------------------------------------------------------------------------
def test_landing_on_opponent_stack_captures_all_tokens_to_own_base():
    # Houses for 2 teams: t1 -> 0 (cells 0..), t2 -> 3 (start 30).
    # Cell 4 is non-safe.  t2 stacks all four tokens on cell 4 (progress 34).
    engine, state, _ = new_match((1, 1), dice=[2, 1, 1])
    state = place_tokens(state, "t1", [on_track(2), base(), base(), base()])
    t2_progress = at_cell(3, 4)[1]
    assert t2_progress == 34
    state = place_tokens(state, "t2", [on_track(t2_progress)] * 4)
    state = set_turn(state, "t1")

    rolled = engine.roll_dice(state, "p1")  # die 2
    assert rolled.dice_value == 2
    token0_moves = [m for m in rolled.legal_moves if m.token_index == 0]
    assert len(token0_moves) == 1
    option = token0_moves[0]
    assert option.to_progress == 4 and option.to_cell == 4
    assert len(option.captures) == 4
    assert all(c.kind == CaptureKind.OPPONENT for c in option.captures)
    assert all(c.team_id == "t2" for c in option.captures)

    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.MAIN_TRACK)
    # Mover lands on cell 4.
    mover = _tok(moved.state, "t1", 0)
    assert mover.state == TokenState.MAIN_TRACK and mover.progress == 4
    # Every captured token returns to its own team's base.
    for idx in range(4):
        captured = _tok(moved.state, "t2", idx)
        assert captured.state == TokenState.BASE and captured.progress is None
        assert captured.team_id == "t2"
        assert captured.id == f"t2:token:{idx}"
        assert captured.index == idx
    # One capture bonus, not four; same player keeps the bonus roll.
    assert moved.bonus.captured_opponents == 4
    assert moved.bonus.captured_teammates == 0
    assert moved.bonus.sources == (BonusSource.OPPONENT_CAPTURE,)
    assert moved.bonus.primary == BonusPrimary.CAPTURE
    assert moved.bonus.granted is True
    assert moved.state.bonus_pending is True
    assert moved.state.current_player_id == "p1"
    assert moved.state.phase.value == "AWAITING_ROLL"
    assert moved.state.dice_value is None
    # Four capture records and four capture events in deterministic token order.
    assert [c.token_index for c in moved.captures] == [0, 1, 2, 3]
    assert all(c.kind == CaptureKind.OPPONENT for c in moved.captures)
    assert all(c.captured_by_team_id == "t1" and c.captured_by_player_id == "p1" for c in moved.captures)
    capture_events = [e for e in moved.events if e.type == EventType.TOKEN_CAPTURED]
    assert [e.payload["captured_token_index"] for e in capture_events] == [0, 1, 2, 3]
    assert all(e.payload["to_state"] == "BASE" for e in capture_events)

    # Bonus roll 1: advance the mover on the safe cell 5.
    bonus_rolled = engine.roll_dice(moved.state, "p1")
    assert bonus_rolled.events[0].payload["is_bonus_roll"] is True
    assert bonus_rolled.dice_value == 1
    bonus_moves = {(m.token_index, m.route) for m in bonus_rolled.legal_moves}
    assert (0, MoveRoute.MAIN_TRACK) in bonus_moves
    assert (1, MoveRoute.BASE_EXIT) in bonus_moves  # t1 base token may exit
    after_bonus = engine.move_token(bonus_rolled.state, "p1", 0, MoveRoute.MAIN_TRACK)
    assert _tok(after_bonus.state, "t1", 0).progress == 5
    assert after_bonus.bonus.granted is False
    assert after_bonus.state.current_player_id == "p2"
    assert _types(after_bonus.events).count(EventType.BONUS_GRANTED) == 0

    # Captured tokens are playable again on their team's next opportunity.
    p2_roll = engine.roll_dice(after_bonus.state, "p2")  # die 1
    exits = [m for m in p2_roll.legal_moves if m.route == MoveRoute.BASE_EXIT]
    assert [m.token_index for m in exits] == [0, 1, 2, 3]
    p2_move = engine.move_token(p2_roll.state, "p2", 0, MoveRoute.BASE_EXIT)
    revived = _tok(p2_move.state, "t2", 0)
    assert revived.state == TokenState.MAIN_TRACK and revived.progress == 0
    assert p2_move.state.current_player_id == "p1"  # round 2 wrap


def test_opponent_capture_only_captures_tokens_on_the_destination_cell():
    engine, state, _ = new_match((1, 1), dice=[3])
    # t1 token at cell 3 rolls 3 and lands on cell 6.
    # t2 has one token on intersected cell 4 and one on destination cell 6.
    state = place_tokens(state, "t1", [on_track(3), base(), base(), base()])
    state = place_tokens(
        state,
        "t2",
        [on_track(at_cell(3, 6)[1]), on_track(at_cell(3, 4)[1]), on_track(at_cell(3, 6)[1]), base()],
    )
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.MAIN_TRACK)
    assert _tok(moved.state, "t1", 0).progress == 6
    # Tokens standing on the destination cell 6 are captured...
    assert _tok(moved.state, "t2", 0).state == TokenState.BASE
    assert _tok(moved.state, "t2", 2).state == TokenState.BASE
    # ...while the token on cell 4 (passed through) stays on the track.
    assert _tok(moved.state, "t2", 1).state == TokenState.MAIN_TRACK
    assert _tok(moved.state, "t2", 1).progress == at_cell(3, 4)[1]
    assert [c.token_index for c in moved.captures] == [0, 2]
    assert moved.bonus.captured_opponents == 2
    assert moved.bonus.granted is True


# ---------------------------------------------------------------------------
# Safe cells
# ---------------------------------------------------------------------------
def test_safe_cell_occupied_by_opponent_blocks_landing_and_no_legal_move_auto_ends():
    engine, state, _ = new_match((1, 1), dice=[2])
    # t2 token sits on safe cell 5.
    state = place_tokens(state, "t2", [on_track(at_cell(3, 5)[1]), base(), base(), base()])
    # t1 token at q=3 (cell 3) with die 2 would land on cell 5.
    state = place_tokens(state, "t1", [on_track(3), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    # Token 0 landing on 5 is blocked; base tokens cannot leave on a 2.
    assert rolled.legal_moves == ()
    assert rolled.state.current_player_id == "p2"
    assert rolled.state.opportunity_number == 2
    assert _types(rolled.events) == [
        EventType.DICE_ROLLED,
        EventType.OPPORTUNITY_ENDED,
        EventType.PLAYER_SCHEDULED,
        EventType.TURN_STARTED,
    ]
    assert rolled.events[1].payload["reason"] == "NO_LEGAL_MOVE"
    # Board unchanged by the rejected landing.
    assert _tok(rolled.state, "t1", 0).progress == 3
    assert _tok(rolled.state, "t2", 0).state == TokenState.MAIN_TRACK
    assert _tok(rolled.state, "t2", 0).progress == at_cell(3, 5)[1]


def test_safe_cell_allows_same_team_stacking():
    engine, state, _ = new_match((1, 1), dice=[1])
    state = place_tokens(state, "t1", [on_track(5), on_track(4), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    assert any(m.token_index == 1 and m.route == MoveRoute.MAIN_TRACK for m in rolled.legal_moves)
    moved = engine.move_token(rolled.state, "p1", 1, MoveRoute.MAIN_TRACK)
    assert _tok(moved.state, "t1", 0).progress == 5
    assert _tok(moved.state, "t1", 1).progress == 5
    assert moved.captures == ()
    assert moved.bonus.granted is False


def test_safe_cell_protects_from_friendly_fire_when_enabled():
    engine, state, _ = new_match((1, 1), friendly_fire=True, dice=[1])
    # Cell 5 is safe: t1 token 0 there, token 1 on cell 4.  FF must not apply.
    state = place_tokens(state, "t1", [on_track(5), on_track(4), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    option = next(m for m in rolled.legal_moves if m.token_index == 1)
    assert option.route == MoveRoute.MAIN_TRACK and option.to_progress == 5
    assert option.captures == ()
    moved = engine.move_token(rolled.state, "p1", 1, MoveRoute.MAIN_TRACK)
    assert _tok(moved.state, "t1", 0).progress == 5
    assert _tok(moved.state, "t1", 1).progress == 5
    assert moved.captures == ()
    assert moved.bonus.sources == ()
    assert moved.bonus.granted is False


def test_safe_protection_is_lost_when_token_leaves_safe_cell():
    engine, state, _ = new_match((1, 1), dice=[1, 2])
    # t2 token on safe cell 5 (start 30 -> progress 35); t1 token at cell 4 (q=4).
    state = place_tokens(state, "t2", [on_track(at_cell(3, 5)[1]), base(), base(), base()])
    state = place_tokens(state, "t1", [on_track(4), base(), base(), base()])
    state = set_turn(state, "t2")
    rolled = engine.roll_dice(state, "p2")
    assert rolled.dice_value == 1
    moved = engine.move_token(rolled.state, "p2", 0, MoveRoute.MAIN_TRACK)
    t2_token = _tok(moved.state, "t2", 0)
    assert t2_token.progress == 36
    assert BOARD.main_cell(3, 36) == 6 and not BOARD.is_safe_cell(6)
    # Schedule wrapped to t1's next round; t1 captures the exposed token on cell 6.
    assert moved.state.current_player_id == "p1"
    rolled2 = engine.roll_dice(moved.state, "p1")
    assert rolled2.dice_value == 2
    capture_move = engine.move_token(rolled2.state, "p1", 0, MoveRoute.MAIN_TRACK)
    assert _tok(capture_move.state, "t1", 0).progress == 6
    assert _tok(capture_move.state, "t2", 0).state == TokenState.BASE
    assert [c.kind for c in capture_move.captures] == [CaptureKind.OPPONENT]
    assert capture_move.bonus.sources == (BonusSource.OPPONENT_CAPTURE,)
    assert capture_move.bonus.granted is True


# ---------------------------------------------------------------------------
# Friendly Fire
# ---------------------------------------------------------------------------
def test_friendly_fire_disabled_by_default_allows_sharing_with_teammate():
    engine, state, _ = new_match((1, 1), dice=[2])
    assert state.config.friendly_fire is False
    # Cell 6 is non-safe.  Teammate on cell 6, mover on cell 4 with die 2.
    state = place_tokens(state, "t1", [on_track(6), on_track(4), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    option = next(m for m in rolled.legal_moves if m.token_index == 1 and m.route == MoveRoute.MAIN_TRACK)
    assert option.captures == ()
    moved = engine.move_token(rolled.state, "p1", 1, MoveRoute.MAIN_TRACK)
    assert _tok(moved.state, "t1", 0).progress == 6
    assert _tok(moved.state, "t1", 1).progress == 6
    assert moved.captures == ()
    assert moved.bonus.granted is False
    assert EventType.FRIENDLY_FIRE_CAPTURE not in _types(moved.events)
    assert moved.state.current_player_id == "p2"


def test_friendly_fire_enabled_captures_teammates_on_non_safe_cell():
    engine, state, _ = new_match((1, 1), friendly_fire=True, dice=[2, 1])
    assert state.config.friendly_fire is True
    # Tokens 0 and 2 wait on non-safe cell 6; token 1 at cell 4 rolls 2 into them.
    state = place_tokens(state, "t1", [on_track(6), on_track(4), on_track(6), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    option = next(m for m in rolled.legal_moves if m.token_index == 1 and m.route == MoveRoute.MAIN_TRACK)
    assert {(c.kind, c.token_index) for c in option.captures} == {
        (CaptureKind.FRIENDLY_FIRE, 0),
        (CaptureKind.FRIENDLY_FIRE, 2),
    }

    moved = engine.move_token(rolled.state, "p1", 1, MoveRoute.MAIN_TRACK)
    # Mover never captures itself; both teammates return to their own base.
    mover = _tok(moved.state, "t1", 1)
    assert mover.state == TokenState.MAIN_TRACK and mover.progress == 6
    assert _tok(moved.state, "t1", 0).state == TokenState.BASE
    assert _tok(moved.state, "t1", 2).state == TokenState.BASE
    assert _tok(moved.state, "t1", 3).state == TokenState.BASE
    # Team identity/ownership of captured teammates unchanged.
    assert all(t.team_id == "t1" for t in moved.state.team("t1").tokens)
    # Single FF capture bonus, same player keeps the roll.
    assert moved.bonus.captured_teammates == 2
    assert moved.bonus.captured_opponents == 0
    assert moved.bonus.sources == (BonusSource.FRIENDLY_FIRE_CAPTURE,)
    assert moved.bonus.primary == BonusPrimary.CAPTURE
    assert moved.bonus.granted is True
    assert moved.state.bonus_pending is True
    assert moved.state.current_player_id == "p1"
    assert [c.kind for c in moved.captures] == [CaptureKind.FRIENDLY_FIRE, CaptureKind.FRIENDLY_FIRE]
    assert all(c.team_id == "t1" and c.captured_by_team_id == "t1" for c in moved.captures)
    ff_events = [e for e in moved.events if e.type == EventType.FRIENDLY_FIRE_CAPTURE]
    assert len(ff_events) == 2
    assert EventType.TOKEN_CAPTURED not in _types(moved.events)

    # Bonus roll 1 belongs to the same player; no capture this time.
    bonus_roll = engine.roll_dice(moved.state, "p1")
    assert bonus_roll.events[0].payload["is_bonus_roll"] is True
    assert bonus_roll.events[0].payload["player_id"] == "p1"
    after = engine.move_token(bonus_roll.state, "p1", 1, MoveRoute.MAIN_TRACK)
    assert _tok(after.state, "t1", 1).progress == 7
    assert after.bonus.granted is False
    assert after.state.current_player_id == "p2"


# ---------------------------------------------------------------------------
# Passing, gateway and lanes
# ---------------------------------------------------------------------------
def test_opponents_on_intermediate_cells_are_passed_through_without_blockade():
    engine, state, _ = new_match((1, 1), dice=[3])
    # t1 token at cell 3; t2 tokens on cell 4 (non-safe) and cell 5 (safe).
    state = place_tokens(state, "t1", [on_track(3), base(), base(), base()])
    state = place_tokens(
        state,
        "t2",
        [on_track(at_cell(3, 4)[1]), on_track(at_cell(3, 5)[1]), base(), base()],
    )
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    option = next(m for m in rolled.legal_moves if m.token_index == 0)
    assert option.to_progress == 6
    assert option.captures == ()  # intermediate cells are never captured
    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.MAIN_TRACK)
    assert _tok(moved.state, "t1", 0).progress == 6
    assert _tok(moved.state, "t2", 0).state == TokenState.MAIN_TRACK
    assert _tok(moved.state, "t2", 1).state == TokenState.MAIN_TRACK
    assert _tok(moved.state, "t2", 0).progress == at_cell(3, 4)[1]
    assert _tok(moved.state, "t2", 1).progress == at_cell(3, 5)[1]
    assert moved.captures == ()


def test_gateway_lane_entry_is_private_and_never_captures_token_on_gateway_cell():
    engine, state, _ = new_match((1, 1), dice=[1])
    # t1 token on its gateway (q=59 -> cell 59); t2 token also on absolute cell 59.
    state = place_tokens(state, "t1", [on_track(59), base(), base(), base()])
    state = place_tokens(state, "t2", [on_track(at_cell(3, 59)[1]), base(), base(), base()])
    assert BOARD.main_cell(3, at_cell(3, 59)[1]) == 59
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    option = next(m for m in rolled.legal_moves if m.token_index == 0 and m.route == MoveRoute.ENTER_LANE)
    assert option.captures == ()
    assert option.to_state == TokenState.HOME_LANE and option.to_progress == 60
    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.ENTER_LANE)
    lane_token = _tok(moved.state, "t1", 0)
    assert lane_token.state == TokenState.HOME_LANE and lane_token.progress == 60
    # The opponent on the gateway cell is untouched by the lane entry.
    assert _tok(moved.state, "t2", 0).state == TokenState.MAIN_TRACK
    assert _tok(moved.state, "t2", 0).progress == at_cell(3, 59)[1]
    assert moved.captures == ()
    assert moved.bonus.granted is False


def test_home_lane_tokens_cannot_be_captured_and_lane_is_single_team():
    engine, state, _ = new_match((1, 1), friendly_fire=True, dice=[1])
    # Two t1 tokens in the lane; moving one onto the other captures nothing.
    state = place_tokens(state, "t1", [in_lane(2), in_lane(1), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    option = next(m for m in rolled.legal_moves if m.token_index == 1)
    assert option.route == MoveRoute.HOME_LANE
    assert option.captures == ()
    moved = engine.move_token(rolled.state, "p1", 1, MoveRoute.HOME_LANE)
    assert _tok(moved.state, "t1", 0).progress == 62
    assert _tok(moved.state, "t1", 1).progress == 62
    assert moved.captures == () and moved.bonus.granted is False


# ---------------------------------------------------------------------------
# Bonus stacking & base exit interactions
# ---------------------------------------------------------------------------
def test_six_plus_capture_records_both_sources_and_grants_one_bonus_roll():
    engine, state, _ = new_match((1, 1), dice=[6, 2])
    # t1 token at cell 2 rolls 6 -> lands cell 8 (non-safe) where t2 waits.
    state = place_tokens(state, "t1", [on_track(2), base(), base(), base()])
    state = place_tokens(state, "t2", [on_track(at_cell(3, 8)[1]), base(), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    option = next(m for m in rolled.legal_moves if m.token_index == 0 and m.route == MoveRoute.MAIN_TRACK)
    assert option.to_progress == 8 and len(option.captures) == 1
    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.MAIN_TRACK)
    assert _tok(moved.state, "t2", 0).state == TokenState.BASE
    assert moved.bonus.sources == (BonusSource.SIX, BonusSource.OPPONENT_CAPTURE)
    assert moved.bonus.primary == BonusPrimary.SIX
    assert moved.bonus.captured_opponents == 1
    assert moved.bonus.granted is True
    assert moved.state.bonus_pending is True
    assert moved.state.current_player_id == "p1"
    assert moved.state.consecutive_sixes == 1
    granted = [e for e in moved.events if e.type == EventType.BONUS_GRANTED]
    assert len(granted) == 1
    assert granted[0].payload["sources"] == ["SIX", "OPPONENT_CAPTURE"]
    assert granted[0].payload["primary"] == "SIX"

    # Exactly one bonus roll follows; it takes the first source priority only.
    bonus_roll = engine.roll_dice(moved.state, "p1")
    assert bonus_roll.events[0].payload["is_bonus_roll"] is True
    assert bonus_roll.dice_value == 2
    assert bonus_roll.state.consecutive_sixes == 0
    assert bonus_roll.state.bonus_pending is False
    after = engine.move_token(bonus_roll.state, "p1", 0, MoveRoute.MAIN_TRACK)
    assert _tok(after.state, "t1", 0).progress == 10  # cell 10 safe
    assert after.captures == ()
    assert after.bonus.granted is False
    assert after.state.current_player_id == "p2"


def test_rejected_move_leaves_state_untouched_when_landing_illegal():
    engine, state, _ = new_match((1, 1), dice=[2, 3])
    # Make a state where token 0 cannot land on safe cell 5 (opponent there)
    # but another token can move, so a move phase exists.
    state = place_tokens(state, "t2", [on_track(at_cell(3, 5)[1]), base(), base(), base()])
    state = place_tokens(state, "t1", [on_track(3), on_track(2), base(), base()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")  # die 2
    assert rolled.state.phase.value == "AWAITING_MOVE"
    # Token 1 from 2 -> 4 is legal; token 0 from 3 -> 5 is blocked.
    legal_pairs = {(m.token_index, m.route) for m in rolled.legal_moves}
    assert (1, MoveRoute.MAIN_TRACK) in legal_pairs
    assert (0, MoveRoute.MAIN_TRACK) not in legal_pairs
    snapshot = rolled.state
    with pytest.raises(InvalidActionError):
        engine.move_token(rolled.state, "p1", 0, MoveRoute.MAIN_TRACK)
    assert rolled.state == snapshot
    # Token 0 is on the track, not in base: BASE_EXIT must be rejected.
    with pytest.raises(InvalidActionError):
        engine.move_token(rolled.state, "p1", 0, MoveRoute.BASE_EXIT)
    assert rolled.state == snapshot


def test_six_plus_finish_from_gateway_grants_one_bonus_when_team_not_completed():
    # Two finished tokens, one token waiting in the lane and one on the gateway.
    # Rolling a 6 and entering the lane finishes the third token (not the fourth):
    # both SIX and FINISH sources are recorded and exactly one bonus roll is granted.
    engine, state, _ = new_match((1, 1, 1), dice=[6])
    state = place_tokens(state, "t1", [on_track(59), finished(), finished(), in_lane(4)])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    option = next(
        m for m in rolled.legal_moves
        if m.token_index == 0 and m.route == MoveRoute.ENTER_LANE and m.finishes
    )
    assert option.to_progress == 65
    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.ENTER_LANE)
    assert _tok(moved.state, "t1", 0).state == TokenState.FINISHED
    assert moved.state.team("t1").finished_count == 3
    assert not moved.state.team("t1").is_completed
    assert moved.bonus.sources == (BonusSource.SIX, BonusSource.FINISH)
    assert moved.bonus.primary == BonusPrimary.SIX
    assert moved.bonus.granted is True
    assert moved.state.bonus_pending is True
    assert moved.state.current_player_id == "p1"
    assert moved.state.placements == ()
    assert _types(moved.events).count(EventType.BONUS_GRANTED) == 1
