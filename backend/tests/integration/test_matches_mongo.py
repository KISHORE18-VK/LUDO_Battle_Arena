"""Phase 6 MongoDB integration tests (real local MongoDB, isolated test DB).

These tests never touch the application database ``ludo_battle_arena``; each
test creates a uniquely named database and drops it afterwards.
"""

from __future__ import annotations

import asyncio
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from motor.motor_asyncio import AsyncIOMotorClient

from app.game_engine.six_house import ArenaEngine, ScriptedDice
from app.modules.matches import (
    InMemoryMatchRepository,
    MatchService,
    MongoMatchRepository,
)
from app.modules.matches.repository import (
    AUDIT_LOGS,
    MATCH_ACTIONS,
    MATCH_EVENTS,
    MATCHES,
    MATCHMAKING_QUEUE,
)
from app.modules.matches.schemas import CreateMatchRequest, EnqueueRequest
from app.core.config import settings

MONGO_URL = "mongodb://127.0.0.1:27017"
T0 = datetime(2026, 12, 25, 12, 0, 0, tzinfo=timezone.utc)


@pytest_asyncio.fixture
async def mongo_db():
    client = AsyncIOMotorClient(MONGO_URL, serverSelectionTimeoutMS=2000)
    try:
        await client.admin.command("ping")
    except Exception as exc:  # noqa: BLE001
        client.close()
        pytest.skip(f"MongoDB not reachable at {MONGO_URL}: {exc}")
    db_name = f"ludo_battle_arena_test_{uuid.uuid4().hex[:10]}"
    db = client[db_name]
    try:
        yield db
    finally:
        await client.drop_database(db_name)
        client.close()


def _minimal_match(match_id="m_doc", invite_code=None, player_ids=("alice",), status="IN_PROGRESS"):
    now = datetime.now(timezone.utc)
    doc = {
        "match_id": match_id,
        "name": "Doc Match",
        "mode": "private" if invite_code else "public",
        "host_player_id": player_ids[0],
        "player_ids": list(player_ids),
        "status": status,
        "revision": 0,
        "state_version": 1,
        "last_event_seq": 0,
        "config": {
            "seed": 1,
            "friendly_fire": False,
            "time_limit_seconds": 5400,
            "reconnect_window_seconds": 60,
            "board_version": "g2-balanced-60-v1",
        },
        "teams": [],
        "state": None,
        "created_at": now,
        "updated_at": now,
        "started_at": None,
        "finished_at": None,
        "termination_reason": None,
        "last_activity_at": now,
        "offline_since": {},
    }
    if invite_code:
        doc["invite_code"] = invite_code
    return doc


async def test_indexes_are_additive_and_idempotent(mongo_db):
    # Pre-existing collection/data must survive index creation untouched.
    await mongo_db["users"].insert_one({"username": "existing-user", "keep": True})

    repo = MongoMatchRepository(mongo_db)
    await repo.ensure_indexes()
    # Second call is a cached no-op; a fresh repository repeats idempotently.
    await repo.ensure_indexes()
    await MongoMatchRepository(mongo_db).ensure_indexes()

    existing = await mongo_db["users"].find_one({"username": "existing-user"})
    assert existing is not None and existing["keep"] is True

    collections = set(await mongo_db.list_collection_names())
    assert {"users", MATCHES, MATCH_EVENTS, MATCH_ACTIONS, MATCHMAKING_QUEUE, AUDIT_LOGS} <= collections

    async def _indexes(collection):
        return {ix["name"]: ix async for ix in mongo_db[collection].list_indexes()}

    matches_indexes = await _indexes(MATCHES)
    assert matches_indexes["ux_match_id"]["unique"] is True
    assert matches_indexes["ux_invite_code"]["unique"] is True
    assert matches_indexes["ux_invite_code"].get("sparse") is True
    assert "ix_player_ids" in matches_indexes
    assert "ix_match_status" in matches_indexes
    assert "ix_match_mode_status" in matches_indexes

    event_indexes = await _indexes(MATCH_EVENTS)
    assert event_indexes["ux_match_event_seq"]["unique"] is True
    assert list(event_indexes["ux_match_event_seq"]["key"].items()) == [("match_id", 1), ("seq", 1)]

    action_indexes = await _indexes(MATCH_ACTIONS)
    assert action_indexes["ux_match_client_action"]["unique"] is True

    queue_indexes = await _indexes(MATCHMAKING_QUEUE)
    assert queue_indexes["ux_queue_player"]["unique"] is True
    assert "ix_queue_status_joined" in queue_indexes

    audit_indexes = await _indexes(AUDIT_LOGS)
    assert "ix_audit_match" in audit_indexes


