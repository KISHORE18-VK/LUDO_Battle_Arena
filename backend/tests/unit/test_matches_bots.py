"""AI bot seats in private rooms: setup, host add-bot, auto-play, presence."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest
from pydantic import ValidationError

from app.game_engine.six_house import (
    ArenaEngine,
    EngineDice,
    ScriptedDice,
    state_from_dict,
    state_to_dict,
)
from app.game_engine.six_house.scenarios import set_turn
from app.modules.matches import (
    InMemoryMatchRepository,
    MatchConflictError,
    MatchForbiddenError,
    MatchService,
    MatchValidationError,
)
from app.modules.matches.schemas import CreateMatchRequest, SeatSpec

T0 = datetime(2026, 12, 25, 12, 0, 0, tzinfo=timezone.utc)


def make_service(
    dice=None,
    *,
    seed=12345,
    bot_roll_delay_seconds=0.0,
    bot_move_delay_seconds=0.0,
):
    repo = InMemoryMatchRepository()
    engine = ArenaEngine(dice=ScriptedDice(dice) if dice is not None else EngineDice())
    service = MatchService(
        repo,
        engine=engine,
        clock=lambda: T0,
        seed_factory=lambda: seed,
        bot_roll_delay_seconds=bot_roll_delay_seconds,
        bot_move_delay_seconds=bot_move_delay_seconds,
    )
    return service, repo


def host_vs_bot_request():
    return CreateMatchRequest(
        teams=[
            {"house": "VALKYRIE", "players": [{}]},
            {
                "house": "DRAKONIS",
                "players": [{"is_bot": True, "display_name": "Robby"}],
            },
        ]
    )


async def create_host_vs_bot(dice=None, **service_kwargs):
    service, repo = make_service(dice=dice, **service_kwargs)
    room = await service.create_room("alice", host_vs_bot_request())
    match_id = room["match_id"]
    bot_id = room["teams"][1]["seats"][0]["player_id"]
    return service, repo, match_id, bot_id, room


def test_seat_spec_bot_cannot_claim_a_human_player_id():
    SeatSpec(is_bot=True, display_name="AI Bot")
    with pytest.raises(ValidationError):
        SeatSpec(is_bot=True, player_id="alice")


async def test_create_room_reserves_bot_seats_with_generated_ids_and_lobby_view():
    service, repo, match_id, bot_id, room = await create_host_vs_bot()

    assert bot_id.startswith("bot_")
    bot_seat = room["teams"][1]["seats"][0]
    assert bot_seat["filled"] is True
    assert bot_seat["is_bot"] is True
    assert bot_seat["display_name"] == "Robby"
    assert room["teams"][1]["players"][0]["player_id"] == bot_id
    assert room["teams"][1]["players"][0]["is_bot"] is True
    bot_player = next(p for p in room["players"] if p["player_id"] == bot_id)
    assert bot_player["is_bot"] is True
    # The host still takes the first open seat, not the bot seat.
    assert room["teams"][0]["players"][0]["player_id"] == "alice"
    assert room["teams"][0]["seats"][0]["is_bot"] is False

    doc = await repo.get_match(match_id)
    assert doc["player_ids"] == ["alice", bot_id]
    assert doc["bot_player_ids"] == [bot_id]
    audit = await repo.list_audit(match_id)
    assert [a["action"] for a in audit] == ["ROOM_CREATED"]


async def test_add_bot_host_only_manual_seat_selection_duo_and_audit():
    service, repo = make_service()
    room = await service.create_room(
        "alice",
        CreateMatchRequest(
            teams=[
                {"house": "VALKYRIE", "players": [{}, {}]},
                {"house": "DRAKONIS", "players": [{}, {}]},
            ]
        ),
    )
    match_id = room["match_id"]

    with pytest.raises(MatchForbiddenError) as exc:
        await service.add_bot("bob", match_id, team_id="team_2", seat_index=0)
    assert exc.value.code == "HOST_ONLY"

    with pytest.raises(MatchValidationError) as exc:
        await service.add_bot("alice", match_id, seat_index=0)
    assert exc.value.code == "TEAM_REQUIRED"

    with pytest.raises(MatchValidationError) as exc:
        await service.add_bot("alice", match_id, team_id="team_x", seat_index=0)
    assert exc.value.code == "UNKNOWN_TEAM"

    first = await service.add_bot(
        "alice", match_id, team_id="team_2", seat_index=0, display_name="Bot One"
    )
    team2 = next(t for t in first["teams"] if t["id"] == "team_2")
    seat0 = next(s for s in team2["seats"] if s["seat"] == 0)
    assert seat0["filled"] is True
    assert seat0["is_bot"] is True
    assert seat0["display_name"] == "Bot One"
    assert seat0["player_id"].startswith("bot_")
    assert next(p for p in first["players"] if p["player_id"] == seat0["player_id"])[
        "is_bot"
    ] is True

    # Fill the partner seat of the same duo house with a second AI (solo/duo support).
    second = await service.add_bot("alice", match_id, team_id="team_2", seat_index=1)
    team2 = next(t for t in second["teams"] if t["id"] == "team_2")
    seat1 = next(s for s in team2["seats"] if s["seat"] == 1)
    assert seat1["is_bot"] is True
    assert seat1["display_name"] == "AI Bot 2"
    assert len(team2["players"]) == 2
    assert all(p["is_bot"] for p in team2["players"])

    with pytest.raises(MatchConflictError) as exc:
        await service.add_bot("alice", match_id, team_id="team_2", seat_index=0)
    assert exc.value.code == "SEAT_UNAVAILABLE"

    # A team can be filled without specifying a seat: remaining open seat is used.
    third = await service.add_bot("alice", match_id, team_id="team_1")
    team1 = next(t for t in third["teams"] if t["id"] == "team_1")
    assert sorted(p["player_id"] for p in team1["players"])[0] == "alice"
    assert sum(1 for s in team1["seats"] if s["is_bot"]) == 1
    assert len(third["players"]) == 4

    with pytest.raises(MatchConflictError) as exc:
        await service.add_bot("alice", match_id)
    assert exc.value.code == "ROOM_FULL"

    doc = await repo.get_match(match_id)
    assert len(doc["bot_player_ids"]) == 3
    assert len(doc["player_ids"]) == 4
    audit = await repo.list_audit(match_id)
    assert [a["action"] for a in audit].count("BOT_ADDED") == 3
    bot_seats = [s for t in doc["teams"] for s in t["seats"] if s.get("is_bot")]
    assert len(bot_seats) == 3

    started = await service.start_match("alice", match_id)
    assert started["status"] == "IN_PROGRESS"
    for team in started["state"]["teams"]:
        assert all("is_bot" in player for player in team["players"])
        for player in team["players"]:
            assert player["is_bot"] == (player["id"].startswith("bot_"))
    # AI turns run in a paced background task; let it settle before teardown.
    await service.wait_for_bots(match_id)
    with pytest.raises(MatchConflictError) as exc:
        await service.add_bot("alice", match_id)
    assert exc.value.code == "ROOM_NOT_IN_LOBBY"


async def test_random_assignment_add_bot_is_host_only_unaddressed_and_ignores_selection():
    service, repo = make_service()
    room = await service.create_room(
        "host",
        CreateMatchRequest(
            assignment_mode="RANDOM",
            teams=[{"players": [{}, {}]}, {"players": [{}]}],
        ),
    )
    match_id = room["match_id"]

    with pytest.raises(MatchValidationError) as exc:
        await service.add_bot("host", match_id, team_id="team_1", seat_index=0)
    assert exc.value.code == "RANDOM_ASSIGNMENT_LOCKED"

    # 3 total seats: host occupies one, two bots fill the remaining open seats.
    await service.add_bot("host", match_id)
    final = await service.add_bot("host", match_id)
    seats = [seat for team in final["teams"] for seat in team["seats"]]
    assert len(seats) == 3
    assert all(seat["filled"] for seat in seats)
    assert sum(1 for seat in seats if seat["is_bot"]) == 2
    assert sum(1 for seat in seats if seat["player_id"] == "host") == 1

    with pytest.raises(MatchConflictError) as exc:
        await service.add_bot("host", match_id)
    assert exc.value.code == "ROOM_FULL"


async def test_host_action_triggers_bot_auto_play_with_bonus_and_presence():
    service, repo, match_id, bot_id, _ = await create_host_vs_bot(dice=[2, 6, 2])

    started = await service.start_match("alice", match_id)
    assert started["state"]["current_player_id"] == "alice"
    assert started["presence"][bot_id]["online"] is True
    assert started["presence"][bot_id]["offline_since"] is None
    assert started["presence"][bot_id]["reconnect_deadline"] is None
    team2 = next(t for t in started["state"]["teams"] if t["id"] == "team_2")
    assert team2["players"][0]["is_bot"] is True
    bot_player = next(p for p in started["players"] if p["player_id"] == bot_id)
    assert bot_player["is_bot"] is True

    # Host rolls 2 from all-base: no legal move, so the turn passes to the bot.
    # The host action response ends at the bot's turn (no synchronous bot dump);
    # the background runner then rolls 6 (exits base), takes its SIX bonus roll
    # of 2, advances, and hands the turn back to the host.
    rolled = await service.roll_dice(match_id, "alice", "human-roll-1")
    pending_state = rolled["match"]["state"]
    assert pending_state["current_player_id"] == bot_id
    assert rolled["match"]["state_version"] == 2
    pending_bot_team = next(t for t in pending_state["teams"] if t["id"] == "team_2")
    assert pending_bot_team["tokens"][0]["state"] == "BASE"

    await service.wait_for_bots(match_id)
    view = await service.get_match(match_id, "alice")
    state = view["state"]
    assert state["current_player_id"] == "alice"
    assert state["round_number"] == 2
    assert state["roll_count"] == 3
    bot_team = next(t for t in state["teams"] if t["id"] == "team_2")
    assert bot_team["tokens"][0]["state"] == "MAIN_TRACK"
    assert bot_team["tokens"][0]["progress"] == 2
    assert bot_team["players"][0]["is_bot"] is True

    # Bots are always presence-online and cannot be marked offline.
    await service.mark_offline(match_id, bot_id)
    doc = await repo.get_match(match_id)
    assert bot_id not in (doc.get("offline_since") or {})
    assert view["presence"][bot_id]["online"] is True
    assert service._active_player_ids(doc) == ["alice"]


async def test_add_bot_respects_privacy_for_non_participants():
    service, _repo, match_id, bot_id, _ = await create_host_vs_bot()
    with pytest.raises(MatchForbiddenError):
        await service.get_match(match_id, "mallory")
    view = await service.get_match(match_id, "alice")
    assert next(p for p in view["players"] if p["player_id"] == bot_id)["is_bot"] is True


async def test_sweep_reconciles_a_pending_bot_turn_even_without_a_human_action():
    service, repo, match_id, bot_id, _ = await create_host_vs_bot(dice=[4])
    await service.start_match("alice", match_id)

    doc = await repo.get_match(match_id)
    state = state_from_dict(doc["state"])
    state = set_turn(state, "team_2")
    assert state.current_player_id == bot_id
    updated = await repo.update_match(
        match_id,
        doc["revision"],
        {"state": state_to_dict(state), "state_version": state.version},
    )
    assert updated

    await service.sweep()
    await service.wait_for_bots(match_id)

    fresh = await repo.get_match(match_id)
    new_state = state_from_dict(fresh["state"])
    # Bot rolled 4 with all tokens in base: no legal move, turn returned to host.
    assert new_state.roll_count == 1
    assert new_state.current_player_id == "alice"
    assert fresh["status"] == "IN_PROGRESS"


async def test_online_bot_turn_commits_one_animated_step_per_update():
    service, _repo, match_id, _bot_id, _ = await create_host_vs_bot(dice=[2, 6, 2])
    updates: list[tuple[int, str | None, list[str]]] = []

    async def listener(mid, doc, events, _cause):
        if mid != match_id:
            return
        updates.append(
            (
                int(doc["state_version"]),
                (doc.get("state") or {}).get("current_player_id"),
                [event["type"] for event in events],
            )
        )

    service.add_listener(listener)
    await service.start_match("alice", match_id)
    await service.wait_for_bots(match_id)
    updates.clear()

    rolled = await service.roll_dice(match_id, "alice", "human-roll-paced")
    state = rolled["match"]["state"]
    assert state["current_player_id"].startswith("bot_")
    assert state["teams"][1]["tokens"][0]["state"] == "BASE"
    assert updates[-1][0] == rolled["match"]["state_version"]

    await service.wait_for_bots(match_id)

    versions = [entry[0] for entry in updates]
    assert len(versions) >= 5
    # Every realtime update advances exactly one state version so the online
    # dice roll and coin movement animations are not suppressed as jumps.
    assert all(b == a + 1 for a, b in zip(versions, versions[1:]))

    # Roll and movement events arrive in separate single-step updates, just
    # like local pass-and-play where the bot rolls then waits before moving.
    roll_updates = [i for i, entry in enumerate(updates) if "DiceRolled" in entry[2]]
    move_updates = [
        i
        for i, entry in enumerate(updates)
        if any(
            name in entry[2]
            for name in ("TokenMoved", "TokenExitedBase", "TokenEnteredHomeLane")
        )
    ]
    assert roll_updates
    assert move_updates
    assert set(roll_updates).isdisjoint(move_updates)

    final_view = await service.get_match(match_id, "alice")
    assert final_view["state"]["current_player_id"] == "alice"


def test_bot_pacing_delays_mirror_local_pass_and_play():
    service, _ = make_service(bot_roll_delay_seconds=1.6, bot_move_delay_seconds=2.8)
    assert service._bot_decision_delay({"state": {"phase": "AWAITING_ROLL"}}) == 1.6
    assert service._bot_decision_delay({"state": {"phase": "AWAITING_MOVE"}}) == 2.8
    zero, _ = make_service()
    assert zero._bot_decision_delay({"state": {"phase": "AWAITING_ROLL"}}) == 0.0
    assert zero._bot_decision_delay({"state": {"phase": "AWAITING_MOVE"}}) == 0.0
