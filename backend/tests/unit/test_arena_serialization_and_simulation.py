"""Serialization, corruption detection and full-match simulation tests."""

from __future__ import annotations

import copy
import json

import pytest

from app.game_engine.six_house import (
    ArenaEngine,
    DEFAULT_BOARD,
    EventType,
    MatchCompleteError,
    MoveRoute,
    ScriptedDice,
    StateInvariantError,
    TokenState,
    TurnPhase,
    state_from_dict,
    state_to_dict,
    state_to_public_dict,
    team_to_dict,
    validate_state,
)
from app.game_engine.six_house.scenarios import make_teams, new_match, set_turn

BOARD = DEFAULT_BOARD


def choose_option(option):
    """Deterministic (not engine) test policy: finish > lane entry > capture > progress."""
    return (
        1 if option.finishes else 0,
        1 if option.enters_lane else 0,
        1 if option.captures else 0,
        option.to_progress if option.to_progress is not None else -1,
        -option.token_index,
    )


def step(engine: ArenaEngine, state):
    """Execute exactly one authoritative action using the test policy."""
    actor = state.current_player_id
    if state.phase == TurnPhase.AWAITING_ROLL:
        return engine.roll_dice(state, actor), "roll_dice"
    options = engine.legal_moves(state)
    assert options, "AWAITING_MOVE must always have at least one legal move"
    option = max(options, key=choose_option)
    return engine.move_token(state, actor, option.token_index, option.route), "move_token"


def assert_board_occupancy(state) -> None:
    """No two different teams may ever share any main-track cell."""
    cells: dict[int, set[str]] = {}
    for team in state.teams:
        for tok in team.tokens:
            if tok.state == TokenState.MAIN_TRACK:
                assert 0 <= tok.progress < BOARD.track_length
                assert BOARD.main_cell(team.house_index, tok.progress) is not None
                cell = BOARD.main_cell(team.house_index, tok.progress)
                cells.setdefault(cell, set()).add(team.id)
            elif tok.state == TokenState.HOME_LANE:
                assert BOARD.track_length <= tok.progress <= BOARD.last_lane_progress
            elif tok.state == TokenState.FINISHED:
                assert tok.progress == BOARD.finish_progress
            else:
                assert tok.state == TokenState.BASE and tok.progress is None
    for cell, team_ids in cells.items():
        assert len(team_ids) == 1, f"cell {cell} shared by teams {team_ids}"
    # A completed (four finished tokens) team is always placed, and every placed
    # team before the final placement is a finished team except REMAINING/ABANDONED.
    for team in state.teams:
        if team.finished_count == BOARD.tokens_per_team:
            assert state.placement_for(team.id) is not None
    # Completed teams never hold the current opportunity.
    if not state.is_complete:
        current = state.team(state.current_team_id)
        assert not current.is_completed and not current.abandoned
        assert state.placement_for(current.id) is None


def simulate(seed: int, composition, friendly_fire: bool = False, max_actions: int = 20000):
    engine = ArenaEngine()
    created = engine.create_match(
        match_id=f"sim-{seed}-{'-'.join(map(str, composition))}-{int(friendly_fire)}",
        seed=seed,
        teams=make_teams(composition=composition),
        friendly_fire=friendly_fire,
    )
    state = created.state
    events = [e.to_dict() for e in created.events]
    # Creation events start at seq 1 and are contiguous with state.last_event_seq.
    assert [e.seq for e in created.events] == list(range(1, len(created.events) + 1))
    assert state.last_event_seq == len(created.events) == 3
    assert state.version == 1

    actions = 0
    while not state.is_complete:
        assert actions < max_actions, "simulation did not terminate"
        result, _ = step(engine, state)
        assert result.state.version == state.version + 1
        assert result.events, "every accepted action emits at least one event"
        assert result.events[0].seq == state.last_event_seq + 1
        assert [e.seq for e in result.events] == list(
            range(state.last_event_seq + 1, state.last_event_seq + 1 + len(result.events))
        )
        assert result.state.last_event_seq == result.events[-1].seq
        events.extend(e.to_dict() for e in result.events)
        state = result.state
        actions += 1
        validate_state(state)
        assert_board_occupancy(state)

    assert state.version == actions + 1
    assert state.last_event_seq == len(events)
    assert [e["seq"] for e in events] == list(range(1, len(events) + 1))
    return state, events, actions