async def test_repository_crud_cas_events_actions_queue_audit(mongo_db):
    repo = MongoMatchRepository(mongo_db)
    await repo.ensure_indexes()

    # --- matches ---
    await repo.insert_match(_minimal_match("m_1", invite_code="INVITE01", player_ids=("alice", "bob")))
    public_doc = _minimal_match("m_2", invite_code=None, player_ids=("carol",))
    await repo.insert_match(public_doc)
    # Sparse unique index allows multiple public matches without an invite_code field.
    await repo.insert_match(_minimal_match("m_3", invite_code=None, player_ids=("carol",)))

    got = await repo.get_match("m_1")
    assert got["revision"] == 0 and got["invite_code"] == "INVITE01"
    assert (await repo.get_match("m_missing")) is None
    assert (await repo.get_match_by_invite_code("invite01"))["match_id"] == "m_1"
    assert await repo.get_match_by_invite_code("NOPE") is None

    listed = await repo.list_matches_for_player("carol")
    assert {d["match_id"] for d in listed} == {"m_2", "m_3"}
    assert [d["match_id"] for d in await repo.list_active_matches()] == ["m_1", "m_2", "m_3"]

    # Optimistic CAS on revision.
    assert await repo.update_match("m_1", 99, {"status": "COMPLETED"}) is False
    assert await repo.update_match("m_1", 0, {"status": "COMPLETED", "termination_reason": "ADMIN"}) is True
    after = await repo.get_match("m_1")
    assert after["revision"] == 1
    assert after["status"] == "COMPLETED" and after["termination_reason"] == "ADMIN"
    assert await repo.update_match("m_1", 0, {"status": "IN_PROGRESS"}) is False
    assert [d["match_id"] for d in await repo.list_active_matches()] == ["m_2", "m_3"]

    # --- events ---
    created_at = datetime.now(timezone.utc)
    events = [
        {"match_id": "m_1", "seq": i, "type": f"E{i}", "payload": {"i": i}, "state_version": 1, "created_at": created_at}
        for i in (1, 2, 3)
    ]
    await repo.insert_events(events)
    await repo.insert_events([])  # no-op
    evs = await repo.get_events("m_1")
    assert [e["seq"] for e in evs] == [1, 2, 3]
    assert [e["seq"] for e in await repo.get_events("m_1", since_seq=1)] == [2, 3]
    with pytest.raises(Exception):
        await repo.insert_events([{**events[2], "seq": 3}])

    # --- idempotency actions ---
    action_doc = {
        "match_id": "m_1",
        "client_action_id": "key-1",
        "actor_player_id": "alice",
        "action": "roll_dice",
        "payload": {},
        "status": "pending",
        "response": None,
        "state_version": 1,
        "created_at": created_at,
    }
    assert await repo.insert_action(action_doc) is True
    assert await repo.insert_action(action_doc) is False
    pending = await repo.get_action("m_1", "key-1")
    assert pending["status"] == "pending" and pending["response"] is None
    await repo.complete_action("m_1", "key-1", {"ok": True}, 2)
    done = await repo.get_action("m_1", "key-1")
    assert done["status"] == "completed" and done["response"] == {"ok": True} and done["state_version"] == 2
    # delete_action only removes pending records.
    await repo.delete_action("m_1", "key-1")
    assert await repo.get_action("m_1", "key-1") is not None
    paused = {**action_doc, "client_action_id": "key-2"}
    await repo.insert_action(paused)
    await repo.delete_action("m_1", "key-2")
    assert await repo.get_action("m_1", "key-2") is None
    assert await repo.get_action("m_2", "key-1") is None

    # --- matchmaking queue ---
    base = T0
    for i, pid in enumerate(("p1", "p2", "p3")):
        await repo.upsert_queue_entry(
            {
                "player_id": pid,
                "display_name": pid,
                "team_count": 2,
                "friendly_fire": False,
                "time_limit_seconds": 5400,
                "status": "waiting",
                "match_id": None,
                "joined_at": base + timedelta(seconds=i),
                "updated_at": base + timedelta(seconds=i),
                "revision": 0,
            }
        )
    waiting = await repo.list_waiting_queue()
    assert [e["player_id"] for e in waiting] == ["p1", "p2", "p3"]
    assert await repo.claim_queue_entries(["p1", "p2"], "m_mm1") is True
    assert await repo.claim_queue_entries(["p1", "p3"], "m_mm2") is False
    claim1 = await repo.get_queue_entry("p1")
    assert claim1["status"] == "matching" and claim1["match_id"] == "m_mm1"
    assert [e["player_id"] for e in await repo.list_waiting_queue()] == ["p3"]
    await repo.release_queue_entries("m_mm1")
    assert [e["player_id"] for e in await repo.list_waiting_queue()] == ["p1", "p2", "p3"]
    assert await repo.claim_queue_entries(["p1", "p2"], "m_mm1") is True
    await repo.mark_queue_entries_matched("m_mm1")
    matched = await repo.get_queue_entry("p1")
    assert matched["status"] == "matched" and matched["match_id"] == "m_mm1"
    assert await repo.cancel_queue_entry("p1") is False
    assert await repo.cancel_queue_entry("p3") is True
    assert (await repo.get_queue_entry("p3"))["status"] == "cancelled"
    assert [e["player_id"] for e in await repo.list_waiting_queue()] == []

    # --- audit ---
    await repo.append_audit({"match_id": "m_1", "actor_id": "alice", "action": "ROOM_CREATED", "details": {}, "created_at": created_at})
    await repo.append_audit({"match_id": "m_1", "actor_id": "alice", "action": "MATCH_STARTED", "details": {"x": 1}, "created_at": created_at + timedelta(seconds=1)})
    await repo.append_audit({"match_id": "m_2", "actor_id": "carol", "action": "PUBLIC_MATCH_CREATED", "details": {}, "created_at": created_at})
    audit_m1 = await repo.list_audit("m_1")
    assert [a["action"] for a in audit_m1] == ["ROOM_CREATED", "MATCH_STARTED"]
    assert len(await repo.list_audit()) == 3


