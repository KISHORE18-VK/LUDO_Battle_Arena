"""Phase 6 match service tests (in-memory repository, deterministic clocks)."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

import pytest

from app.game_engine.six_house import (
    DEFAULT_BOARD,
    ArenaEngine,
    EngineDice,
    ScriptedDice,
    TokenState,
    balanced_house_ids,
    state_to_dict,
)
from app.game_engine.six_house.scenarios import new_match, on_track, place_tokens
from app.game_engine.six_house.serialization import state_from_dict
from app.modules.matches import (
    InMemoryMatchRepository,
    MatchConflictError,
    MatchForbiddenError,
    MatchNotFoundError,
    MatchService,
    MatchValidationError,
)
from app.modules.matches.schemas import CreateMatchRequest, EnqueueRequest
from app.core.config import settings

T0 = datetime(2026, 12, 25, 12, 0, 0, tzinfo=timezone.utc)


def make_service(dice=None, *, seed=12345, now=T0, repo=None):
    repo = repo or InMemoryMatchRepository()
    engine = ArenaEngine(dice=ScriptedDice(dice) if dice is not None else EngineDice())
    clock_box = {"now": now}
    service = MatchService(
        repo,
        engine=engine,
        clock=lambda: clock_box["now"],
        seed_factory=lambda: seed,
    )
    return service, repo, clock_box


def two_team_request(**overrides):
    data = {
        "teams": [
            {"house": "VALKYRIE", "players": [{"player_id": "alice", "display_name": "Alice"}]},
            {"house": "DRAKONIS", "players": [{"player_id": "bob", "display_name": "Bob"}]},
        ]
    }
    data.update(overrides)
    return CreateMatchRequest(**data)


async def make_started(dice=None, **overrides):
    service, repo, clock_box = make_service(dice=dice)
    view = await service.create_room("alice", two_team_request(**overrides))
    await service.start_match("alice", view["match_id"])
    return service, repo, clock_box


def _active_doc_from_state(match_id, state, *, friendly_fire=False, time_limit=5400):
    return {
        "match_id": match_id,
        "name": "Injected State",
        "mode": "private",
        "invite_code": "INJECT1",
        "host_player_id": "p1",
        "player_ids": ["p1", "p2"],
        "status": "IN_PROGRESS",
        "revision": 0,
        "state_version": state.version,
        "last_event_seq": state.last_event_seq,
        "config": {
            "seed": 7,
            "friendly_fire": friendly_fire,
            "time_limit_seconds": time_limit,
            "reconnect_window_seconds": 60,
            "board_version": DEFAULT_BOARD.version,
        },
        "teams": [],
        "state": state_to_dict(state),
        "created_at": T0,
        "updated_at": T0,
        "started_at": T0,
        "finished_at": None,
        "termination_reason": None,
        "opportunity_started_at": T0,
        "last_activity_at": T0,
        "offline_since": {},
    }


# ---------------------------------------------------------------------------
# private rooms / lobby
# ---------------------------------------------------------------------------
async def test_create_room_auto_seats_host_and_persists_lobby():
    service, repo, _ = make_service()
    request = CreateMatchRequest(
        name="Friday Night",
        teams=[
            {"name": "Alpha", "house": "VALKYRIE", "players": [{}]},
            {"name": "Beta", "house": "DRAKONIS", "players": [{"display_name": "Bob"}, {}]},
        ],
    )
    view = await service.create_room("alice", request)

    assert view["status"] == "LOBBY"
    assert view["mode"] == "private"
    assert view["state"] is None
    assert len(view["invite_code"]) == 8
    assert view["host_player_id"] == "alice"
    assert view["teams"][0]["players"][0]["player_id"] == "alice"
    assert view["teams"][0]["house_id"] == "VALKYRIE"
    assert view["teams"][0]["name"] == "Alpha"
    assert view["teams"][1]["seats"][1]["filled"] is False

    doc = await repo.get_match(view["match_id"])
    assert doc["status"] == "LOBBY"
    assert doc["config"]["seed"] == 12345
    assert doc["player_ids"] == ["alice"]

    audit = await repo.list_audit(view["match_id"])
    assert [a["action"] for a in audit] == ["ROOM_CREATED"]


async def test_random_room_assigns_distinct_houses_and_persists_random_seats_under_concurrency():
    service, repo, _ = make_service()
    request = CreateMatchRequest(
        assignment_mode="RANDOM",
        teams=[{"players": [{}, {}]} for _ in range(6)],
    )
    created = await service.create_room("host", request)
    assert len({team["house_id"] for team in created["teams"]}) == 6
    assert created["assignment_mode"] == "RANDOM"

    joins = await asyncio.gather(*[
        service.join_by_invite_code(f"player-{index}", created["invite_code"])
        for index in range(11)
    ])
    stored = await repo.get_match(created["match_id"])
    final = service.view_for(stored, "host")
    all_seats = [seat for team in final["teams"] for seat in team["seats"]]
    assert len(all_seats) == 12
    assert all(seat["filled"] for seat in all_seats)
    assert len({(team["id"], seat["seat"]) for team in final["teams"] for seat in team["seats"]}) == 12
    assert len({player["player_id"] for player in final["players"]}) == 12

    # Reconnection returns the persisted assignment and does not claim a new seat.
    before = await repo.get_match(created["match_id"])
    reconnected = await service.join_by_invite_code("player-0", created["invite_code"])
    after = await repo.get_match(created["match_id"])
    assert reconnected["players"] == final["players"]
    assert after["revision"] == before["revision"]


async def test_random_assignment_supports_mixed_solo_and_duo_teams_and_blocks_selection():
    service, _, _ = make_service()
    room = await service.create_room(
        "host",
        CreateMatchRequest(
            assignment_mode="RANDOM",
            teams=[{"players": [{}]}, {"players": [{}, {}]}, {"players": [{}]}],
        ),
    )
    assert sorted(len(team["seats"]) for team in room["teams"]) == [1, 1, 2]
    with pytest.raises(MatchValidationError) as exc:
        await service.join_by_invite_code("guest", room["invite_code"], team_id="team_1")
    assert exc.value.code == "RANDOM_ASSIGNMENT_LOCKED"


async def test_manual_join_can_choose_an_available_team_and_seat():
    service, _, _ = make_service()
    room = await service.create_room("alice", two_team_request(
        teams=[
            {"house": "VALKYRIE", "players": [{}, {}]},
            {"house": "DRAKONIS", "players": [{}]},
        ]
    ))
    joined = await service.join_by_invite_code(
        "bob", room["invite_code"], team_id="team_1", seat_index=1
    )
    seat = next(s for s in joined["teams"][0]["seats"] if s["seat"] == 1)
    assert seat["player_id"] == "bob"


async def test_create_room_validation_errors():
    service, _, _ = make_service()
    with pytest.raises(MatchValidationError) as exc:
        await service.create_room(
            "alice",
            CreateMatchRequest(
                teams=[
                    {"house": "VALKYRIE", "players": [{}]},
                    {"house": "VALKYRIE", "players": [{}]},
                ]
            ),
        )
    assert exc.value.code == "DUPLICATE_HOUSE"

    with pytest.raises(MatchValidationError) as exc:
        await service.create_room(
            "alice",
            CreateMatchRequest(
                teams=[
                    {"house": "NOPE", "players": [{}]},
                    {"house": "DRAKONIS", "players": [{}]},
                ]
            ),
        )
    assert exc.value.code == "UNKNOWN_HOUSE"

    with pytest.raises(MatchValidationError) as exc:
        await service.create_room(
            "alice",
            CreateMatchRequest(
                teams=[
                    {"house": "VALKYRIE", "players": [{"player_id": "bob"}]},
                    {"house": "DRAKONIS", "players": [{"player_id": "bob"}]},
                ]
            ),
        )
    assert exc.value.code == "DUPLICATE_PLAYER"

    with pytest.raises(MatchValidationError) as exc:
        await service.create_room(
            "host",
            CreateMatchRequest(
                teams=[
                    {"house": "VALKYRIE", "players": [{"player_id": "a"}, {"player_id": "b"}]},
                    {"house": "DRAKONIS", "players": [{"player_id": "c"}, {"player_id": "d"}]},
                ]
            ),
        )
    assert exc.value.code == "HOST_NOT_SEATED"


async def test_join_lobby_by_invite_code_and_preview():
    service, repo, _ = make_service()
    view = await service.create_room(
        "alice",
        CreateMatchRequest(
            name="Open Room",
            teams=[
                {"house": "VALKYRIE", "players": [{"player_id": "alice", "display_name": "Alice"}, {}]},
                {"house": "DRAKONIS", "players": [{}]},
            ],
        ),
    )
    match_id = view["match_id"]
    code = view["invite_code"]

    preview = await service.preview_invite(code.lower())
    assert preview["status"] == "LOBBY"
    assert preview["open_seats"] == 2
    assert preview["total_seats"] == 3
    assert all(
        seat["player_id"] is None for t in preview["teams"] for seat in t["seats"]
    )

    bob_view = await service.join_by_invite_code("bob", code, display_name="Bob")
    assert [p["player_id"] for p in bob_view["players"]] == ["alice", "bob"]
    assert bob_view["teams"][0]["players"][1]["display_name"] == "Bob"

    # Idempotent re-join keeps the same seat and does not bump the revision.
    revision_before = (await repo.get_match(match_id))["revision"]
    again = await service.join_by_invite_code("bob", code)
    assert [p["player_id"] for p in again["players"]] == ["alice", "bob"]
    assert (await repo.get_match(match_id))["revision"] == revision_before

    carol_view = await service.join_by_invite_code("carol", code)
    assert [p["player_id"] for p in carol_view["players"]] == ["alice", "bob", "carol"]
    with pytest.raises(MatchConflictError) as exc:
        await service.join_by_invite_code("dave", code)
    assert exc.value.code == "ROOM_FULL"

    with pytest.raises(MatchNotFoundError) as exc:
        await service.preview_invite("BADCODE1")
    assert exc.value.code == "INVITE_NOT_FOUND"


async def test_join_specific_team_and_room_closed_after_start():
    service, _, _ = make_service(dice=[6])
    view = await service.create_room(
        "alice",
        CreateMatchRequest(
            teams=[
                {"house": "VALKYRIE", "players": [{"player_id": "alice"}, {"player_id": "bob"}]},
                {"house": "DRAKONIS", "players": [{}]},
            ],
        ),
    )
    code = view["invite_code"]
    with pytest.raises(MatchValidationError) as exc:
        await service.join_by_invite_code("carol", code, team_id="team_9")
    assert exc.value.code == "UNKNOWN_TEAM"
    with pytest.raises(MatchConflictError) as exc:
        await service.join_by_invite_code("carol", code, team_id="team_1")
    assert exc.value.code == "TEAM_FULL"

    carol = await service.join_by_invite_code("carol", code, team_id="team_2", display_name="Carol")
    assert carol["teams"][1]["players"][0]["player_id"] == "carol"

    await service.start_match("alice", view["match_id"])
    with pytest.raises(MatchConflictError) as exc:
        await service.join_by_invite_code("dave", code)
    assert exc.value.code == "ROOM_NOT_IN_LOBBY"
    # Already seated members still get their view idempotently.
    member_view = await service.join_by_invite_code("carol", code)
    assert member_view["status"] == "IN_PROGRESS"


async def test_start_requires_host_and_two_populated_teams():
    service, repo, _ = make_service(dice=[6])
    view = await service.create_room(
        "alice",
        CreateMatchRequest(
            teams=[
                {"house": "VALKYRIE", "players": [{"player_id": "alice"}]},
                {"house": "DRAKONIS", "players": [{}]},
            ],
        ),
    )
    match_id = view["match_id"]
    with pytest.raises(MatchForbiddenError) as exc:
        await service.start_match("bob", match_id)
    assert exc.value.code == "HOST_ONLY"

    with pytest.raises(MatchValidationError) as exc:
        await service.start_match("alice", match_id)
    assert exc.value.code == "NOT_ENOUGH_TEAMS"
    doc = await repo.get_match(match_id)
    assert doc["status"] == "LOBBY" and doc["state"] is None

    await service.join_by_invite_code("bob", view["invite_code"], display_name="Bob")
    started = await service.start_match("alice", match_id)
    assert started["status"] == "IN_PROGRESS"
    assert started["state_version"] == 1
    assert started["last_event_seq"] == 3
    assert started["state"]["phase"] == "AWAITING_ROLL"
    assert started["state"]["current_player_id"] == "alice"
    assert started["legal_moves"] == []

    events = await service.get_events(match_id, "alice")
    assert [e["type"] for e in events["events"]] == [
        "MatchStarted",
        "PlayerScheduled",
        "TurnStarted",
    ]
    assert [e["seq"] for e in events["events"]] == [1, 2, 3]

    # Starting an already-started room is idempotent for the host.
    again = await service.start_match("alice", match_id)
    assert again["state_version"] == 1

    # Stored config/state round-trips through the engine invariant validator.
    doc = await repo.get_match(match_id)
    restored = state_from_dict(doc["state"])
    assert restored.match_id == match_id
    assert restored.is_complete is False


# ---------------------------------------------------------------------------
# actions: roll / move / bonus / scheduling / errors
# ---------------------------------------------------------------------------
async def test_full_roll_move_bonus_turn_flow_and_events():
    service, repo, _ = await make_started(dice=[6, 3, 2, 1, 5])
    match_id = (await service.list_matches("alice"))[0]["match_id"]

    roll = await service.roll_dice(match_id, "alice", "r1", expected_version=1)
    assert roll["dice_value"] == 6
    assert roll["match"]["state"]["phase"] == "AWAITING_MOVE"
    assert roll["match"]["state_version"] == 2
    assert roll["move"] is None
    assert len(roll["legal_moves"]) == 4
    assert {m["token_index"] for m in roll["legal_moves"]} == {0, 1, 2, 3}
    assert {m["route"] for m in roll["legal_moves"]} == {"BASE_EXIT"}
    # View mirrors legal moves for reconnecting clients in AWAITING_MOVE.
    assert len(roll["match"]["legal_moves"]) == 4
    assert [e["type"] for e in roll["events"]] == ["DiceRolled"]

    # Route inference: the only legal route for token 0 is BASE_EXIT.
    move = await service.move_token(match_id, "alice", "m1", token_index=0, expected_version=2)
    assert move["move"]["route"] == "BASE_EXIT"
    assert move["move"]["exits_base"] is True
    assert move["move"]["to_state"] == "MAIN_TRACK"
    assert move["move"]["to_progress"] == 0
    assert move["bonus"]["granted"] is True
    assert move["bonus"]["sources"] == ["SIX"]
    assert move["bonus"]["primary"] == "SIX"
    state = move["match"]["state"]
    assert state["phase"] == "AWAITING_ROLL"
    assert state["current_player_id"] == "alice"
    assert state["opportunity_number"] == 1
    assert move["match"]["state_version"] == 3
    alice_team = next(t for t in state["teams"] if t["id"] == "team_1")
    assert alice_team["tokens"][0]["state"] == "MAIN_TRACK"
    assert alice_team["tokens"][0]["progress"] == 0
    assert alice_team["tokens"][0]["cell"] == 0
    assert "TokenExitedBase" in [e["type"] for e in move["events"]]
    assert "BonusGranted" in [e["type"] for e in move["events"]]

    # Bonus roll stays with the same scheduled player and opportunity.
    roll2 = await service.roll_dice(match_id, "alice", "r2", expected_version=3)
    assert roll2["dice_value"] == 3
    options = roll2["legal_moves"]
    assert len(options) == 1 and options[0]["token_index"] == 0
    assert options[0]["route"] == "MAIN_TRACK"

    move2 = await service.move_token(match_id, "alice", "m2", token_index=0, expected_version=4)
    assert move2["move"]["to_progress"] == 3
    assert move2["bonus"]["granted"] is False
    assert move2["bonus"]["sources"] == []
    state2 = move2["match"]["state"]
    assert state2["current_player_id"] == "bob"
    assert state2["round_number"] == 1
    assert state2["opportunity_number"] == 2
    assert move2["match"]["state_version"] == 5
    bob_team = next(t for t in state2["teams"] if t["id"] == "team_2")
    alice_team = next(t for t in state2["teams"] if t["id"] == "team_1")
    assert alice_team["tokens"][0]["progress"] == 3
    assert bob_team["tokens"][0]["state"] == "BASE"

    # Events are contiguous and persisted once per accepted action.
    events = await service.get_events(match_id, "alice")
    seqs = [e["seq"] for e in events["events"]]
    assert seqs == list(range(1, events["last_event_seq"] + 1))
    assert events["last_event_seq"] == state2["last_event_seq"]
    later = await service.get_events(match_id, "alice", since_seq=3)
    assert later["events"][0]["seq"] == 4

    # Turn ownership is enforced server-side; bob can roll, alice cannot.
    with pytest.raises(MatchForbiddenError):
        await service.roll_dice(match_id, "alice", "bad-actor")
    bob_roll = await service.roll_dice(match_id, "bob", "b1")
    assert bob_roll["dice_value"] == 2
    assert bob_roll["match"]["state"]["phase"] == "AWAITING_ROLL"  # no legal move auto-ends
    assert bob_roll["match"]["state"]["current_player_id"] == "alice"
    assert bob_roll["match"]["state"]["round_number"] == 2
    assert "OpportunityEnded" in [e["type"] for e in bob_roll["events"]]


async def test_rejected_actions_do_not_mutate_state_or_consume_ids():
    service, repo, _ = await make_started(dice=[6, 4])
    match_id = (await service.list_matches("alice"))[0]["match_id"]

    with pytest.raises(MatchValidationError) as exc:
        await service.move_token(match_id, "alice", "m-before", token_index=0)
    assert exc.value.code == "NO_PENDING_ROLL"
    doc = await repo.get_match(match_id)
    assert doc["state_version"] == 1
    assert await repo.get_events(match_id) == list(await repo.get_events(match_id))[:3]
    assert len(await repo.get_events(match_id)) == 3
    # Failed action released its idempotency claim, so the key can be reused safely.
    assert await repo.get_action(match_id, "m-before") is None

    with pytest.raises(MatchForbiddenError):
        await service.roll_dice(match_id, "bob", "bob-early")
    assert (await repo.get_match(match_id))["state_version"] == 1

    # Illegal token index is rejected by schema; direct service call validates too.
    await service.roll_dice(match_id, "alice", "r1")
    with pytest.raises(MatchValidationError):
        await service.move_token(match_id, "alice", "m-bad", token_index=0, route="NOT_A_ROUTE")
    doc = await repo.get_match(match_id)
    assert doc["state_version"] == 2
    assert doc["state"]["phase"] == "AWAITING_MOVE"
    assert await repo.get_action(match_id, "m-bad") is None


async def test_route_required_and_explicit_route_at_gateway():
    engine, state, _ = new_match(composition=(1, 1), dice=[3])
    state = place_tokens(state, "t1", [on_track(59)])
    state = engine.roll_dice(state, "p1").state
    repo = InMemoryMatchRepository()
    doc = _active_doc_from_state("m_gateway", state)
    await repo.insert_match(doc)
    service = MatchService(repo, engine=engine, clock=lambda: T0)

    with pytest.raises(MatchValidationError) as exc:
        await service.move_token("m_gateway", "p1", "m-ambiguous", token_index=0)
    assert exc.value.code == "ROUTE_REQUIRED"
    assert exc.value.details["routes"] == ["ENTER_LANE", "MAIN_TRACK"]

    entered = await service.move_token(
        "m_gateway", "p1", "m-lane", token_index=0, route="ENTER_LANE"
    )
    assert entered["move"]["enters_lane"] is True
    assert entered["move"]["to_state"] == "HOME_LANE"
    alice_tokens = entered["match"]["state"]["teams"][0]["tokens"]
    assert alice_tokens[0]["state"] == TokenState.HOME_LANE.value
    assert alice_tokens[0]["progress"] == 62  # lane index 2 (59 + 3)
    assert entered["bonus"]["granted"] is False

    # Fresh state: declaring MAIN_TRACK keeps the token on the main track.
    engine2, state2, _ = new_match(composition=(1, 1), dice=[3])
    state2 = place_tokens(state2, "t1", [on_track(59)])
    state2 = engine2.roll_dice(state2, "p1").state
    repo2 = InMemoryMatchRepository()
    await repo2.insert_match(_active_doc_from_state("m_gateway2", state2))
    service2 = MatchService(repo2, engine=engine2, clock=lambda: T0)
    stayed = await service2.move_token(
        "m_gateway2", "p1", "m-track", token_index=0, route="MAIN_TRACK"
    )
    assert stayed["move"]["enters_lane"] is False
    assert stayed["move"]["to_progress"] == 2
    assert stayed["match"]["state"]["teams"][0]["tokens"][0]["state"] == "MAIN_TRACK"


# ---------------------------------------------------------------------------
# idempotency + optimistic concurrency
# ---------------------------------------------------------------------------
async def test_idempotent_replay_and_conflicting_key_reuse():
    service, repo, _ = await make_started(dice=[6, 3])
    match_id = (await service.list_matches("alice"))[0]["match_id"]

    first = await service.roll_dice(match_id, "alice", "same-key", expected_version=1)
    assert first["replayed"] is False
    events_after_first = len(await repo.get_events(match_id))
    replay = await service.roll_dice(match_id, "alice", "same-key", expected_version=1)
    assert replay["replayed"] is True
    assert replay["match"] == first["match"]
    assert replay["events"] == first["events"]
    assert replay["dice_value"] == first["dice_value"]
    assert (await repo.get_match(match_id))["state_version"] == 2
    assert len(await repo.get_events(match_id)) == events_after_first

    # Same key, different action -> conflict.
    with pytest.raises(MatchConflictError) as exc:
        await service.skip_turn(match_id, "alice", "same-key")
    assert exc.value.code == "IDEMPOTENCY_KEY_REUSED"
    # Same key, different payload -> conflict.
    with pytest.raises(MatchConflictError) as exc:
        await service.move_token(match_id, "alice", "same-key", token_index=1)
    assert exc.value.code == "IDEMPOTENCY_KEY_REUSED"
    # Same key, different actor -> conflict.
    with pytest.raises(MatchConflictError) as exc:
        await service.roll_dice(match_id, "bob", "same-key")
    assert exc.value.code == "IDEMPOTENCY_KEY_REUSED"

    # A pending (in-flight) record blocks reuse until completed.
    await repo.insert_action(
        {
            "match_id": match_id,
            "client_action_id": "pending-key",
            "actor_player_id": "alice",
            "action": "roll_dice",
            "payload": {},
            "status": "pending",
            "response": None,
            "state_version": 2,
            "created_at": T0,
        }
    )
    with pytest.raises(MatchConflictError) as exc:
        await service.roll_dice(match_id, "alice", "pending-key")
    assert exc.value.code == "ACTION_IN_FLIGHT"


async def test_expected_version_and_concurrent_actions():
    service, repo, _ = await make_started(dice=[6, 3])
    match_id = (await service.list_matches("alice"))[0]["match_id"]

    with pytest.raises(MatchConflictError) as exc:
        await service.roll_dice(match_id, "alice", "stale", expected_version=99)
    assert exc.value.code == "STALE_STATE"
    assert exc.value.details == {"expected_version": 99, "current_version": 1}
    assert (await repo.get_match(match_id))["state_version"] == 1

    outcomes = await asyncio.gather(
        service.roll_dice(match_id, "alice", "c1", expected_version=1),
        service.roll_dice(match_id, "alice", "c2", expected_version=1),
        return_exceptions=True,
    )
    successes = [o for o in outcomes if isinstance(o, dict)]
    failures = [o for o in outcomes if isinstance(o, Exception)]
    assert len(successes) == 1 and len(failures) == 1
    assert isinstance(failures[0], MatchConflictError)
    assert failures[0].code == "STALE_STATE"
    doc = await repo.get_match(match_id)
    assert doc["state_version"] == 2
    assert len(await repo.get_events(match_id)) == 4
    # Exactly one action record exists for the winning request.
    assert len(repo.actions) == 1

    # Concurrent rolls without a version guard: only one is accepted.
    with pytest.raises(MatchConflictError) as exc:
        await service.roll_dice(match_id, "alice", "stale-again", expected_version=1)
    assert exc.value.code == "STALE_STATE"


async def test_cas_conflict_surfaces_and_releases_claim():
    class FailingUpdateRepo(InMemoryMatchRepository):
        def __init__(self):
            super().__init__()
            self.fail_next_update = False

        async def update_match(self, match_id, expected_revision, set_fields):
            if self.fail_next_update:
                self.fail_next_update = False
                return False
            return await super().update_match(match_id, expected_revision, set_fields)

    repo = FailingUpdateRepo()
    service, _, _ = make_service(dice=[6, 6], repo=repo)
    view = await service.create_room("alice", two_team_request())
    await service.start_match("alice", view["match_id"])
    repo.fail_next_update = True
    with pytest.raises(MatchConflictError) as exc:
        await service.roll_dice(view["match_id"], "alice", "cas-key")
    assert exc.value.code == "CONCURRENT_UPDATE"
    assert await repo.get_action(view["match_id"], "cas-key") is None
    doc = await repo.get_match(view["match_id"])
    assert doc["state_version"] == 1
    # Retrying with the same key succeeds after the transient conflict.
    result = await service.roll_dice(view["match_id"], "alice", "cas-key")
    assert result["match"]["state_version"] == 2


# ---------------------------------------------------------------------------
# skip / abandon / terminate
# ---------------------------------------------------------------------------
async def test_skip_turn_consumes_only_current_opportunity():
    service, repo, _ = await make_started(dice=[6, 2])
    match_id = (await service.list_matches("alice"))[0]["match_id"]

    with pytest.raises(MatchForbiddenError):
        await service.skip_turn(match_id, "bob", "skip-wrong")

    # Roll a six, then skip: bonus is forfeited with the current opportunity.
    await service.roll_dice(match_id, "alice", "r1")
    skipped = await service.skip_turn(match_id, "alice", "skip-1", expected_version=2)
    state = skipped["match"]["state"]
    assert state["current_player_id"] == "bob"
    assert state["round_number"] == 1
    assert state["opportunity_number"] == 2
    assert skipped["match"]["state_version"] == 3
    assert state["dice_value"] is None
    assert state["bonus_pending"] is False
    types = [e["type"] for e in skipped["events"]]
    assert types[0] == "PlayerSkipped"
    assert "OpportunityEnded" in types and types[-1] == "TurnStarted"
    assert skipped["bonus"] is None


async def test_abandon_team_enforces_ownership_and_finalizes_remaining_team():
    service, repo, _ = await make_started(dice=[1, 2, 3, 4, 5])
    match_id = (await service.list_matches("alice"))[0]["match_id"]

    with pytest.raises(MatchForbiddenError) as exc:
        await service.abandon_team(match_id, "bob", "ab-wrong", team_id="team_1")
    assert exc.value.code == "OWN_TEAM_ONLY"
    with pytest.raises(MatchForbiddenError) as exc:
        await service.abandon_team(match_id, "bob", "ab-wrong2", team_id="team_1")
    assert exc.value.code == "OWN_TEAM_ONLY"

    result = await service.abandon_team(match_id, "alice", "ab-own")
    state = result["match"]["state"]
    assert state["status"] == "COMPLETED"
    assert state["termination_reason"] == "PLACEMENTS_DETERMINED"
    placements = state["placements"]
    assert [(p["place"], p["team_id"], p["method"]) for p in placements] == [
        (1, "team_2", "REMAINING"),
        (2, "team_1", "ABANDONED"),
    ]
    alice_team = next(t for t in state["teams"] if t["id"] == "team_1")
    assert alice_team["abandoned"] is True
    doc = await repo.get_match(match_id)
    assert doc["status"] == "COMPLETED"
    audit = await repo.list_audit(match_id)
    assert "TEAM_ABANDONED" in [a["action"] for a in audit]

    with pytest.raises(MatchConflictError) as exc:
        await service.roll_dice(match_id, "bob", "after-complete")
    assert exc.value.code == "MATCH_COMPLETE"


async def test_admin_termination_is_host_only_audited_and_frozen():
    service, repo, _ = await make_started(dice=[6])
    match_id = (await service.list_matches("alice"))[0]["match_id"]
    await service.roll_dice(match_id, "alice", "r1")

    with pytest.raises(MatchForbiddenError) as exc:
        await service.terminate_match(match_id, "bob", "term-bob")
    assert exc.value.code == "HOST_ONLY"

    result = await service.terminate_match(match_id, "alice", "term-admin", expected_version=2)
    state = result["match"]["state"]
    assert state["status"] == "COMPLETED"
    assert state["termination_reason"] == "ADMIN"
    assert state["termination_actor"] == "alice"
    assert [p["method"] for p in state["placements"]] == ["PROGRESS", "PROGRESS"]
    assert [p["place"] for p in state["placements"]] == [1, 2]
    assert "MatchFinished" in [e["type"] for e in result["events"]]

    doc = await repo.get_match(match_id)
    assert doc["status"] == "COMPLETED"
    assert doc["finished_at"] == T0
    audit = await repo.list_audit(match_id)
    term = [a for a in audit if a["action"] == "MATCH_TERMINATED"]
    assert len(term) == 1
    assert term[0]["actor_id"] == "alice"
    assert term[0]["details"]["reason"] == "ADMIN"
    assert term[0]["details"]["state_version"] == 3

    for call in (
        service.roll_dice(match_id, "alice", "frozen-roll"),
        service.skip_turn(match_id, "alice", "frozen-skip"),
        service.terminate_match(match_id, "alice", "frozen-term"),
    ):
        with pytest.raises(MatchConflictError) as exc:
            await call
        assert exc.value.code == "MATCH_COMPLETE"
    assert (await repo.get_match(match_id))["state_version"] == 3


# ---------------------------------------------------------------------------
# application-clock sweeper: time limit + reconnect window
# ---------------------------------------------------------------------------
async def test_time_limit_termination_uses_application_clock():
    service, repo, clock_box = await make_started(dice=[6], time_limit_seconds=30)
    match_id = (await service.list_matches("alice"))[0]["match_id"]
    await service.roll_dice(match_id, "alice", "r1")

    clock_box["now"] = T0 + timedelta(seconds=29)
    result = await service.sweep()
    assert result == {"time_limit_terminated": [], "disconnect_skipped": []}
    assert (await repo.get_match(match_id))["status"] == "IN_PROGRESS"

    clock_box["now"] = T0 + timedelta(seconds=30)
    result = await service.sweep()
    assert result["time_limit_terminated"] == [match_id]

    doc = await repo.get_match(match_id)
    assert doc["status"] == "COMPLETED"
    state = state_from_dict(doc["state"])
    assert state.is_complete
    assert state.termination_reason == "TIME_LIMIT"
    assert state.termination_actor == "system"
    assert [p.method.value for p in state.placements] == ["PROGRESS", "PROGRESS"]
    assert doc["state_version"] == state.version == 3
    assert doc["finished_at"] == T0 + timedelta(seconds=30)

    audit = await repo.list_audit(match_id)
    term = [a for a in audit if a["action"] == "MATCH_TERMINATED"]
    assert len(term) == 1
    assert term[0]["actor_id"] == "system"
    assert term[0]["details"] == {
        "reason": "TIME_LIMIT",
        "source": "APPLICATION_CLOCK",
        "state_version": 3,
        "termination_reason": "TIME_LIMIT",
    }
    events = await repo.get_events(match_id)
    assert events[-1]["type"] == "MatchFinished"
    assert [e["seq"] for e in events] == list(range(1, len(events) + 1))

    # Sweeping again is a no-op (completed matches are skipped).
    assert (await service.sweep())["time_limit_terminated"] == []


async def test_unlimited_match_respects_max_lifetime_and_activity_heartbeat(monkeypatch):
    # Isolate the unlimited configured-time-limit rule from the 60 s turn
    # decision timer. Phase 4 still enforces the 2 h maximum active lifetime
    # and the 30 min no-progress watchdog, so reconnects refresh activity.
    monkeypatch.setattr(settings, "turn_timeout_seconds", 100_000)
    service, repo, clock_box = await make_started(dice=[6])
    match_id = (await service.list_matches("alice"))[0]["match_id"]
    assert (await repo.get_match(match_id))["config"]["time_limit_seconds"] == 0

    async def heartbeat(at):
        await service.mark_offline(match_id, "bob", now=at)
        clock_box["now"] = at + timedelta(seconds=1)
        await service.mark_online(match_id, "bob")
        return at + timedelta(seconds=1)

    await heartbeat(T0 + timedelta(minutes=50))
    clock_box["now"] = T0 + timedelta(minutes=60)
    assert await service.sweep() == {"time_limit_terminated": [], "disconnect_skipped": []}
    assert (await repo.get_match(match_id))["status"] == "IN_PROGRESS"

    await heartbeat(T0 + timedelta(minutes=110))
    clock_box["now"] = T0 + timedelta(minutes=119)
    assert await service.sweep() == {"time_limit_terminated": [], "disconnect_skipped": []}
    assert (await repo.get_match(match_id))["status"] == "IN_PROGRESS"

    clock_box["now"] = T0 + timedelta(hours=2)
    result = await service.sweep()
    assert result["time_limit_terminated"] == [match_id]
    doc = await repo.get_match(match_id)
    assert doc["status"] == "COMPLETED"
    state = state_from_dict(doc["state"])
    assert state.termination_reason == "TIME_LIMIT"
    assert [p.method.value for p in state.placements] == ["PROGRESS", "PROGRESS"]


async def test_disconnect_window_auto_skip_and_reconnect_resets(monkeypatch):
    # Isolate the reconnect window from the 60 s turn decision timer so this
    # test continues to verify DISCONNECT_TIMEOUT semantics specifically.
    monkeypatch.setattr(settings, "turn_timeout_seconds", 100_000)
    service, repo, clock_box = await make_started(dice=[6, 2, 3, 4, 5, 1], time_limit_seconds=5400)
    match_id = (await service.list_matches("alice"))[0]["match_id"]

    # Bob is offline but it is Alice's opportunity: no skip. Keep the sweep
    # inside the 5 min offline-elimination window so this test isolates the
    # 60 s reconnect-window semantics.
    await service.mark_offline(match_id, "bob", now=T0 + timedelta(seconds=1))
    clock_box["now"] = T0 + timedelta(seconds=50)
    assert (await service.sweep())["disconnect_skipped"] == []
    assert (await repo.get_match(match_id))["state"]["current_player_id"] == "alice"

    # Alice (current player) goes offline at t+10; window ends at t+70.
    offline_at = T0 + timedelta(seconds=10)
    await service.mark_offline(match_id, "alice", now=offline_at)
    # Duplicate mark_offline keeps the first timestamp.
    await service.mark_offline(match_id, "alice", now=T0 + timedelta(seconds=50))
    clock_box["now"] = T0 + timedelta(seconds=69)
    assert (await service.sweep())["disconnect_skipped"] == []

    clock_box["now"] = T0 + timedelta(seconds=70)
    result = await service.sweep()
    assert result["disconnect_skipped"] == [match_id]
    doc = await repo.get_match(match_id)
    assert doc["state_version"] == 2
    assert doc["state"]["current_player_id"] == "bob"
    assert doc["state"]["opportunity_number"] == 2
    assert doc["started_at"] == T0
    assert doc["opportunity_started_at"] == T0 + timedelta(seconds=70)
    assert "alice" in doc["offline_since"]

    audit = await repo.list_audit(match_id)
    skip_audit = [a for a in audit if a["action"] == "DISCONNECT_AUTO_SKIP"]
    assert len(skip_audit) == 1
    assert skip_audit[0]["actor_id"] == "system"
    assert skip_audit[0]["details"]["player_id"] == "alice"
    assert skip_audit[0]["details"]["state_version"] == 2
    events = await repo.get_events(match_id)
    skipped_events = [e for e in events if e["type"] == "PlayerSkipped"]
    assert len(skipped_events) == 1
    assert skipped_events[0]["payload"]["reason"] == "DISCONNECT_TIMEOUT"
    assert events[-1]["type"] == "TurnStarted"

    # Alice reconnects: presence cleared, later sweeps do not skip her. This
    # also keeps the match from triggering the 2 min all-offline abandonment
    # while Bob's 60 s reconnect window is being verified.
    await service.mark_online(match_id, "alice")
    assert "alice" not in (await repo.get_match(match_id))["offline_since"]

    # Bob's opportunity started at t+70; Bob has been offline since t+1.
    # Reference is max(t+1, t+70) = t+70, so his skip is due at t+130.
    clock_box["now"] = T0 + timedelta(seconds=129)
    assert (await service.sweep())["disconnect_skipped"] == []
    clock_box["now"] = T0 + timedelta(seconds=130)
    assert (await service.sweep())["disconnect_skipped"] == [match_id]
    doc = await repo.get_match(match_id)
    assert doc["state_version"] == 3
    assert doc["state"]["current_player_id"] == "alice"
    assert doc["state"]["round_number"] == 2

    clock_box["now"] = T0 + timedelta(seconds=400)
    assert (await service.sweep())["disconnect_skipped"] == []
    assert (await repo.get_match(match_id))["state"]["current_player_id"] == "alice"


async def test_reconnect_before_window_prevents_skip(monkeypatch):
    monkeypatch.setattr(settings, "turn_timeout_seconds", 100_000)
    service, repo, clock_box = await make_started(dice=[1, 2, 3, 4])
    match_id = (await service.list_matches("alice"))[0]["match_id"]
    await service.mark_offline(match_id, "alice", now=T0 + timedelta(seconds=5))
    await service.mark_online(match_id, "alice")
    clock_box["now"] = T0 + timedelta(seconds=400)
    result = await service.sweep()
    assert result["disconnect_skipped"] == []
    doc = await repo.get_match(match_id)
    assert doc["state_version"] == 1
    assert doc["offline_since"] == {}


async def test_turn_timeout_skips_connected_player_and_starts_fresh_deadline():
    service, repo, clock_box = await make_started(dice=[6, 2], time_limit_seconds=5400)
    match_id = (await service.list_matches("alice"))[0]["match_id"]
    initial = await repo.get_match(match_id)
    assert initial["state"]["current_player_id"] == "alice"
    assert initial["turn_deadline_at"] == T0 + timedelta(seconds=60)
    assert initial["decision_type"] == "ROLL_DICE"
    assert initial["active_decision_id"]

    clock_box["now"] = T0 + timedelta(seconds=59)
    assert await service.sweep() == {"time_limit_terminated": [], "disconnect_skipped": []}
    assert (await repo.get_match(match_id))["state_version"] == 1

    notifications: list[tuple] = []

    async def listener(mid, doc, events, cause):
        notifications.append((mid, doc, events, cause))

    service.add_listener(listener)

    clock_box["now"] = T0 + timedelta(seconds=60)
    result = await service.sweep()
    assert result["disconnect_skipped"] == [match_id]

    # Connected clients are notified through the same realtime push path used
    # for player actions, with a turn_timeout cause so the UI can reconcile.
    assert len(notifications) == 1
    n_mid, n_doc, n_events, n_cause = notifications[0]
    assert n_mid == match_id
    assert n_cause == "turn_timeout"
    assert n_doc["turn_deadline_at"] == clock_box["now"] + timedelta(seconds=60)
    assert any(
        e["type"] == "PlayerSkipped" and e["payload"]["reason"] == "DECISION_TIMEOUT"
        for e in n_events
    )

    doc = await repo.get_match(match_id)
    assert doc["state"]["current_player_id"] == "bob"
    assert doc["state"]["phase"] == "AWAITING_ROLL"
    assert doc["state_version"] == 2
    assert doc["turn_started_at"] == clock_box["now"]
    assert doc["turn_deadline_at"] == clock_box["now"] + timedelta(seconds=60)
    assert doc["decision_type"] == "ROLL_DICE"
    assert doc["active_decision_id"] != initial["active_decision_id"]

    events = await repo.get_events(match_id)
    assert any(
        e["type"] == "PlayerSkipped" and e["payload"]["reason"] == "DECISION_TIMEOUT"
        for e in events
    )
    audit = await repo.list_audit(match_id)
    timeout_audit = [a for a in audit if a["action"] == "TURN_TIMEOUT"]
    assert len(timeout_audit) == 1
    assert timeout_audit[0]["actor_id"] == "system"
    assert timeout_audit[0]["details"]["player_id"] == "alice"
    assert timeout_audit[0]["details"]["source"] == "APPLICATION_CLOCK"

    # The next player now owns the turn and can act immediately.
    rolled = await service.roll_dice(match_id, "bob", "bob-after-timeout")
    assert rolled["dice_value"] == 6
    assert rolled["match"]["state"]["current_player_id"] == "bob"
    assert rolled["match"]["state"]["phase"] == "AWAITING_MOVE"

    # Sweeping again before the new deadline is a no-op.
    clock_box["now"] = T0 + timedelta(seconds=119)
    assert (await service.sweep())["disconnect_skipped"] == []


async def test_turn_timeout_after_roll_skips_move_decisions():
    service, repo, clock_box = await make_started(dice=[6, 2], time_limit_seconds=5400)
    match_id = (await service.list_matches("alice"))[0]["match_id"]

    before = await repo.get_match(match_id)
    await service.roll_dice(match_id, "alice", "alice-roll")
    rolled = await repo.get_match(match_id)
    assert rolled["state"]["phase"] == "AWAITING_MOVE"
    assert rolled["decision_type"] == "SELECT_TOKEN"
    assert rolled["active_decision_id"] != before["active_decision_id"]
    assert rolled["turn_deadline_at"] == T0 + timedelta(seconds=60)

    clock_box["now"] = T0 + timedelta(seconds=60)
    result = await service.sweep()
    assert result["disconnect_skipped"] == [match_id]
    doc = await repo.get_match(match_id)
    assert doc["state"]["current_player_id"] == "bob"
    assert doc["state"]["phase"] == "AWAITING_ROLL"
    assert doc["decision_type"] == "ROLL_DICE"
    assert doc["turn_deadline_at"] == clock_box["now"] + timedelta(seconds=60)
    events = await repo.get_events(match_id)
    skipped = [e for e in events if e["type"] == "PlayerSkipped"]
    assert len(skipped) == 1
    assert skipped[0]["payload"]["reason"] == "DECISION_TIMEOUT"
    assert skipped[0]["payload"]["dice_value"] == 6


async def test_late_player_action_rejected_but_system_sweep_still_applies():
    service, repo, clock_box = await make_started(dice=[6], time_limit_seconds=5400)
    match_id = (await service.list_matches("alice"))[0]["match_id"]

    clock_box["now"] = T0 + timedelta(seconds=60)
    with pytest.raises(MatchValidationError) as exc:
        await service.roll_dice(match_id, "alice", "late-roll")
    assert exc.value.code == "DECISION_EXPIRED"
    assert (await repo.get_match(match_id))["state_version"] == 1

    # A system-owned skip is still accepted after expiry and advances the turn.
    await service.mark_offline(match_id, "alice", now=T0 + timedelta(seconds=10))
    clock_box["now"] = T0 + timedelta(seconds=70)
    result = await service.sweep()
    assert result["disconnect_skipped"] == [match_id]
    doc = await repo.get_match(match_id)
    assert doc["state"]["current_player_id"] == "bob"
    events = await repo.get_events(match_id)
    assert any(
        e["type"] == "PlayerSkipped" and e["payload"]["reason"] == "DISCONNECT_TIMEOUT"
        for e in events
    )


# ---------------------------------------------------------------------------
# public matchmaking: H-1 balanced houses, criteria, idempotency
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    "team_count, expected",
    [
        (2, ["VALKYRIE", "ELDERGROVE"]),
        (3, ["VALKYRIE", "NORTHWOLF", "ARCANUM"]),
        (4, ["VALKYRIE", "DRAKONIS", "ELDERGROVE", "ARCANUM"]),
        (5, ["VALKYRIE", "DRAKONIS", "NORTHWOLF", "ELDERGROVE", "ARCANUM"]),
        (6, ["VALKYRIE", "DRAKONIS", "NORTHWOLF", "ELDERGROVE", "ARCANUM", "IRONCLAD"]),
    ],
)
async def test_public_matchmaking_assigns_h1_balanced_houses(team_count, expected):
    service, repo, _ = make_service(seed=77)
    assert balanced_house_ids(team_count) == expected
    players = [f"p{i}" for i in range(1, team_count + 1)]
    last = None
    for idx, pid in enumerate(players):
        status = await service.enqueue(
            pid, EnqueueRequest(team_count=team_count, friendly_fire=False, display_name=f"Player {idx + 1}")
        )
        if idx < team_count - 1:
            assert status["status"] == "waiting"
            assert status["position"] == idx + 1
            assert status["queue_size"] == idx + 1
        else:
            last = status

    assert last is not None and last["status"] == "matched"
    match_id = last["match_id"]
    view = last["match"]
    assert view["mode"] == "public"
    assert view["invite_code"] is None
    assert view["status"] == "IN_PROGRESS"
    assert view["state_version"] == 1
    assert [t["house_id"] for t in view["teams"]] == expected
    assert [t["house_index"] for t in view["teams"]] == [
        DEFAULT_BOARD.house_index(h) for h in expected
    ]
    assert [p["player_id"] for p in view["players"]] == players
    assert view["state"]["current_player_id"] == players[0]
    assert all(len(t["players"]) == 1 for t in view["teams"])
    assert len({t["house_id"] for t in view["teams"]}) == team_count

    # Every participant sees the matched game through queue status as well.
    for pid in players:
        qs = await service.queue_status(pid)
        assert qs["status"] == "matched"
        assert qs["match_id"] == match_id
        assert qs["match"]["viewer_player_id"] == pid
        listed = await service.get_match(match_id, pid)
        assert listed["match_id"] == match_id
    with pytest.raises(MatchForbiddenError):
        await service.get_match(match_id, "stranger")

    doc = await repo.get_match(match_id)
    assert "invite_code" not in doc
    assert doc["player_ids"] == players
    assert [e["type"] for e in await repo.get_events(match_id)] == [
        "MatchStarted",
        "PlayerScheduled",
        "TurnStarted",
    ]
    actions = [a["action"] for a in await repo.list_audit(match_id)]
    assert actions == ["PUBLIC_MATCH_CREATED"]


async def test_matchmaking_criteria_isolation_fifo_and_cancel():
    service, _, clock_box = make_service(seed=5)
    q1 = await service.enqueue("p1", EnqueueRequest(team_count=2))
    q2 = await service.enqueue("p2", EnqueueRequest(team_count=3))
    q3 = await service.enqueue("p3", EnqueueRequest(team_count=2, friendly_fire=True))
    assert q1["status"] == q2["status"] == q3["status"] == "waiting"
    assert (await service.queue_status("p1"))["position"] == 1
    assert (await service.queue_status("p2"))["position"] == 2

    clock_box["now"] += timedelta(seconds=1)
    q4 = await service.enqueue("p4", EnqueueRequest(team_count=2))
    assert q4["status"] == "matched"
    match = q4["match"]
    assert [p["player_id"] for p in match["players"]] == ["p1", "p4"]
    assert [t["house_id"] for t in match["teams"]] == ["VALKYRIE", "ELDERGROVE"]
    assert match["friendly_fire"] is False

    # Incompatible entries remain waiting.
    assert (await service.queue_status("p2"))["status"] == "waiting"
    assert (await service.queue_status("p3"))["status"] == "waiting"
    cancelled = await service.cancel_queue("p2")
    assert cancelled["status"] == "cancelled"
    assert (await service.queue_status("p2"))["status"] == "idle"
    assert (await service.cancel_queue("p2"))["status"] == "idle"

    # A friendly-fire match needs its own compatible group.
    q5 = await service.enqueue("p5", EnqueueRequest(team_count=2, friendly_fire=True))
    assert q5["status"] == "matched"
    assert q5["match"]["friendly_fire"] is True
    assert [p["player_id"] for p in q5["match"]["players"]] == ["p3", "p5"]
    assert [t["house_id"] for t in q5["match"]["teams"]] == ["VALKYRIE", "ELDERGROVE"]

    with pytest.raises(MatchConflictError) as exc:
        await service.cancel_queue("p1")
    assert exc.value.code == "ALREADY_MATCHED"


async def test_enqueue_is_idempotent_and_allows_new_search_after_match():
    service, repo, clock_box = make_service(seed=9)
    first = await service.enqueue("solo", EnqueueRequest(team_count=2, friendly_fire=False))
    assert first["status"] == "waiting"
    entry_before = await repo.get_queue_entry("solo")
    clock_box["now"] += timedelta(seconds=5)
    again = await service.enqueue("solo", EnqueueRequest(team_count=2, friendly_fire=False))
    assert again["status"] == "waiting"
    assert again["position"] == 1 and again["queue_size"] == 1
    entry_after = await repo.get_queue_entry("solo")
    assert entry_after["joined_at"] == entry_before["joined_at"]
    assert entry_after["revision"] == entry_before["revision"]

    other = await service.enqueue("rival", EnqueueRequest(team_count=2, friendly_fire=False))
    assert other["status"] == "matched"
    assert other["match"]["players"][0]["player_id"] == "solo"
    solo_entry = await repo.get_queue_entry("solo")
    assert solo_entry and solo_entry["status"] == "matched" and solo_entry["match_id"] == other["match_id"]

    # Enqueueing again starts a fresh search instead of returning the old match.
    clock_box["now"] += timedelta(seconds=5)
    fresh = await service.enqueue("solo", EnqueueRequest(team_count=3, friendly_fire=False))
    assert fresh["status"] == "waiting"
    assert fresh["criteria"]["team_count"] == 3


async def test_changing_criteria_resets_queue_position():
    service, _, clock_box = make_service(seed=1)
    await service.enqueue("a", EnqueueRequest(team_count=2))
    clock_box["now"] += timedelta(seconds=1)
    await service.enqueue("b", EnqueueRequest(team_count=3))
    clock_box["now"] += timedelta(seconds=1)
    changed = await service.enqueue("a", EnqueueRequest(team_count=3))
    assert changed["status"] == "waiting"
    status_b = await service.queue_status("b")
    status_a = await service.queue_status("a")
    # "b" keeps the earlier joined_at after "a" resets with new criteria.
    assert status_b["position"] == 1 and status_a["position"] == 2


# ---------------------------------------------------------------------------
# reads / membership
# ---------------------------------------------------------------------------
async def test_reads_enforce_membership_and_audit_access():
    service, _, _ = await make_started(dice=[6])
    match_id = (await service.list_matches("alice"))[0]["match_id"]

    with pytest.raises(MatchForbiddenError):
        await service.get_match(match_id, "mallory")
    with pytest.raises(MatchForbiddenError):
        await service.get_events(match_id, "mallory")
    with pytest.raises(MatchForbiddenError):
        await service.get_audit(match_id, "mallory")
    with pytest.raises(MatchNotFoundError):
        await service.get_match("m_missing", "alice")
    with pytest.raises(MatchNotFoundError):
        await service.join_by_invite_code("bob", "UNKNOWN1")

    listed = await service.list_matches("alice")
    assert [m["match_id"] for m in listed] == [match_id]
    assert (await service.list_matches("nobody")) == []

    audit = await service.get_audit(match_id, "bob")
    assert [a["action"] for a in audit] == ["ROOM_CREATED", "MATCH_STARTED"]
    assert all(a["match_id"] == match_id for a in audit)

# ---------------------------------------------------------------------------
# Online Arena cancellation (host-only, atomic WAITING/LOBBY -> CANCELLED)
# ---------------------------------------------------------------------------
async def test_cancel_waiting_arena_is_host_only_atomic_and_idempotent():
    service, repo, clock_box = make_service()
    room = await service.create_room(
        "alice",
        CreateMatchRequest(
            teams=[
                {"house": "VALKYRIE", "players": [{"player_id": "alice", "display_name": "Alice"}]},
                {"house": "DRAKONIS", "players": [{}]},
            ]
        ),
    )
    match_id = room["match_id"]
    await service.join_by_invite_code("bob", room["invite_code"], display_name="Bob")

    notifications = []

    async def listener(mid, doc, events, cause):
        stored = await repo.get_match(mid)
        notifications.append((mid, doc["status"], stored["status"], cause, events))

    service.add_listener(listener)

    # Non-host participants cannot cancel and the arena stays in the lobby.
    with pytest.raises(MatchForbiddenError) as exc:
        await service.cancel_match("bob", match_id)
    assert exc.value.code == "HOST_ONLY"
    with pytest.raises(MatchForbiddenError):
        await service.cancel_match("mallory", match_id)
    assert (await repo.get_match(match_id))["status"] == "LOBBY"
    assert notifications == []

    # Host cancels: metadata is persisted, audited and broadcast after commit.
    clock_box["now"] += timedelta(seconds=30)
    cancelled = await service.cancel_match(
        "alice", match_id, reason="  Not enough players  "
    )
    assert cancelled["status"] == "CANCELLED"
    assert cancelled["cancelled_by"] == "alice"
    assert cancelled["cancelled_at"] == clock_box["now"].isoformat()
    assert cancelled["cancellation_reason"] == "Not enough players"
    assert cancelled["updated_at"] == clock_box["now"].isoformat()
    assert cancelled["viewer_player_id"] == "alice"
    assert notifications == [
        (match_id, "CANCELLED", "CANCELLED", "arena_cancelled", [])
    ]
    stored = await repo.get_match(match_id)
    assert stored["status"] == "CANCELLED"
    assert stored["revision"] == 2  # create -> join -> cancel

    # Duplicate host cancellation is idempotent and preserves original metadata.
    clock_box["now"] += timedelta(seconds=60)
    again = await service.cancel_match("alice", match_id, reason="different reason")
    assert again["status"] == "CANCELLED"
    assert again["cancelled_at"] == cancelled["cancelled_at"]
    assert again["cancellation_reason"] == "Not enough players"
    after_duplicate = await repo.get_match(match_id)
    assert after_duplicate["revision"] == stored["revision"]
    assert len(notifications) == 1
    audit = await service.get_audit(match_id, "bob")
    assert [a["action"] for a in audit] == [
        "ROOM_CREATED",
        "PLAYER_JOINED",
        "ARENA_CANCELLED",
    ]
    assert audit[-1]["actor_id"] == "alice"
    assert audit[-1]["details"]["reason"] == "Not enough players"

    # A cancelled arena rejects new joins and cannot be started.
    with pytest.raises(MatchConflictError) as exc:
        await service.join_by_invite_code("carol", room["invite_code"])
    assert exc.value.code == "ROOM_NOT_IN_LOBBY"
    assert (await repo.get_match(match_id))["player_ids"] == ["alice", "bob"]
    with pytest.raises(MatchConflictError) as exc:
        await service.start_match("alice", match_id)
    assert exc.value.code == "ROOM_CLOSED"
    assert (await repo.get_match(match_id))["status"] == "CANCELLED"

    # Cancelled arenas are excluded from active recovery but kept in history.
    assert (await service.recover_active_match("alice"))["status"] == "none"
    assert (await service.recover_active_match("bob"))["status"] == "none"
    assert (
        await service.recover_active_match("alice", match_id=match_id)
    )["status"] == "none"
    listed = await service.list_matches("alice")
    assert listed[0]["match_id"] == match_id
    assert listed[0]["status"] == "CANCELLED"
    assert listed[0]["cancellation_reason"] == "Not enough players"


async def test_cancel_rejects_non_waiting_and_missing_arenas():
    service, repo, _ = await make_started(dice=[6])
    match_id = (await service.list_matches("alice"))[0]["match_id"]

    with pytest.raises(MatchForbiddenError):
        await service.cancel_match("bob", match_id)
    with pytest.raises(MatchConflictError) as exc:
        await service.cancel_match("alice", match_id)
    assert exc.value.code == "MATCH_NOT_CANCELLABLE"
    assert (await repo.get_match(match_id))["status"] == "IN_PROGRESS"
    with pytest.raises(MatchNotFoundError):
        await service.cancel_match("alice", "m_missing")

    repo.matches[match_id]["status"] = "COMPLETED"
    with pytest.raises(MatchConflictError) as exc:
        await service.cancel_match("alice", match_id)
    assert exc.value.code == "MATCH_NOT_CANCELLABLE"
    assert (await repo.get_match(match_id))["status"] == "COMPLETED"


async def test_cancel_is_atomic_under_concurrency_and_repository_guard():
    service, repo, _ = make_service()
    room = await service.create_room("alice", two_team_request())
    match_id = room["match_id"]

    results = await asyncio.gather(
        *(service.cancel_match("alice", match_id) for _ in range(3))
    )
    assert all(result["status"] == "CANCELLED" for result in results)
    audits = [
        entry
        for entry in await repo.list_audit(match_id)
        if entry["action"] == "ARENA_CANCELLED"
    ]
    assert len(audits) == 1

    # The conditional repository update refuses wrong hosts and non-lobby docs.
    other = await service.create_room("alice", two_team_request())
    other_id = other["match_id"]
    assert await repo.cancel_match(other_id, "mallory", {"status": "CANCELLED"}) is False
    assert (await repo.get_match(other_id))["status"] == "LOBBY"
    assert await repo.cancel_match(match_id, "alice", {"status": "CANCELLED"}) is False