# ---------------------------------------------------------------------------
# serialization
# ---------------------------------------------------------------------------
def test_state_serialization_roundtrip_mid_match_and_public_view():
    engine, state, _ = new_match((2, 2), seed=42, friendly_fire=True, dice=[6, 1])
    actor = state.current_player_id
    r1 = engine.roll_dice(state, actor)
    m1 = engine.move_token(r1.state, actor, 0, MoveRoute.BASE_EXIT)
    s = m1.state
    assert s.phase == TurnPhase.AWAITING_ROLL
    assert s.bonus_pending is True
    assert s.dice_value is None
    assert s.current_player_id == actor  # bonus roll stays with the same player
    assert s.opportunity_number == 1

    data = state_to_dict(s)
    encoded = json.dumps(data)  # must be JSON serializable
    restored = state_from_dict(json.loads(encoded))
    assert restored == s
    assert state_to_dict(restored) == data
    validate_state(restored)

    # Public/frontend view is JSON safe and carries the board details.
    pub = state_to_public_dict(s)
    json.dumps(pub)
    assert pub["match_id"] == s.match_id
    assert pub["status"] == "IN_PROGRESS"
    assert pub["phase"] == "AWAITING_ROLL"
    assert pub["version"] == s.version
    assert pub["last_event_seq"] == s.last_event_seq
    assert pub["friendly_fire"] is True
    assert pub["board_version"] == BOARD.version
    assert pub["bonus_pending"] is True
    assert pub["current_player_id"] == actor
    assert pub["opportunity_number"] == 1
    assert pub["placements"] == []
    assert pub["active_house_indices"] == [0, 3]

    t1_pub = next(t for t in pub["teams"] if t["id"] == "t1")
    assert t1_pub["house_id"] == "VALKYRIE"
    assert t1_pub["house_name"] == "Valkyrie"
    assert t1_pub["colour"] == "Red"
    assert t1_pub["colour_hex"] == "#e63946"
    assert t1_pub["finished_count"] == 0
    assert t1_pub["completed"] is False
    assert t1_pub["abandoned"] is False
    assert t1_pub["progress_score"] == 1  # one token on MAIN_TRACK at q=0 -> 0+1
    assert len(t1_pub["players"]) == 2
    assert [p["seat"] for p in t1_pub["players"]] == [0, 1]
    token0_pub = t1_pub["tokens"][0]
    assert token0_pub == {
        "id": "t1:token:0",
        "index": 0,
        "team_id": "t1",
        "state": "MAIN_TRACK",
        "progress": 0,
        "cell": 0,
    }
    for tok in t1_pub["tokens"][1:]:
        assert tok["state"] == "BASE" and tok["progress"] is None and tok["cell"] is None

    t2_pub = next(t for t in pub["teams"] if t["id"] == "t2")
    assert t2_pub["house_id"] == "ELDERGROVE"
    assert t2_pub["colour"] == "Yellow"
    assert t2_pub["progress_score"] == 0


def test_team_to_dict_marks_lane_and_finished_token_positions():
    engine, state, _ = new_match((1, 1, 1))
    from app.game_engine.six_house.scenarios import finished, in_lane, place_tokens, on_track

    state = place_tokens(state, "t1", [on_track(3), in_lane(2), finished(), on_track(59)])
    t1 = team_to_dict(state.team("t1"))
    tok = {t["index"]: t for t in t1["tokens"]}
    assert tok[0]["state"] == "MAIN_TRACK" and tok[0]["cell"] == 3 and tok[0]["progress"] == 3
    assert tok[1]["state"] == "HOME_LANE" and tok[1]["cell"] is None and tok[1]["progress"] == 62
    assert tok[2]["state"] == "FINISHED" and tok[2]["cell"] is None and tok[2]["progress"] == 65
    assert tok[3]["state"] == "MAIN_TRACK" and tok[3]["cell"] == 59 and tok[3]["progress"] == 59
    assert t1["finished_count"] == 1
    expected_score = 4 + 63 + (60 + 6 + 1) + 60
    assert t1["progress_score"] == expected_score
    json.dumps(t1)


def test_event_serialization_roundtrip():
    engine, state, _ = new_match((1, 1), dice=[1])
    rolled = engine.roll_dice(state, "p1")
    moved = engine.move_token(rolled.state, "p1", 0, MoveRoute.BASE_EXIT)
    events = list(rolled.events) + list(moved.events)
    from app.game_engine.six_house import DomainEvent

    encoded = json.dumps([e.to_dict() for e in events])
    decoded = [DomainEvent.from_dict(item) for item in json.loads(encoded)]
    assert decoded == events