async def test_service_persists_end_to_end_and_resumes_after_restart(mongo_db):
    repo1 = MongoMatchRepository(mongo_db)
    clock_box = {"now": T0}
    engine1 = ArenaEngine(dice=ScriptedDice([6, 3]))
    service1 = MatchService(
        repo1,
        engine=engine1,
        clock=lambda: clock_box["now"],
        seed_factory=lambda: 555,
    )
    room = await service1.create_room(
        "alice",
        CreateMatchRequest(
            name="Mongo Room",
            friendly_fire=True,
            time_limit_seconds=600,
            teams=[
                {"house": "VALKYRIE", "players": [{"player_id": "alice", "display_name": "Alice"}]},
                {"house": "DRAKONIS", "players": [{}]},
            ],
        ),
    )
    match_id = room["match_id"]
    code = room["invite_code"]
    await service1.join_by_invite_code("bob", code, display_name="Bob")
    await service1.start_match("alice", match_id)

    roll = await service1.roll_dice(match_id, "alice", "r1", expected_version=1)
    assert roll["dice_value"] == 6
    move = await service1.move_token(match_id, "alice", "m1", token_index=0, expected_version=2)
    assert move["move"]["route"] == "BASE_EXIT" and move["bonus"]["granted"] is True
    roll2 = await service1.roll_dice(match_id, "alice", "r2", expected_version=3)
    assert roll2["dice_value"] == 3
    move2 = await service1.move_token(match_id, "alice", "m2", token_index=0, expected_version=4)
    assert move2["match"]["state_version"] == 5
    assert move2["match"]["state"]["current_player_id"] == "bob"
    assert move2["match"]["state"]["round_number"] == 1

    # Verify raw persisted collections.
    raw = await repo1.get_match(match_id)
    assert raw["status"] == "IN_PROGRESS" and raw["state_version"] == 5
    assert raw["config"]["seed"] == 555 and raw["config"]["friendly_fire"] is True
    assert raw["player_ids"] == ["alice", "bob"]
    events = await repo1.get_events(match_id)
    assert [e["seq"] for e in events] == list(range(1, raw["last_event_seq"] + 1))
    assert raw["last_event_seq"] == events[-1]["seq"]
    assert raw["last_event_seq"] > 5
    assert events[0]["type"] == "MatchStarted"
    assert events[3]["type"] == "DiceRolled" and events[3]["payload"]["dice"] == 6
    # Idempotent record persisted with response snapshot.
    stored_action = await repo1.get_action(match_id, "r1")
    assert stored_action["status"] == "completed"
    assert stored_action["response"]["dice_value"] == 6
    assert stored_action["actor_player_id"] == "alice"
    assert [a["action"] for a in await repo1.list_audit(match_id)] == [
        "ROOM_CREATED",
        "PLAYER_JOINED",
        "MATCH_STARTED",
    ]

    # --- simulate process restart: new repository + service on the same DB ---
    clock_box["now"] = T0 + timedelta(seconds=30)
    repo2 = MongoMatchRepository(mongo_db)
    service2 = MatchService(repo2, clock=lambda: clock_box["now"], seed_factory=lambda: 999)
    restored = await service2.get_match(match_id, "bob")
    assert restored["state_version"] == 5
    assert restored["state"]["current_player_id"] == "bob"
    assert restored["state"]["round_number"] == 1
    assert restored["state"]["version"] == 5
    restored_events = await service2.get_events(match_id, "alice")
    assert restored_events["last_event_seq"] == raw["last_event_seq"]
    assert len(restored_events["events"]) == raw["last_event_seq"]

    # Replay after restart is served from persisted idempotency record (no dice consumed).
    replay = await service2.roll_dice(match_id, "alice", "r1", expected_version=1)
    assert replay["replayed"] is True
    # The replay returns the stored response snapshot from when r1 originally ran.
    assert replay["dice_value"] == 6 and replay["match"]["state_version"] == 2
    assert replay["match"]["state"]["phase"] == "AWAITING_MOVE"
    assert (await service2.get_match(match_id, "alice"))["state_version"] == 5

    # Bob's turn works with the default deterministic server dice after restart.
    bob_roll = await service2.roll_dice(match_id, "bob", "b1", expected_version=5)
    assert bob_roll["replayed"] is False
    assert 1 <= bob_roll["dice_value"] <= 6
    assert bob_roll["match"]["state_version"] == 6
    after = await repo2.get_match(match_id)
    assert after["state_version"] == 6
    assert await repo2.get_action(match_id, "b1") is not None
    # Seed is fixed at creation; restarting did not alter config/rng history.
    assert after["config"]["seed"] == 555
    assert after["state"]["roll_count"] == 3


