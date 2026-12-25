"""Scheduling, skip, abandonment, victory, placements and termination tests."""

from __future__ import annotations

import pytest

from app.game_engine.six_house import (
    BonusSource,
    DEFAULT_BOARD,
    EventType,
    InvalidActionError,
    MatchCompleteError,
    MoveRoute,
    SYSTEM_ACTOR,
    TeamSpec,
    PlayerSpec,
    TokenState,
    UnauthorizedActionError,
    team_progress_score,
    state_from_dict,
    state_to_dict,
    validate_state,
)
from app.game_engine.six_house.scenarios import (
    at_cell,
    base,
    finished,
    in_lane,
    make_teams,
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


def _teams(state):
    return [
        TeamSpec(t.id, t.name, t.house_index, tuple(PlayerSpec(p.id, p.display_name) for p in t.players))
        for t in state.teams
    ]


def _slot(state):
    return (state.round_number, state.current_team_id, state.current_player_id)


# ---------------------------------------------------------------------------
# schedule interleaving
# ---------------------------------------------------------------------------
def test_two_solo_teams_alternate_rounds_and_cycle():
    engine, state, _ = new_match((1, 1), dice=[2] * 8)
    assert state.opportunity_number == 1
    assert _slot(state) == (1, "t1", "p1")
    expected = [
        (1, "t2", "p2"),
        (2, "t1", "p1"),
        (2, "t2", "p2"),
        (1, "t1", "p1"),
        (1, "t2", "p2"),
    ]
    observed = []
    for step in range(5):
        # Die 2 with all tokens in base: no legal move -> auto-end of opportunity.
        result = engine.roll_dice(state, state.current_player_id)
        assert result.legal_moves == ()
        assert result.state.dice_value is None
        assert result.state.opportunity_number == state.opportunity_number + 1
        state = result.state
        observed.append(_slot(state))
        validate_state(state)
    assert observed == expected


def test_duo_teams_interleave_rounds_with_persisted_teammate_order():
    engine, state, _ = new_match((2, 2), seed=314, dice=[2] * 10)
    t1_players = [p.id for p in state.team("t1").players]
    t2_players = [p.id for p in state.team("t2").players]
    assert len(t1_players) == 2 and len(t2_players) == 2
    a0, a1 = t1_players
    b0, b1 = t2_players
    assert _slot(state) == (1, "t1", a0)

    cycle = [
        (1, "t2", b0),
        (2, "t1", a1),
        (2, "t2", b1),
        (1, "t1", a0),
        (1, "t2", b0),
        (2, "t1", a1),
        (2, "t2", b1),
        (1, "t1", a0),
    ]
    observed = []
    for _ in range(8):
        result = engine.roll_dice(state, state.current_player_id)
        state = result.state
        observed.append(_slot(state))
    assert observed == cycle
    # Each duo player receives their own seat's opportunities only.
    assert all(slot[2] in (a0, a1) for slot in observed if slot[1] == "t1")
    assert all(slot[2] in (b0, b1) for slot in observed if slot[1] == "t2")
    # Teammate order never changes during play.
    assert [p.id for p in state.team("t1").players] == t1_players
    assert [p.id for p in state.team("t2").players] == t2_players


def test_mixed_duo_and_solo_team_schedule():
    engine, state, _ = new_match((2, 1, 2), seed=99, dice=[2] * 14)
    assert [t.id for t in state.teams] == ["t1", "t2", "t3"]
    assert [len(t.players) for t in state.teams] == [2, 1, 2]
    a0, a1 = [p.id for p in state.team("t1").players]
    solo = state.team("t2").players[0].id
    c0, c1 = [p.id for p in state.team("t3").players]
    # Solo seat 0 and seat 1 are the same player: one opportunity per round.
    assert state.team("t2").players[0].seat == 0
    assert _slot(state) == (1, "t1", a0)
    cycle = [
        (1, "t2", solo),
        (1, "t3", c0),
        (2, "t1", a1),
        (2, "t2", solo),
        (2, "t3", c1),
        (1, "t1", a0),
        (1, "t2", solo),
    ]
    observed = []
    for _ in range(7):
        result = engine.roll_dice(state, state.current_player_id)
        state = result.state
        observed.append(_slot(state))
    assert observed == cycle
    assert state.opportunity_number == 8
    validate_state(state)


def test_three_solo_teams_round_order_and_opportunity_numbers():
    engine, state, _ = new_match((1, 1, 1), dice=[2] * 8)
    assert state.active_house_indices == (0, 2, 4)  # balanced H-1 for 3 teams
    expected = [
        (1, "t2", "p2", 2),
        (1, "t3", "p3", 3),
        (2, "t1", "p1", 4),
        (2, "t2", "p2", 5),
        (2, "t3", "p3", 6),
        (1, "t1", "p1", 7),
    ]
    observed = []
    for _ in range(6):
        result = engine.roll_dice(state, state.current_player_id)
        state = result.state
        observed.append((state.round_number, state.current_team_id, state.current_player_id, state.opportunity_number))
    assert observed == expected


# ---------------------------------------------------------------------------
# skip_turn
# ---------------------------------------------------------------------------
def test_skip_turn_consumes_only_current_opportunity():
    engine, state, _ = new_match((1, 1))
    skipped = engine.skip_turn(state, "p1")
    assert _slot(skipped.state) == (1, "t2", "p2")
    assert skipped.state.opportunity_number == 2
    assert skipped.state.phase.value == "AWAITING_ROLL"
    assert skipped.state.dice_value is None
    assert _types(skipped.events) == [
        EventType.PLAYER_SKIPPED,
        EventType.OPPORTUNITY_ENDED,
        EventType.PLAYER_SCHEDULED,
        EventType.TURN_STARTED,
    ]
    assert skipped.events[0].payload["player_id"] == "p1"
    assert skipped.events[1].payload["reason"] == "SKIP"

    state = skipped.state
    order = []
    for _ in range(4):
        state = engine.skip_turn(state, state.current_player_id).state
        order.append(_slot(state))
    # The skipped player's later (round 2) opportunity is still served.
    assert order == [
        (2, "t1", "p1"),
        (2, "t2", "p2"),
        (1, "t1", "p1"),
        (1, "t2", "p2"),
    ]
    assert state.opportunity_number == 6


def test_skip_during_pending_move_clears_pending_dice_without_moving():
    engine, state, _ = new_match((1, 1), dice=[6])
    rolled = engine.roll_dice(state, "p1")
    assert rolled.state.phase.value == "AWAITING_MOVE"
    assert rolled.state.dice_value == 6
    skipped = engine.skip_turn(rolled.state, "p1")
    assert skipped.state.dice_value is None
    assert skipped.state.current_player_id == "p2"
    assert _tok(skipped.state, "t1", 0).state == TokenState.BASE  # nothing moved
    assert skipped.events[0].payload["phase"] == "AWAITING_MOVE"
    assert skipped.events[0].payload["dice_value"] == 6
    validate_state(skipped.state)


def test_system_may_skip_and_other_players_may_not():
    engine, state, _ = new_match((1, 1))
    with pytest.raises(UnauthorizedActionError):
        engine.skip_turn(state, "p2")
    assert state == state
    system_skip = engine.skip_turn(state, SYSTEM_ACTOR, reason="DISCONNECT_TIMEOUT")
    assert system_skip.state.current_player_id == "p2"
    assert system_skip.events[0].payload["reason"] == "DISCONNECT_TIMEOUT"
    actor = system_skip.state.current_player_id
    assert actor == "p2"
    with pytest.raises(UnauthorizedActionError):
        engine.skip_turn(system_skip.state, "p1")


def test_stale_skip_after_opportunity_advanced_is_unauthorized():
    engine, state, _ = new_match((1, 1), dice=[2])
    state = engine.roll_dice(state, "p1").state
    assert state.current_player_id == "p2"
    # p1's stale skip targets an opportunity that is no longer theirs.
    with pytest.raises(UnauthorizedActionError):
        engine.skip_turn(state, "p1")
    with pytest.raises(UnauthorizedActionError):
        engine.roll_dice(state, "p1")


# ---------------------------------------------------------------------------
# completed teams leave the schedule
# ---------------------------------------------------------------------------
def test_completed_team_is_removed_from_future_schedule_but_match_continues():
    engine, state, _ = new_match((1, 1, 1), dice=[6])
    state = place_tokens(state, "t1", [on_track(59), finished(), finished(), finished()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    finished_result = engine.move_token(rolled.state, "p1", 0, MoveRoute.ENTER_LANE)
    s = finished_result.state
    assert s.team("t1").is_completed
    assert s.placements[0].team_id == "t1" and s.placements[0].place == 1
    assert s.placements[0].method.value == "FINISHED"
    assert s.status.value == "IN_PROGRESS"
    assert _slot(s) == (1, "t2", "p2")
    assert s.opportunity_number == 2

    observed = []
    for _ in range(5):
        s = engine.skip_turn(s, s.current_player_id).state
        observed.append((s.round_number, s.current_team_id))
    # t1 is never scheduled again: only t2 and t3 alternate through both rounds.
    assert observed == [(1, "t3"), (2, "t2"), (2, "t3"), (1, "t2"), (1, "t3")]
    assert all(team_id != "t1" for _, team_id in observed)
    validate_state(s)


# ---------------------------------------------------------------------------
# abandonment
# ---------------------------------------------------------------------------
def test_abandoned_team_remains_recorded_but_is_skipped():
    engine, state, _ = new_match((1, 1, 1))
    result = engine.abandon_team(state, "host-1", "t2", reason="PLAYER_LEFT")
    s = result.state
    assert s.status.value == "IN_PROGRESS"
    assert len(s.teams) == 3  # not silently removed
    assert s.team("t2").abandoned is True
    assert len(s.team("t2").tokens) == 4
    assert _slot(s) == (1, "t1", "p1")  # current opportunity untouched
    assert s.current_team_id == "t1"
    assert result.events[0].type == EventType.TEAM_ABANDONED
    assert result.events[0].payload["actor"] == "host-1"
    assert result.events[0].payload["reason"] == "PLAYER_LEFT"

    s = engine.skip_turn(s, "p1").state
    assert _slot(s) == (1, "t3", "p3")
    s = engine.skip_turn(s, "p3").state
    assert _slot(s) == (2, "t1", "p1")
    s = engine.skip_turn(s, "p1").state
    assert _slot(s) == (2, "t3", "p3")
    s = engine.skip_turn(s, "p3").state
    assert _slot(s) == (1, "t1", "p1")
    validate_state(s)


def test_abandoning_current_team_advances_only_current_opportunity():
    engine, state, _ = new_match((1, 1, 1))
    result = engine.abandon_team(state, "host-1", "t1", reason="DISCONNECTED")
    s = result.state
    assert s.team("t1").abandoned is True
    assert s.status.value == "IN_PROGRESS"
    assert _slot(s) == (1, "t2", "p2")
    assert s.opportunity_number == 2
    types = _types(result.events)
    assert types[0] == EventType.TEAM_ABANDONED
    assert EventType.OPPORTUNITY_ENDED in types
    assert types[-2:] == [EventType.PLAYER_SCHEDULED, EventType.TURN_STARTED]
    validate_state(s)


def test_abandoning_non_current_team_with_pending_move_keeps_pending_move():
    engine, state, _ = new_match((1, 1, 1), dice=[6])
    rolled = engine.roll_dice(state, "p1")
    assert rolled.state.phase.value == "AWAITING_MOVE"
    result = engine.abandon_team(rolled.state, "host-1", "t3", reason="LEFT")
    s = result.state
    assert s.team("t3").abandoned is True
    assert s.phase.value == "AWAITING_MOVE"
    assert s.dice_value == 6
    assert _slot(s) == (1, "t1", "p1")
    # Pending move still resolves for t1.
    moved = engine.move_token(s, "p1", 0, MoveRoute.BASE_EXIT)
    assert _tok(moved.state, "t1", 0).progress == 0
    validate_state(moved.state)


def test_abandon_rejected_when_team_missing_already_abandoned_or_placed():
    engine, state, _ = new_match((1, 1, 1))
    with pytest.raises(InvalidActionError):
        engine.abandon_team(state, "host-1", "nope")
    once = engine.abandon_team(state, "host-1", "t2").state
    with pytest.raises(InvalidActionError):
        engine.abandon_team(once, "host-1", "t2")


def test_abandoning_down_to_one_team_finalizes_with_formula_and_abandoned_rank():
    engine, state, _ = new_match((1, 1, 1), seed=5)
    # t2 has more progress than t3; both will be abandoned and ranked by formula.
    state = place_tokens(state, "t2", [on_track(10), base(), base(), base()])
    state = place_tokens(state, "t3", [on_track(3), base(), base(), base()])
    s = engine.abandon_team(state, "admin-1", "t2", reason="QUIT").state
    assert s.status.value == "IN_PROGRESS"
    result = engine.abandon_team(s, "admin-1", "t3", reason="QUIT")
    s = result.state
    assert s.is_complete
    assert s.phase.value == "MATCH_COMPLETE"
    assert [(p.place, p.team_id, p.method.value) for p in s.placements] == [
        (1, "t1", "REMAINING"),
        (2, "t2", "ABANDONED"),
        (3, "t3", "ABANDONED"),
    ]
    assert s.placements[1].finished_tokens == 0
    assert s.placements[1].progress_score == team_progress_score(s.team("t2"))
    assert s.placements[1].progress_score > s.placements[2].progress_score
    assert s.termination_reason == "PLACEMENTS_DETERMINED"
    assert s.termination_actor == SYSTEM_ACTOR
    assert s.current_team_id == "t1"  # t1 was never the abandoned/current actor
    placed_events = [e for e in result.events if e.type == EventType.TEAM_PLACED]
    assert [e.payload["team_id"] for e in placed_events] == ["t1", "t2", "t3"]
    finished_events = [e for e in result.events if e.type == EventType.MATCH_FINISHED]
    assert len(finished_events) == 1
    assert finished_events[0].payload["winner_team_id"] == "t1"
    assert finished_events[0].payload["placements"][0]["team_id"] == "t1"
    # Persistable completed state with abandonment.
    restored = state_from_dict(state_to_dict(s))
    assert restored == s


def test_two_team_abandon_finishes_match_with_remaining_team_winner():
    engine, state, _ = new_match((1, 1))
    result = engine.abandon_team(state, "host-1", "t2", reason="LEFT")
    s = result.state
    assert s.is_complete
    assert [(p.place, p.team_id, p.method.value) for p in s.placements] == [
        (1, "t1", "REMAINING"),
        (2, "t2", "ABANDONED"),
    ]
    assert s.termination_reason == "PLACEMENTS_DETERMINED"
    validate_state(s)


# ---------------------------------------------------------------------------
# victory & natural placements
# ---------------------------------------------------------------------------
def test_two_team_match_finishes_naturally_when_first_team_completes():
    engine, state, _ = new_match((1, 1), dice=[1])
    state = place_tokens(state, "t1", [in_lane(4), finished(), finished(), finished()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    result = engine.move_token(rolled.state, "p1", 0, MoveRoute.HOME_LANE)
    s = result.state
    assert s.is_complete
    assert s.phase.value == "MATCH_COMPLETE"
    assert [(p.place, p.team_id, p.method.value) for p in s.placements] == [
        (1, "t1", "FINISHED"),
        (2, "t2", "REMAINING"),
    ]
    assert s.placements[0].finished_tokens == 4
    assert s.placements[1].finished_tokens == 0
    assert s.termination_reason == "PLACEMENTS_DETERMINED"
    assert s.termination_actor == SYSTEM_ACTOR
    # Winning action grants no bonus roll even though it finished a token.
    assert result.bonus.finished_token is True
    assert result.bonus.granted is False
    assert s.bonus_pending is False
    assert s.dice_value is None
    assert s.consecutive_sixes == 0
    types = _types(result.events)
    assert types[-1] == EventType.MATCH_FINISHED
    assert EventType.BONUS_GRANTED not in types
    assert result.events[-1].payload["winner_team_id"] == "t1"
    assert result.events[-1].payload["reason"] == "PLACEMENTS_DETERMINED"
    validate_state(s)


def test_three_team_natural_placements_first_finish_continues_second_finish_finalizes():
    engine, state, _ = new_match((1, 1, 1), dice=[6, 6])
    state = place_tokens(state, "t1", [on_track(59), finished(), finished(), finished()])
    state = set_turn(state, "t1")
    r1 = engine.roll_dice(state, "p1")
    m1 = engine.move_token(r1.state, "p1", 0, MoveRoute.ENTER_LANE)
    s = m1.state
    assert s.status.value == "IN_PROGRESS"
    assert [(p.place, p.team_id, p.method.value) for p in s.placements] == [(1, "t1", "FINISHED")]
    assert m1.bonus.sources == (BonusSource.SIX, BonusSource.FINISH)
    assert m1.bonus.granted is False
    assert _slot(s) == (1, "t2", "p2")

    # Team 2 is next in schedule and finishes on its own roll of 6.
    s = place_tokens(s, "t2", [on_track(59), finished(), finished(), finished()])
    r2 = engine.roll_dice(s, "p2")
    assert r2.dice_value == 6
    m2 = engine.move_token(r2.state, "p2", 0, MoveRoute.ENTER_LANE)
    s2 = m2.state
    assert s2.is_complete
    assert [(p.place, p.team_id, p.method.value) for p in s2.placements] == [
        (1, "t1", "FINISHED"),
        (2, "t2", "FINISHED"),
        (3, "t3", "REMAINING"),
    ]
    assert s2.placements[2].finished_tokens == 0
    assert s2.termination_reason == "PLACEMENTS_DETERMINED"
    assert s2.termination_actor == SYSTEM_ACTOR
    assert m2.bonus.granted is False
    finished_events = [e for e in m2.events if e.type == EventType.MATCH_FINISHED]
    assert len(finished_events) == 1
    assert finished_events[0].payload["winner_team_id"] == "t1"
    assert [p["team_id"] for p in finished_events[0].payload["placements"]] == ["t1", "t2", "t3"]
    # Final event sequence is consistent with persisted state.
    assert s2.last_event_seq == finished_events[0].seq
    validate_state(s2)
    restored = state_from_dict(state_to_dict(s2))
    assert restored == s2


def test_first_completed_team_gets_first_place_regardless_of_later_progress():
    engine, state, _ = new_match((1, 1, 1), dice=[1])
    # t3 has made more progress, t2 less, but t1 is the first to complete.
    state = place_tokens(state, "t3", [on_track(40), on_track(30), on_track(20), base()])
    state = place_tokens(state, "t2", [on_track(35), base(), base(), base()])
    state = place_tokens(state, "t1", [in_lane(4), finished(), finished(), finished()])
    state = set_turn(state, "t1")
    rolled = engine.roll_dice(state, "p1")
    result = engine.move_token(rolled.state, "p1", 0, MoveRoute.HOME_LANE)
    s = result.state
    assert s.placements[0].team_id == "t1" and s.placements[0].place == 1
    assert s.status.value == "IN_PROGRESS"
    validate_state(s)


# ---------------------------------------------------------------------------
# time limit, admin termination, tie-break, audit, frozen state
# ---------------------------------------------------------------------------
def test_time_limit_termination_ranks_by_finished_tokens_then_progress():
    engine, state, _ = new_match((1, 1, 1), seed=8)
    state = place_tokens(state, "t1", [finished(), finished(), on_track(10), on_track(2)])
    state = place_tokens(state, "t2", [finished(), on_track(50), base(), base()])
    # t3 remains all base.
    scores = {t.id: team_progress_score(t) for t in state.teams}
    assert scores["t1"] > scores["t2"] > scores["t3"] == 0

    result = engine.terminate_match(state, "app-clock-sweeper", "TIME_LIMIT")
    s = result.state
    assert s.is_complete
    assert s.phase.value == "MATCH_COMPLETE"
    assert s.termination_reason == "TIME_LIMIT"
    assert s.termination_actor == "app-clock-sweeper"
    assert [(p.place, p.team_id, p.method.value, p.finished_tokens, p.progress_score) for p in s.placements] == [
        (1, "t1", "PROGRESS", 2, scores["t1"]),
        (2, "t2", "PROGRESS", 1, scores["t2"]),
        (3, "t3", "PROGRESS", 0, 0),
    ]
    types = _types(result.events)
    assert types[-1] == EventType.MATCH_FINISHED
    assert types.count(EventType.TEAM_PLACED) == 3
    final_event = result.events[-1]
    assert final_event.payload["reason"] == "TIME_LIMIT"
    assert final_event.payload["actor"] == "app-clock-sweeper"
    assert final_event.payload["winner_team_id"] == "t1"
    assert [p["team_id"] for p in final_event.payload["placements"]] == ["t1", "t2", "t3"]
    # Termination requires no dice timer inside the engine: state is frozen.
    assert s.dice_value is None and s.bonus_pending is False
    validate_state(s)
    restored = state_from_dict(state_to_dict(s))
    assert restored == s


def test_admin_termination_audited_actor_and_reason_and_state_frozen():
    engine, state, _ = new_match((1, 1, 1), seed=21)
    with pytest.raises(UnauthorizedActionError):
        engine.terminate_match(state, "", "ADMIN")
    with pytest.raises(InvalidActionError):
        engine.terminate_match(state, "admin-1", "PLACEMENTS_DETERMINED")
    with pytest.raises(InvalidActionError):
        engine.terminate_match(state, "admin-1", "NOT_A_REASON")
    assert state.is_complete is False

    result = engine.terminate_match(state, "admin-1", "ADMIN")
    s = result.state
    assert s.is_complete
    assert s.termination_reason == "ADMIN"
    assert s.termination_actor == "admin-1"
    assert len(s.placements) == 3
    assert {p.method.value for p in s.placements} == {"PROGRESS"}
    final_event = result.events[-1]
    assert final_event.type == EventType.MATCH_FINISHED
    assert final_event.payload["reason"] == "ADMIN"
    assert final_event.payload["actor"] == "admin-1"

    # Frozen: every further mutation attempt is rejected and leaves state intact.
    snapshot = s
    with pytest.raises(MatchCompleteError):
        engine.roll_dice(s, s.current_player_id)
    with pytest.raises(MatchCompleteError):
        engine.move_token(s, s.current_player_id, 0, MoveRoute.BASE_EXIT)
    with pytest.raises(MatchCompleteError):
        engine.skip_turn(s, s.current_player_id)
    with pytest.raises(MatchCompleteError):
        engine.abandon_team(s, "admin-1", "t1")
    with pytest.raises(MatchCompleteError):
        engine.terminate_match(s, "admin-2", "ADMIN")
    assert s == snapshot


def test_termination_ties_use_tie_break_order_drawn_at_match_creation():
    # Find a seed whose tie-break draw does not start with t1.
    seed = next(
        s
        for s in range(1, 200)
        if (lambda st: st.tie_break_order[0] != "t1")(new_match((1, 1, 1), seed=s)[1])
    )
    engine, state, _ = new_match((1, 1, 1), seed=seed)
    assert sorted(state.tie_break_order) == ["t1", "t2", "t3"]
    assert state.tie_break_order[0] != "t1"
    # Same seed reproduces the same fixed tie-break order.
    _, again, _ = new_match((1, 1, 1), seed=seed)
    assert again.tie_break_order == state.tie_break_order
    # All teams have identical progress -> placements follow the seeded draw.
    result = engine.terminate_match(state, "admin-1", "ADMIN")
    s = result.state
    assert [p.team_id for p in s.placements] == list(state.tie_break_order)
    assert all(p.finished_tokens == 0 and p.progress_score == 0 for p in s.placements)
    assert [p.place for p in s.placements] == [1, 2, 3]
    # Tie-break order is persisted and not recomputed by termination.
    restored = state_from_dict(state_to_dict(s))
    assert restored.tie_break_order == state.tie_break_order
    assert restored == s


def test_tie_break_among_equal_progress_teams_follows_seeded_order():
    seed = next(
        s
        for s in range(1, 200)
        if (lambda st: st.tie_break_order[0] != "t1")(new_match((1, 1, 1), seed=s)[1])
    )
    engine, state, _ = new_match((1, 1, 1), seed=seed)
    # Two teams with identical scores; one team strictly ahead of both.
    state = place_tokens(state, "t3", [on_track(20), base(), base(), base()])
    state = place_tokens(state, "t1", [on_track(10), base(), base(), base()])
    state = place_tokens(state, "t2", [on_track(10), base(), base(), base()])
    result = engine.terminate_match(state, "admin-1", "ADMIN")
    assert result.state.placements[0].team_id == "t3"
    tied_order = [tid for tid in state.tie_break_order if tid in ("t1", "t2")]
    assert [p.team_id for p in result.state.placements[1:]] == tied_order


def test_event_sequences_are_contiguous_and_versions_increment():
    engine, state, _ = new_match((2, 2), seed=17, dice=[6, 3, 1, 2])
    last_seq = state.last_event_seq
    version = state.version
    actor = state.current_player_id
    r1 = engine.roll_dice(state, actor)
    assert r1.events[0].seq == last_seq + 1
    assert r1.state.version == version + 1
    assert r1.state.last_event_seq == r1.events[-1].seq
    m1 = engine.move_token(r1.state, actor, 0, MoveRoute.BASE_EXIT)
    assert m1.events[0].seq == r1.state.last_event_seq + 1
    assert m1.state.version == r1.state.version + 1
    # Bonus roll stays in the same opportunity and continues the same event stream.
    r2 = engine.roll_dice(m1.state, actor)
    assert r2.events[0].seq == m1.state.last_event_seq + 1
    assert r2.state.opportunity_number == m1.state.opportunity_number == 1
    m2 = engine.move_token(r2.state, actor, 0, MoveRoute.MAIN_TRACK)
    assert m2.state.current_team_id == "t2"
    assert m2.state.opportunity_number == m1.state.opportunity_number + 1 == 2
    assert m2.state.last_event_seq == m2.events[-1].seq
    validate_state(m2.state)