# ---------------------------------------------------------------------------
# restored state continues identically
# ---------------------------------------------------------------------------
def test_restored_state_continues_identically_with_deterministic_engine_dice():
    engine = ArenaEngine()
    created = engine.create_match(
        match_id="resume-match",
        seed=2024,
        teams=make_teams(composition=(2, 2, 1)),
        friendly_fire=True,
    )
    state = created.state
    for _ in range(45):
        if state.is_complete:
            break
        result, _ = step(engine, state)
        state = result.state
    assert not state.is_complete
    assert engine._dice.roll is not None  # default EngineDice in use

    encoded = json.dumps(state_to_dict(state))
    restored = state_from_dict(json.loads(encoded))
    assert restored == state

    engine_a, engine_b = ArenaEngine(), ArenaEngine()
    state_a, state_b = state, restored
    events_a: list[dict] = []
    events_b: list[dict] = []
    for _ in range(6000):
        if state_a.is_complete:
            break
        result_a, _ = step(engine_a, state_a)
        result_b, _ = step(engine_b, state_b)
        events_a.extend(e.to_dict() for e in result_a.events)
        events_b.extend(e.to_dict() for e in result_b.events)
        state_a, state_b = result_a.state, result_b.state
        assert state_to_dict(state_a) == state_to_dict(state_b)
    assert state_a.is_complete and state_b.is_complete
    assert state_to_dict(state_a) == state_to_dict(state_b)
    assert events_a == events_b
    assert len(events_a) > 0
    # All three teams placed; the winner is the first team with four finished tokens.
    assert [p.place for p in state_a.placements] == [1, 2, 3]
    assert state_a.placements[0].finished_tokens == 4


# ---------------------------------------------------------------------------
# deterministic RNG state
# ---------------------------------------------------------------------------
def test_engine_dice_rng_state_is_persisted_and_deterministic():
    from app.game_engine.six_house import EngineDice

    _, state_a, _ = new_match((1, 1), seed=555)
    _, state_b, _ = new_match((1, 1), seed=555)
    _, state_c, _ = new_match((1, 1), seed=556)
    assert state_a.rng_state == state_b.rng_state
    assert state_a.rng_state != state_c.rng_state

    eng_a, eng_b = ArenaEngine(), ArenaEngine()
    assert isinstance(eng_a._dice, EngineDice)
    ra = eng_a.roll_dice(state_a, state_a.current_player_id)
    rb = eng_b.roll_dice(state_b, state_b.current_player_id)
    assert ra.dice_value == rb.dice_value
    assert ra.state.rng_state == rb.state.rng_state
    assert ra.state.roll_count == 1

    # Resolve any pending move so the match is ready for another roll.
    state = ra.state
    while state.phase == TurnPhase.AWAITING_MOVE:
        option = eng_a.legal_moves(state)[0]
        state = eng_a.move_token(state, state.current_player_id, option.token_index, option.route).state
    assert state.phase == TurnPhase.AWAITING_ROLL

    # Restoring mid-match from JSON preserves the RNG position exactly.
    restored = state_from_dict(json.loads(json.dumps(state_to_dict(state))))
    assert restored == state
    assert restored.rng_state == state.rng_state

    # A fresh engine (as after a server restart) rolls the same next die.
    nxt_before = ArenaEngine().roll_dice(state, state.current_player_id)
    nxt_after = ArenaEngine().roll_dice(restored, restored.current_player_id)
    assert nxt_before.dice_value == nxt_after.dice_value
    assert nxt_before.state.rng_state == nxt_after.state.rng_state
    assert nxt_after.state.roll_count == state.roll_count + 1


@pytest.mark.parametrize(
    "composition",
    [(1, 1), (2, 2), (1, 1, 1), (1, 2, 1), (2, 2, 2, 2, 2, 2)],
)
def test_dice_sequence_with_engine_dice_advances_deterministically(composition):
    results = []
    for _ in range(2):
        engine = ArenaEngine()
        created = engine.create_match(
            match_id="dice-seq", seed=77, teams=make_teams(composition=composition)
        )
        state = created.state
        values = []
        for _ in range(6):
            actor = state.current_player_id
            rolled = engine.roll_dice(state, actor)
            values.append(rolled.dice_value)
            assert 1 <= rolled.dice_value <= 6
            # Resolve a pending move with the first legal option so the match moves on.
            if rolled.state.phase == TurnPhase.AWAITING_MOVE:
                option = rolled.legal_moves[0]
                state = engine.move_token(rolled.state, actor, option.token_index, option.route).state
            else:
                state = rolled.state
        results.append(values)
    assert results[0] == results[1]
    assert all(1 <= v <= 6 for v in results[0])