async def test_mongo_sweeper_time_limit_and_disconnect_persist(mongo_db, monkeypatch):
    # Isolate time-limit + reconnect persistence from the 60 s turn timeout.
    monkeypatch.setattr(settings, "turn_timeout_seconds", 100_000)
    repo = MongoMatchRepository(mongo_db)
    clock_box = {"now": T0}
    engine = ArenaEngine(dice=ScriptedDice([6, 2, 4, 1]))
    service = MatchService(repo, engine=engine, clock=lambda: clock_box["now"], seed_factory=lambda: 11)

    # --- time limit match ---
    room = await service.create_room(
        "alice",
        CreateMatchRequest(
            time_limit_seconds=30,
            teams=[
                {"house": "VALKYRIE", "players": [{"player_id": "alice"}]},
                {"house": "DRAKONIS", "players": [{"player_id": "bob"}]},
            ],
        ),
    )
    tl_id = room["match_id"]
    await service.start_match("alice", tl_id)
    await service.roll_dice(tl_id, "alice", "r1")

    # --- disconnect match (default 5400s cap, 60s reconnect window) ---
    room2 = await service.create_room(
        "carol",
        CreateMatchRequest(
            time_limit_seconds=5400,
            teams=[
                {"house": "NORTHWOLF", "players": [{"player_id": "carol"}]},
                {"house": "ELDERGROVE", "players": [{"player_id": "dave"}]},
            ],
        ),
    )
    dc_id = room2["match_id"]
    await service.start_match("carol", dc_id)
    await service.mark_offline(dc_id, "carol", now=T0 + timedelta(seconds=5))

    clock_box["now"] = T0 + timedelta(seconds=29)
    assert (await service.sweep()) == {"time_limit_terminated": [], "disconnect_skipped": []}

    clock_box["now"] = T0 + timedelta(seconds=30)
    result = await service.sweep()
    assert result["time_limit_terminated"] == [tl_id]
    tl_doc = await repo.get_match(tl_id)
    assert tl_doc["status"] == "COMPLETED" and tl_doc["termination_reason"] == "TIME_LIMIT"
    assert tl_doc["state"]["termination_reason"] == "TIME_LIMIT"
    assert tl_doc["state"]["termination_actor"] == "system"
    tl_audit = await repo.list_audit(tl_id)
    assert tl_audit[-1]["action"] == "MATCH_TERMINATED"
    assert tl_audit[-1]["details"]["reason"] == "TIME_LIMIT"
    tl_events = await repo.get_events(tl_id)
    assert tl_events[-1]["type"] == "MatchFinished"
    assert [e["seq"] for e in tl_events] == list(range(1, len(tl_events) + 1))

    # Disconnect skip at T0+65 (offline since T0+5, window 60s).
    clock_box["now"] = T0 + timedelta(seconds=64)
    assert (await service.sweep())["disconnect_skipped"] == []
    clock_box["now"] = T0 + timedelta(seconds=65)
    result = await service.sweep()
    assert result["disconnect_skipped"] == [dc_id]
    dc_doc = await repo.get_match(dc_id)
    assert dc_doc["state"]["current_player_id"] == "dave"
    assert dc_doc["state_version"] == 2
    assert "carol" in dc_doc["offline_since"]
    dc_audit = await repo.list_audit(dc_id)
    skip_entries = [a for a in dc_audit if a["action"] == "DISCONNECT_AUTO_SKIP"]
    assert len(skip_entries) == 1 and skip_entries[0]["actor_id"] == "system"
    dc_events = await repo.get_events(dc_id)
    assert any(e["type"] == "PlayerSkipped" and e["payload"]["reason"] == "DISCONNECT_TIMEOUT" for e in dc_events)

    # Fresh service instance observes the same terminal/skip state from MongoDB.
    service2 = MatchService(MongoMatchRepository(mongo_db), clock=lambda: clock_box["now"])
    assert (await service2.get_match(tl_id, "alice"))["status"] == "COMPLETED"
    assert (await service2.get_match(dc_id, "dave"))["state"]["current_player_id"] == "dave"
    assert (await service2.sweep()) == {"time_limit_terminated": [], "disconnect_skipped": []}