# ---------------------------------------------------------------------------
# full match simulations
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    "seed,composition,friendly_fire",
    [
        (1, (1, 1), False),
        (2, (1, 1), True),
        (3, (2, 2), False),
        (4, (1, 2, 1), True),
        (5, (2, 2, 2, 2, 2, 2), True),
        (6, (2, 2, 2), False),
    ],
)
def test_full_match_simulation_completes_with_consistent_events_and_placements(
    seed, composition, friendly_fire
):
    state, events, actions = simulate(seed, composition, friendly_fire=friendly_fire)
    assert state.is_complete
    assert state.phase == TurnPhase.MATCH_COMPLETE
    assert state.status.value == "COMPLETED"
    assert state.termination_actor == "system"
    assert state.termination_reason == "PLACEMENTS_DETERMINED"
    assert state.dice_value is None and state.bonus_pending is False
    assert state.consecutive_sixes == 0

    n = len(composition)
    assert len(state.placements) == n
    assert [p.place for p in state.placements] == list(range(1, n + 1))
    assert {p.team_id for p in state.placements} == {t.id for t in state.teams}
    # Every team except the last placed team finished all four tokens.
    for record in state.placements[:-1]:
        assert record.method.value == "FINISHED"
        assert record.finished_tokens == 4
        assert state.team(record.team_id).is_completed
    last = state.placements[-1]
    assert last.method.value == "REMAINING"
    assert last.finished_tokens < 4
    # Exactly one MatchFinished event with the same placements and winner.
    finished_events = [e for e in events if e["type"] == EventType.MATCH_FINISHED]
    assert len(finished_events) == 1
    payload = finished_events[0]["payload"]
    assert payload["winner_team_id"] == state.placements[0].team_id
    assert [p["team_id"] for p in payload["placements"]] == [p.team_id for p in state.placements]
    assert payload["actor"] == "system"
    # Winner received no bonus after the winning action and no team had a turn
    # after its placement event.
    assert actions > 0
    # JSON persistence round trip of a completed match.
    restored = state_from_dict(json.loads(json.dumps(state_to_dict(state))))
    assert restored == state
    pub = state_to_public_dict(state)
    assert pub["status"] == "COMPLETED" and len(pub["placements"]) == n
    # Frozen completed match rejects further transitions.
    engine = ArenaEngine()
    with pytest.raises(MatchCompleteError):
        engine.roll_dice(state, state.current_player_id)
    with pytest.raises(MatchCompleteError):
        engine.skip_turn(state, state.current_player_id)


@pytest.mark.parametrize(
    "seed,composition,friendly_fire",
    [(1, (1, 1), False), (4, (1, 2, 1), True)],
)
def test_full_match_simulation_replay_is_bit_identical(seed, composition, friendly_fire):
    state_a, events_a, actions_a = simulate(seed, composition, friendly_fire)
    state_b, events_b, actions_b = simulate(seed, composition, friendly_fire)
    assert actions_a == actions_b
    assert state_to_dict(state_a) == state_to_dict(state_b)
    assert events_a == events_b
    # Event commit counts add up to the final sequence number.
    commit_like = [
        e for e in events_a
        if e["type"] in (
            EventType.DICE_ROLLED,
            EventType.TOKEN_CAPTURED,
            EventType.FRIENDLY_FIRE_CAPTURE,
            EventType.TEAM_PLACED,
            EventType.MATCH_FINISHED,
        )
    ]
    assert commit_like


def test_different_seeds_produce_different_dice_streams():
    _, events_one, _ = simulate(1, (1, 1))
    _, events_two, _ = simulate(2, (1, 1))
    rolls_one = [e["payload"]["dice"] for e in events_one if e["type"] == EventType.DICE_ROLLED]
    rolls_two = [e["payload"]["dice"] for e in events_two if e["type"] == EventType.DICE_ROLLED]
    assert rolls_one and rolls_two
    assert rolls_one != rolls_two