async def test_mongo_matchmaking_persists_balanced_public_match(mongo_db):
    repo = MongoMatchRepository(mongo_db)
    service = MatchService(repo, clock=lambda: T0, seed_factory=lambda: 321)
    q1 = await service.enqueue("p1", EnqueueRequest(team_count=2, display_name="P1"))
    assert q1["status"] == "waiting"
    q2 = await service.enqueue("p2", EnqueueRequest(team_count=2, display_name="P2"))
    assert q2["status"] == "matched"
    match_id = q2["match_id"]
    assert [t["house_id"] for t in q2["match"]["teams"]] == ["VALKYRIE", "ELDERGROVE"]
    assert [p["player_id"] for p in q2["match"]["players"]] == ["p1", "p2"]

    raw = await repo.get_match(match_id)
    assert raw["mode"] == "public"
    assert "invite_code" not in raw
    assert raw["status"] == "IN_PROGRESS"
    assert raw["state_version"] == 1
    assert (await repo.get_queue_entry("p1"))["status"] == "matched"
    assert (await repo.get_queue_entry("p2"))["status"] == "matched"
    assert [e["type"] for e in await repo.get_events(match_id)] == [
        "MatchStarted",
        "PlayerScheduled",
        "TurnStarted",
    ]
    assert [a["action"] for a in await repo.list_audit(match_id)] == ["PUBLIC_MATCH_CREATED"]

    # Another service instance sees the matched game through queue status.
    service2 = MatchService(MongoMatchRepository(mongo_db), clock=lambda: T0)
    status = await service2.queue_status("p1")
    assert status["status"] == "matched"
    assert status["match_id"] == match_id
    assert status["match"]["viewer_player_id"] == "p1"

    # 3-team public match uses H-1 balanced houses.
    for pid in ("a", "b", "c"):
        status = await service2.enqueue(pid, EnqueueRequest(team_count=3, display_name=pid.upper()))
    assert status["status"] == "matched"
    assert [t["house_id"] for t in status["match"]["teams"]] == [
        "VALKYRIE",
        "NORTHWOLF",
        "ARCANUM",
    ]

    # 6-team public match includes all houses exactly once.
    for pid in ("u1", "u2", "u3", "u4", "u5", "u6"):
        status = await service2.enqueue(pid, EnqueueRequest(team_count=6))
    assert status["status"] == "matched"
    assert [t["house_id"] for t in status["match"]["teams"]] == [
        "VALKYRIE",
        "DRAKONIS",
        "NORTHWOLF",
        "ELDERGROVE",
        "ARCANUM",
        "IRONCLAD",
    ]


async def test_mongo_cancel_is_conditional_and_excludes_cancelled(mongo_db):
    repo = MongoMatchRepository(mongo_db)
    await repo.ensure_indexes()
    doc = _minimal_match(
        match_id="m_cancel",
        invite_code="CANCEL01",
        player_ids=("alice", "bob"),
        status="LOBBY",
    )
    await repo.insert_match(doc)

    now = datetime.now(timezone.utc).replace(microsecond=0)
    fields = {
        "status": "CANCELLED",
        "cancelled_by": "alice",
        "cancelled_at": now,
        "cancellation_reason": "Waiting",
        "updated_at": now,
    }

    # Wrong host is rejected by the conditional filter and writes nothing.
    assert await repo.cancel_match("m_cancel", "bob", fields) is False
    unchanged = await repo.get_match("m_cancel")
    assert unchanged["status"] == "LOBBY"
    assert unchanged["revision"] == 0

    assert await repo.cancel_match("m_cancel", "alice", fields) is True
    stored = await repo.get_match("m_cancel")
    assert stored["status"] == "CANCELLED"
    assert stored["cancelled_by"] == "alice"
    assert stored["cancellation_reason"] == "Waiting"
    assert stored["cancelled_at"].replace(tzinfo=timezone.utc) == now
    assert stored["revision"] == 1

    # A second conditional update cannot overwrite metadata or bump revision.
    assert (
        await repo.cancel_match(
            "m_cancel", "alice", {**fields, "cancellation_reason": "Again"}
        )
        is False
    )
    stored = await repo.get_match("m_cancel")
    assert stored["revision"] == 1
    assert stored["cancellation_reason"] == "Waiting"

    # Cancelled arenas disappear from active recovery/index queries.
    assert await repo.find_active_match_for_player("alice") is None
    assert await repo.list_active_matches() == []