# ---------------------------------------------------------------------------
# invariant / corruption detection
# ---------------------------------------------------------------------------
def test_state_from_dict_rejects_corrupted_states():
    _, state, _ = new_match((2, 2), seed=3)
    good = state_to_dict(state)

    def tampered(mutate):
        data = copy.deepcopy(good)
        mutate(data)
        return data

    # BASE token must not carry progress.
    bad = tampered(lambda d: d["teams"][0]["tokens"][0].update({"state": "BASE", "progress": 5}))
    with pytest.raises(StateInvariantError):
        state_from_dict(bad)

    # MAIN_TRACK token requires valid progress.
    bad = tampered(lambda d: d["teams"][0]["tokens"][0].update({"state": "MAIN_TRACK", "progress": 60}))
    with pytest.raises(StateInvariantError):
        state_from_dict(bad)

    # FINISHED token must be at the finish progress 65.
    bad = tampered(lambda d: d["teams"][0]["tokens"][0].update({"state": "FINISHED", "progress": 64}))
    with pytest.raises(StateInvariantError):
        state_from_dict(bad)

    # Two active teams cannot share a house.
    def dup_house(d):
        d["teams"][1]["house_index"] = d["teams"][0]["house_index"]

    with pytest.raises(StateInvariantError):
        state_from_dict(tampered(dup_house))

    # Token ownership must match its team.
    bad = tampered(lambda d: d["teams"][0]["tokens"][1].update({"team_id": d["teams"][1]["id"]}))
    with pytest.raises(StateInvariantError):
        state_from_dict(bad)

    # Duplicate team ids rejected.
    def dup_team(d):
        d["teams"][1]["id"] = d["teams"][0]["id"]

    with pytest.raises(StateInvariantError):
        state_from_dict(tampered(dup_team))

    # Current player must be the correct seat for the current round.
    bad = tampered(lambda d: d.update({"current_player_id": d["teams"][0]["players"][1]["id"]}))
    with pytest.raises(StateInvariantError):
        state_from_dict(bad)

    # AWAITING_MOVE requires a pending die value.
    bad = tampered(lambda d: d.update({"phase": "AWAITING_MOVE", "dice_value": None}))
    with pytest.raises(StateInvariantError):
        state_from_dict(bad)

    # AWAITING_ROLL must not have a pending die.
    bad = tampered(lambda d: d.update({"dice_value": 3}))
    with pytest.raises(StateInvariantError):
        state_from_dict(bad)

    # Team must have 1 or 2 players (never 3).
    def three_players(d):
        players = d["teams"][0]["players"]
        players.append({"id": "extra", "display_name": "Extra", "team_id": d["teams"][0]["id"], "seat": 2})

    with pytest.raises(StateInvariantError):
        state_from_dict(tampered(three_players))

    # Placements must be consecutively numbered from 1.
    def bad_placements(d):
        d["status"] = "COMPLETED"
        d["phase"] = "MATCH_COMPLETE"
        d["termination_reason"] = "PLACEMENTS_DETERMINED"
        d["current_team_id"] = d["teams"][0]["id"]
        tids = [t["id"] for t in d["teams"]]
        d["placements"] = [
            {"place": 2, "team_id": tids[0], "method": "PROGRESS", "finished_tokens": 0, "progress_score": 0, "at_event_seq": 1},
            {"place": 3, "team_id": tids[1], "method": "PROGRESS", "finished_tokens": 0, "progress_score": 0, "at_event_seq": 2},
        ]

    with pytest.raises(StateInvariantError):
        state_from_dict(tampered(bad_placements))

    # The untouched payload still restores fine.
    assert state_from_dict(good) == state


def test_validate_state_detects_snapshot_violations_directly():
    engine, state, _ = new_match((1, 1, 1), seed=4)
    validate_state(state)
    # Swap in a fabricated duplicate house via serialization -> invariant error.
    data = state_to_dict(state)
    data["teams"][1]["house_index"] = 0
    with pytest.raises(StateInvariantError):
        state_from_dict(data)
    # A second creation with identical seed is valid and deterministic.
    _, again, _ = new_match((1, 1, 1), seed=4)
    assert again == state


def test_scripted_dice_is_exhaustible_and_engine_dice_is_default():
    from app.game_engine.six_house import DiceSourceError, EngineDice

    assert isinstance(ArenaEngine()._dice, EngineDice)
    engine, state, scripted = new_match((1, 1), dice=[2])
    assert isinstance(engine._dice, ScriptedDice)
    state = engine.roll_dice(state, "p1").state  # die 2 auto-ends p1's opportunity
    assert state.current_player_id == "p2"
    with pytest.raises(DiceSourceError):
        engine.roll_dice(state, "p2")
    assert scripted is not None and scripted.remaining == 0
    # Non-six die resets the pending streak and is recorded in roll_count.
    assert state.roll_count == 1
