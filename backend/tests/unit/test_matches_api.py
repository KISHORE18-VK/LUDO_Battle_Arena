"""Phase 6 REST API tests (FastAPI + httpx ASGI transport, in-memory service)."""

from __future__ import annotations

from datetime import datetime, timezone

import httpx
import pytest

from app.core.security import create_access_token
from app.game_engine.six_house import ArenaEngine, EngineDice, ScriptedDice
from app.main import create_app
from app.modules.matches import InMemoryMatchRepository, MatchService
from app.modules.matches.dependencies import get_match_service

T0 = datetime(2026, 12, 25, 12, 0, 0, tzinfo=timezone.utc)


def build_app(dice=None, *, seed=4242):
    repo = InMemoryMatchRepository()
    engine = ArenaEngine(dice=ScriptedDice(dice) if dice is not None else EngineDice())
    service = MatchService(
        repo,
        engine=engine,
        clock=lambda: T0,
        seed_factory=lambda: seed,
    )
    app = create_app()
    app.dependency_overrides[get_match_service] = lambda: service
    return app, service, repo


def headers(player_id: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(player_id)}"}


def client_for(app) -> httpx.AsyncClient:
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://testserver"
    )


PRIVATE_BODY = {
    "name": "Integration Room",
    "friendly_fire": True,
    "time_limit_seconds": 600,
    "host_display_name": "Alice",
    "teams": [
        {"house": "VALKYRIE", "players": [{"player_id": "alice", "display_name": "Alice"}]},
        {"house": "DRAKONIS", "players": [{}]},
        {"house": "NORTHWOLF", "players": [{}]},
    ],
}


async def test_board_meta_and_auth_requirements():
    app, _, _ = build_app()
    async with client_for(app) as client:
        board_resp = await client.get("/api/v1/game/board")
        assert board_resp.status_code == 200
        board = board_resp.json()["board"]
        assert board["version"] == "g2-balanced-60-v1"
        assert board["track_length"] == 60
        assert board["home_lane_length"] == 6
        assert board["total_route_positions"] == 66
        assert board["steps_start_to_finish"] == 65
        assert [h["id"] for h in board["houses"]] == [
            "VALKYRIE",
            "DRAKONIS",
            "NORTHWOLF",
            "ELDERGROVE",
            "ARCANUM",
            "IRONCLAD",
        ]
        assert [h["start_cell"] for h in board["houses"]] == [0, 10, 20, 30, 40, 50]
        assert [h["gateway_cell"] for h in board["houses"]] == [59, 9, 19, 29, 39, 49]
        assert board["safe_cells"] == [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]
        assert board["balanced_active_houses"] == {
            "2": [0, 3],
            "3": [0, 2, 4],
            "4": [0, 1, 3, 4],
            "5": [0, 1, 2, 3, 4],
            "6": [0, 1, 2, 3, 4, 5],
        }

        unauth = await client.post("/api/v1/matches", json=PRIVATE_BODY)
        assert unauth.status_code in (401, 403)
        assert (await client.get("/api/v1/matches")).status_code in (401, 403)
        assert (await client.get("/api/v1/matches/m_missing")).status_code in (401, 403)
        assert (await client.post("/api/v1/matchmaking/queue", json={})).status_code in (401, 403)
        bad_token = await client.get(
            "/api/v1/matches", headers={"Authorization": "Bearer not-a-real-token"}
        )
        assert bad_token.status_code == 401

        # Root/health endpoints remain available (no DB connection in this test app).
        root = await client.get("/")
        assert root.status_code == 200 and root.json()["status"] == "ok"


async def test_private_room_full_http_flow():
    app, service, repo = build_app(dice=[6, 3, 2, 1])
    alice, bob, carol, mallory = (headers(n) for n in ("alice", "bob", "carol", "mallory"))
    async with client_for(app) as client:
        created = await client.post("/api/v1/matches", json=PRIVATE_BODY, headers=alice)
        assert created.status_code == 201, created.text
        room = created.json()
        match_id = room["match_id"]
        code = room["invite_code"]
        assert room["status"] == "LOBBY"
        assert room["mode"] == "private"
        assert room["invite_code"] == code
        assert room["friendly_fire"] is True
        assert room["time_limit_seconds"] == 600
        assert room["teams"][0]["house_id"] == "VALKYRIE"
        assert room["teams"][0]["players"][0]["player_id"] == "alice"
        assert room["state"] is None

        preview = await client.get(f"/api/v1/matches/invite/{code.lower()}")
        assert preview.status_code == 200
        assert preview.json()["open_seats"] == 2
        assert preview.json()["total_seats"] == 3

        joined_bob = await client.post(
            "/api/v1/matches/join",
            json={"invite_code": code, "display_name": "Bob"},
            headers=bob,
        )
        assert joined_bob.status_code == 200 and joined_bob.json()["match_id"] == match_id
        joined_carol = await client.post(
            "/api/v1/matches/join",
            json={"invite_code": code, "team_id": "team_3", "display_name": "Carol"},
            headers=carol,
        )
        assert joined_carol.status_code == 200
        assert [p["player_id"] for p in joined_carol.json()["players"]] == [
            "alice",
            "bob",
            "carol",
        ]
        full = await client.post(
            "/api/v1/matches/join", json={"invite_code": code}, headers=mallory
        )
        assert full.status_code == 409 and full.json()["detail"]["code"] == "ROOM_FULL"

        forbidden_start = await client.post(
            f"/api/v1/matches/{match_id}/start", headers=bob
        )
        assert forbidden_start.status_code == 403
        assert forbidden_start.json()["detail"]["code"] == "HOST_ONLY"

        started = await client.post(f"/api/v1/matches/{match_id}/start", headers=alice)
        assert started.status_code == 200, started.text
        started_view = started.json()
        assert started_view["status"] == "IN_PROGRESS"
        assert started_view["state_version"] == 1
        assert started_view["state"]["phase"] == "AWAITING_ROLL"
        assert started_view["state"]["current_player_id"] == "alice"
        assert started_view["state"]["round_number"] == 1

        # Reads + membership.
        bob_view = await client.get(f"/api/v1/matches/{match_id}", headers=bob)
        assert bob_view.status_code == 200
        assert bob_view.json()["viewer_player_id"] == "bob"
        assert bob_view.json()["legal_moves"] == []
        denied = await client.get(f"/api/v1/matches/{match_id}", headers=mallory)
        assert denied.status_code == 403
        events0 = await client.get(f"/api/v1/matches/{match_id}/events", headers=bob)
        assert events0.status_code == 200
        assert [e["type"] for e in events0.json()["events"]] == [
            "MatchStarted",
            "PlayerScheduled",
            "TurnStarted",
        ]
        assert (
            await client.get(f"/api/v1/matches/{match_id}/audit", headers=mallory)
        ).status_code == 403
        audit = await client.get(f"/api/v1/matches/{match_id}/audit", headers=bob)
        assert [a["action"] for a in audit.json()["entries"]] == [
            "ROOM_CREATED",
            "PLAYER_JOINED",
            "PLAYER_JOINED",
            "MATCH_STARTED",
        ]

        mine = await client.get("/api/v1/matches", headers=alice)
        assert mine.status_code == 200
        assert [m["match_id"] for m in mine.json()["matches"]] == [match_id]
        assert (await client.get("/api/v1/matches", headers=mallory)).json() == {
            "matches": []
        }

        # Roll -> replay -> stale rejection -> move ->
        roll_body = {"client_action_id": "r1", "expected_version": 1}
        roll = await client.post(
            f"/api/v1/matches/{match_id}/actions/roll", json=roll_body, headers=alice
        )
        assert roll.status_code == 200, roll.text
        roll_data = roll.json()
        assert roll_data["replayed"] is False
        assert roll_data["dice_value"] == 6
        assert roll_data["match"]["state_version"] == 2
        assert roll_data["match"]["state"]["phase"] == "AWAITING_MOVE"
        assert len(roll_data["legal_moves"]) == 4
        assert len(roll_data["match"]["legal_moves"]) == 4
        events_after_roll = len(await repo.get_events(match_id))

        replay = await client.post(
            f"/api/v1/matches/{match_id}/actions/roll", json=roll_body, headers=alice
        )
        assert replay.status_code == 200
        assert replay.json()["replayed"] is True
        assert replay.json()["match"]["state_version"] == 2
        assert replay.json()["dice_value"] == 6
        assert len(await repo.get_events(match_id)) == events_after_roll

        stale = await client.post(
            f"/api/v1/matches/{match_id}/actions/skip",
            json={"client_action_id": "stale-1", "expected_version": 1},
            headers=alice,
        )
        assert stale.status_code == 409
        assert stale.json()["detail"]["code"] == "STALE_STATE"

        reused = await client.post(
            f"/api/v1/matches/{match_id}/actions/skip", json=roll_body, headers=alice
        )
        assert reused.status_code == 409
        assert reused.json()["detail"]["code"] == "IDEMPOTENCY_KEY_REUSED"

        wrong_actor = await client.post(
            f"/api/v1/matches/{match_id}/actions/move",
            json={"client_action_id": "bob-move", "token_index": 0},
            headers=bob,
        )
        assert wrong_actor.status_code == 403

        moved = await client.post(
            f"/api/v1/matches/{match_id}/actions/move",
            json={"client_action_id": "m1", "token_index": 0, "expected_version": 2},
            headers=alice,
        )
        assert moved.status_code == 200, moved.text
        moved_data = moved.json()
        assert moved_data["move"]["route"] == "BASE_EXIT"
        assert moved_data["bonus"]["granted"] is True
        assert moved_data["bonus"]["sources"] == ["SIX"]
        assert moved_data["match"]["state"]["phase"] == "AWAITING_ROLL"
        assert moved_data["match"]["state"]["current_player_id"] == "alice"
        assert moved_data["match"]["state_version"] == 3

        roll2 = await client.post(
            f"/api/v1/matches/{match_id}/actions/roll",
            json={"client_action_id": "r2", "expected_version": 3},
            headers=alice,
        )
        assert roll2.status_code == 200 and roll2.json()["dice_value"] == 3
        assert roll2.json()["legal_moves"][0]["route"] == "MAIN_TRACK"
        move2 = await client.post(
            f"/api/v1/matches/{match_id}/actions/move",
            json={"client_action_id": "m2", "token_index": 0, "expected_version": 4},
            headers=alice,
        )
        assert move2.status_code == 200
        state = move2.json()["match"]["state"]
        assert state["current_player_id"] == "bob"
        assert state["opportunity_number"] == 2
        assert move2.json()["match"]["state_version"] == 5

        turn_denied = await client.post(
            f"/api/v1/matches/{match_id}/actions/roll",
            json={"client_action_id": "alice-out-of-turn"},
            headers=alice,
        )
        assert turn_denied.status_code == 403

        later = await client.get(
            f"/api/v1/matches/{match_id}/events?since_seq=4", headers=bob
        )
        assert later.status_code == 200
        later_data = later.json()
        assert [e["seq"] for e in later_data["events"]] == list(
            range(5, later_data["last_event_seq"] + 1)
        )
        all_events = (await client.get(f"/api/v1/matches/{match_id}/events", headers=bob)).json()
        assert [e["seq"] for e in all_events["events"]] == list(
            range(1, all_events["last_event_seq"] + 1)
        )
        assert all_events["last_event_seq"] == state["last_event_seq"]


async def test_http_validation_errors_and_frozen_terminal_state():
    app, _, _ = build_app(dice=[6, 3, 4, 5, 1, 2])
    alice, bob, mallory = (headers(n) for n in ("alice", "bob", "mallory"))
    async with client_for(app) as client:
        # Unknown invite / match.
        assert (await client.get("/api/v1/matches/invite/NOPE1234")).status_code == 404
        assert (await client.get("/api/v1/matches/m_nope", headers=alice)).status_code == 404
        # Request schema validation.
        assert (
            await client.post("/api/v1/matches", json={"teams": []}, headers=alice)
        ).status_code == 422
        bad_house = await client.post(
            "/api/v1/matches",
            json={"teams": [{"house": "NOPE", "players": [{}]}, {"house": "DRAKONIS", "players": [{}]}]},
            headers=alice,
        )
        assert bad_house.status_code == 400
        assert bad_house.json()["detail"]["code"] == "UNKNOWN_HOUSE"

        created = await client.post(
            "/api/v1/matches",
            json={
                "teams": [
                    {"house": "VALKYRIE", "players": [{"player_id": "alice"}]},
                    {"house": "DRAKONIS", "players": [{}]},
                ]
            },
            headers=alice,
        )
        assert created.status_code == 201
        match_id = created.json()["match_id"]
        code = created.json()["invite_code"]
        bob_join = await client.post(
            "/api/v1/matches/join", json={"invite_code": code}, headers=bob
        )
        assert bob_join.status_code == 200

        # Moving before rolling is rejected with the engine error code.
        early = await client.post(
            f"/api/v1/matches/{match_id}/actions/move",
            json={"client_action_id": "early", "token_index": 0},
            headers=alice,
        )
        assert early.status_code == 409
        assert early.json()["detail"]["code"] == "MATCH_NOT_STARTED"
        assert "MATCH_NOT_STARTED" == early.json()["detail"]["code"]

        # Malformed action payloads.
        assert (
            await client.post(
                f"/api/v1/matches/{match_id}/actions/roll", json={}, headers=alice
            )
        ).status_code == 422
        await client.post(f"/api/v1/matches/{match_id}/start", headers=alice)
        early_move = await client.post(
            f"/api/v1/matches/{match_id}/actions/move",
            json={"client_action_id": "early", "token_index": 0},
            headers=alice,
        )
        assert early_move.status_code == 400
        assert early_move.json()["detail"]["code"] == "NO_PENDING_ROLL"
        bad_index = await client.post(
            f"/api/v1/matches/{match_id}/actions/move",
            json={"client_action_id": "bad-index", "token_index": 9},
            headers=alice,
        )
        assert bad_index.status_code == 422

        # ADMIN termination: host only, explicit, audited, frozen.
        denied = await client.post(
            f"/api/v1/matches/{match_id}/actions/terminate",
            json={"client_action_id": "term-bob", "reason": "ADMIN"},
            headers=bob,
        )
        assert denied.status_code == 403 and denied.json()["detail"]["code"] == "HOST_ONLY"
        term_body = {"client_action_id": "term-1", "reason": "ADMIN", "expected_version": 1}
        terminated = await client.post(
            f"/api/v1/matches/{match_id}/actions/terminate", json=term_body, headers=alice
        )
        assert terminated.status_code == 200, terminated.text
        term_data = terminated.json()
        assert term_data["match"]["status"] == "COMPLETED"
        assert term_data["match"]["state"]["termination_reason"] == "ADMIN"
        assert term_data["match"]["state"]["termination_actor"] == "alice"
        assert len(term_data["match"]["state"]["placements"]) == 2
        assert any(e["type"] == "MatchFinished" for e in term_data["events"])

        # Replaying the same key returns the stored terminal outcome (idempotent).
        replayed = await client.post(
            f"/api/v1/matches/{match_id}/actions/terminate", json=term_body, headers=alice
        )
        assert replayed.status_code == 200 and replayed.json()["replayed"] is True
        assert replayed.json()["match"]["status"] == "COMPLETED"

        # Any new action is rejected on the frozen match.
        frozen = await client.post(
            f"/api/v1/matches/{match_id}/actions/roll",
            json={"client_action_id": "after-term"},
            headers=bob,
        )
        assert frozen.status_code == 409 and frozen.json()["detail"]["code"] == "MATCH_COMPLETE"
        # The match is still readable for history/placements.
        final_view = await client.get(f"/api/v1/matches/{match_id}", headers=mallory)
        assert final_view.status_code == 403
        final_view = await client.get(f"/api/v1/matches/{match_id}", headers=bob)
        assert final_view.status_code == 200
        assert final_view.json()["status"] == "COMPLETED"
        assert final_view.json()["state"]["placements"][0]["place"] == 1


async def test_matchmaking_http_endpoints():
    app, service, _ = build_app()
    alice, bob, carol = (headers(n) for n in ("alice", "bob", "carol"))
    async with client_for(app) as client:
        queued = await client.post(
            "/api/v1/matchmaking/queue",
            json={"team_count": 2, "display_name": "Alice"},
            headers=alice,
        )
        assert queued.status_code == 200, queued.text
        assert queued.json()["status"] == "waiting"
        assert queued.json()["position"] == 1
        status = await client.get("/api/v1/matchmaking/status", headers=alice)
        assert status.status_code == 200 and status.json()["status"] == "waiting"
        cancelled = await client.request("DELETE", "/api/v1/matchmaking/queue", headers=alice)
        assert cancelled.status_code == 200 and cancelled.json()["status"] == "cancelled"
        assert (await client.get("/api/v1/matchmaking/status", headers=alice)).json()["status"] == "idle"

        await client.post("/api/v1/matchmaking/queue", json={"team_count": 2}, headers=alice)
        matched = await client.post(
            "/api/v1/matchmaking/queue",
            json={"team_count": 2, "display_name": "Bob"},
            headers=bob,
        )
        assert matched.status_code == 200, matched.text
        matched_data = matched.json()
        assert matched_data["status"] == "matched"
        match_id = matched_data["match_id"]
        view = matched_data["match"]
        assert view["mode"] == "public"
        assert view["invite_code"] is None
        assert [t["house_id"] for t in view["teams"]] == ["VALKYRIE", "ELDERGROVE"]
        assert [p["player_id"] for p in view["players"]] == ["alice", "bob"]
        assert view["state"]["current_player_id"] == "alice"
        assert view["friendly_fire"] is False

        alice_status = await client.get("/api/v1/matchmaking/status", headers=alice)
        assert alice_status.json()["status"] == "matched"
        assert alice_status.json()["match_id"] == match_id
        assert alice_status.json()["match"]["viewer_player_id"] == "alice"
        assert (await client.get(f"/api/v1/matches/{match_id}", headers=bob)).status_code == 200
        assert (await client.get(f"/api/v1/matches/{match_id}", headers=carol)).status_code == 403
        cancel_matched = await client.request(
            "DELETE", "/api/v1/matchmaking/queue", headers=alice
        )
        assert cancel_matched.status_code == 409
        assert cancel_matched.json()["detail"]["code"] == "ALREADY_MATCHED"

        bad = await client.post(
            "/api/v1/matchmaking/queue", json={"team_count": 7}, headers=carol
        )
        assert bad.status_code == 422


async def test_http_roll_and_skip_actions_on_active_match():
    app, _, _ = build_app(dice=[2, 4, 6])
    alice, bob = headers("alice"), headers("bob")
    async with client_for(app) as client:
        created = await client.post(
            "/api/v1/matches",
            json={
                "teams": [
                    {"house": "VALKYRIE", "players": [{"player_id": "alice"}]},
                    {"house": "DRAKONIS", "players": [{"player_id": "bob"}]},
                ]
            },
            headers=alice,
        )
        match_id = created.json()["match_id"]
        await client.post(f"/api/v1/matches/{match_id}/start", headers=alice)

        # Roll 2 with all tokens in base: no legal move -> opportunity auto-ends.
        roll = await client.post(
            f"/api/v1/matches/{match_id}/actions/roll",
            json={"client_action_id": "auto-end"},
            headers=alice,
        )
        assert roll.status_code == 200
        data = roll.json()
        assert data["dice_value"] == 2
        assert data["legal_moves"] == []
        assert data["match"]["state"]["current_player_id"] == "bob"
        assert data["match"]["state"]["opportunity_number"] == 2
        assert any(e["type"] == "OpportunityEnded" for e in data["events"])

        skip = await client.post(
            f"/api/v1/matches/{match_id}/actions/skip",
            json={"client_action_id": "skip-bob", "expected_version": 2},
            headers=bob,
        )
        assert skip.status_code == 200
        skip_data = skip.json()
        assert skip_data["match"]["state"]["current_player_id"] == "alice"
        assert skip_data["match"]["state"]["opportunity_number"] == 3
        assert skip_data["match"]["state_version"] == 3
        assert any(e["type"] == "PlayerSkipped" for e in skip_data["events"])


async def test_active_match_recovery_is_authenticated_and_membership_checked():
    app, _, repo = build_app(dice=[6])
    alice, mallory = headers("alice"), headers("mallory")
    recovery_room = {
        "name": "Recovery Room",
        "teams": [
            {"house": "VALKYRIE", "players": [{"player_id": "alice"}]},
            {"house": "DRAKONIS", "players": [{"player_id": "bob"}]},
        ],
    }
    async with client_for(app) as client:
        created = await client.post("/api/v1/matches", json=recovery_room, headers=alice)
        match_id = created.json()["match_id"]
        second = await client.post("/api/v1/matches", json=recovery_room, headers=alice)
        second_match_id = second.json()["match_id"]

        denied = await client.get("/api/v1/matches/me/active", headers=mallory)
        assert denied.status_code == 200 and denied.json() == {"status": "none"}
        unauth = await client.get("/api/v1/matches/me/active")
        assert unauth.status_code in (401, 403)

        lobby = await client.get("/api/v1/matches/me/active", headers=alice)
        assert lobby.status_code == 200
        assert lobby.json()["status"] == "lobby"
        # Equal timestamps resolve consistently by ascending match ID.
        assert lobby.json()["match"]["match_id"] == min(match_id, second_match_id)
        assert lobby.json()["match"]["state"] is None

        # A genuinely newer update takes priority over the deterministic tie-break.
        repo.matches[match_id]["updated_at"] = T0.replace(second=1)
        lobby = await client.get("/api/v1/matches/me/active", headers=alice)
        assert lobby.json()["match"]["match_id"] == match_id

        started = await client.post(f"/api/v1/matches/{match_id}/start", headers=alice)
        assert started.status_code == 200
        repo.matches[match_id]["updated_at"] = T0.replace(second=2)
        restored = await client.get("/api/v1/matches/me/active", headers=alice)
        assert restored.json()["status"] == "in_progress"
        assert restored.json()["match"]["state"] == started.json()["state"]

        # Completed results can be recovered by a valid hint only when no
        # lobby/live match takes priority. Cancelled/expired states are not
        # revived as active sessions.
        repo.matches[match_id]["status"] = "COMPLETED"
        repo.matches[second_match_id]["status"] = "CANCELLED"
        cancelled = await client.get(
            f"/api/v1/matches/me/active?match_id={second_match_id}", headers=alice
        )
        assert cancelled.json() == {"status": "none"}
        completed = await client.get(
            f"/api/v1/matches/me/active?match_id={match_id}", headers=alice
        )
        assert completed.json()["status"] == "completed"
        repo.matches[second_match_id]["status"] = "EXPIRED"
        expired = await client.get(
            f"/api/v1/matches/me/active?match_id={second_match_id}", headers=alice
        )
        assert expired.json() == {"status": "none"}

        forbidden_hint = await client.get(
            f"/api/v1/matches/me/active?match_id={match_id}", headers=mallory
        )
        assert forbidden_hint.status_code == 403
        missing_hint = await client.get(
            "/api/v1/matches/me/active?match_id=missing", headers=alice
        )
        assert missing_hint.status_code == 404

async def test_cancel_arena_http_contract_and_recovery():
    app, service, repo = build_app()
    alice, bob, carol, mallory = (
        headers(name) for name in ("alice", "bob", "carol", "mallory")
    )
    room_body = {
        "name": "Cancel HTTP Room",
        "teams": [
            {"house": "VALKYRIE", "players": [{"player_id": "alice", "display_name": "Alice"}]},
            {"house": "DRAKONIS", "players": [{}]},
        ],
    }
    async with client_for(app) as client:
        created = await client.post("/api/v1/matches", json=room_body, headers=alice)
        assert created.status_code == 201, created.text
        room = created.json()
        match_id = room["match_id"]
        code = room["invite_code"]
        joined = await client.post(
            "/api/v1/matches/join",
            json={"invite_code": code, "display_name": "Bob"},
            headers=bob,
        )
        assert joined.status_code == 200, joined.text

        unauth = await client.post(f"/api/v1/matches/{match_id}/cancel")
        assert unauth.status_code in (401, 403)
        non_host = await client.post(f"/api/v1/matches/{match_id}/cancel", headers=bob)
        assert non_host.status_code == 403
        assert non_host.json()["detail"]["code"] == "HOST_ONLY"
        outsider = await client.post(f"/api/v1/matches/{match_id}/cancel", headers=mallory)
        assert outsider.status_code == 403
        missing = await client.post("/api/v1/matches/m_missing/cancel", headers=alice)
        assert missing.status_code == 404
        assert (await client.get(f"/api/v1/matches/{match_id}", headers=alice)).json()[
            "status"
        ] == "LOBBY"

        cancelled = await client.post(
            f"/api/v1/matches/{match_id}/cancel",
            json={"reason": "Not enough players"},
            headers=alice,
        )
        assert cancelled.status_code == 200, cancelled.text
        body = cancelled.json()
        assert body["status"] == "CANCELLED"
        assert body["cancelled_by"] == "alice"
        assert body["cancelled_at"] == T0.isoformat()
        assert body["cancellation_reason"] == "Not enough players"

        duplicate = await client.post(
            f"/api/v1/matches/{match_id}/cancel", headers=alice
        )
        assert duplicate.status_code == 200
        assert duplicate.json()["status"] == "CANCELLED"
        assert duplicate.json()["cancelled_at"] == body["cancelled_at"]
        assert duplicate.json()["cancellation_reason"] == "Not enough players"

        preview = await client.get(f"/api/v1/matches/invite/{code}")
        assert preview.status_code == 200
        assert preview.json()["status"] == "CANCELLED"

        late_join = await client.post(
            "/api/v1/matches/join", json={"invite_code": code}, headers=carol
        )
        assert late_join.status_code == 409
        assert late_join.json()["detail"]["code"] == "ROOM_NOT_IN_LOBBY"
        start = await client.post(f"/api/v1/matches/{match_id}/start", headers=alice)
        assert start.status_code == 409
        assert start.json()["detail"]["code"] == "ROOM_CLOSED"

        active = await client.get("/api/v1/matches/me/active", headers=alice)
        assert active.json() == {"status": "none"}
        listed = await client.get("/api/v1/matches", headers=alice)
        assert listed.json()["matches"][0]["status"] == "CANCELLED"
        audit = await client.get(f"/api/v1/matches/{match_id}/audit", headers=bob)
        assert audit.status_code == 200
        assert audit.json()["entries"][-1]["action"] == "ARENA_CANCELLED"
        assert (
            await client.get(f"/api/v1/matches/{match_id}/audit", headers=mallory)
        ).status_code == 403

        # A started arena cannot be cancelled; cancellation is only for waiting.
        second = await client.post(
            "/api/v1/matches",
            json={
                "teams": [
                    {"house": "VALKYRIE", "players": [{"player_id": "alice"}]},
                    {"house": "DRAKONIS", "players": [{"player_id": "bob"}]},
                ]
            },
            headers=alice,
        )
        second_id = second.json()["match_id"]
        started = await client.post(f"/api/v1/matches/{second_id}/start", headers=alice)
        assert started.status_code == 200
        rejected = await client.post(f"/api/v1/matches/{second_id}/cancel", headers=alice)
        assert rejected.status_code == 409
        assert rejected.json()["detail"]["code"] == "MATCH_NOT_CANCELLABLE"
        assert (await client.get(f"/api/v1/matches/{second_id}", headers=alice)).json()[
            "status"
        ] == "IN_PROGRESS"


async def test_private_room_bot_seats_and_host_add_bot_endpoint():
    app, service, repo = build_app(dice=[2, 6, 2])
    service._bot_roll_delay = 0.0
    service._bot_move_delay = 0.0
    alice, bob = headers("alice"), headers("bob")
    async with client_for(app) as client:
        created = await client.post(
            "/api/v1/matches",
            json={
                "teams": [
                    {"house": "VALKYRIE", "players": [{}, {}]},
                    {
                        "house": "DRAKONIS",
                        "players": [{"is_bot": True, "display_name": "Robby"}],
                    },
                ]
            },
            headers=alice,
        )
        assert created.status_code == 201, created.text
        room = created.json()
        match_id = room["match_id"]
        assert room["teams"][0]["seats"][0]["player_id"] == "alice"
        assert room["teams"][0]["seats"][1]["filled"] is False
        reserve = room["teams"][1]["seats"][0]
        assert reserve["is_bot"] is True
        assert reserve["player_id"].startswith("bot_")
        assert reserve["display_name"] == "Robby"

        added = await client.post(
            f"/api/v1/matches/{match_id}/bots",
            json={"team_id": "team_1", "seat": 1},
            headers=alice,
        )
        assert added.status_code == 200, added.text
        added_body = added.json()
        seat = next(
            s for s in added_body["teams"][0]["seats"] if s["seat"] == 1
        )
        assert seat["filled"] is True
        assert seat["is_bot"] is True
        assert seat["player_id"].startswith("bot_")
        assert seat["display_name"].startswith("AI Bot")
        assert len(added_body["players"]) == 3

        full = await client.post(f"/api/v1/matches/{match_id}/bots", headers=alice)
        assert full.status_code == 409
        assert full.json()["detail"]["code"] == "ROOM_FULL"

        forbidden = await client.post(
            f"/api/v1/matches/{match_id}/bots",
            json={"team_id": "team_1"},
            headers=bob,
        )
        assert forbidden.status_code == 403
        assert forbidden.json()["detail"]["code"] == "HOST_ONLY"

        started = await client.post(
            f"/api/v1/matches/{match_id}/start", headers=alice
        )
        assert started.status_code == 200, started.text
        state = started.json()["state"]
        bot_players = [
            player
            for team in state["teams"]
            for player in team["players"]
            if player["is_bot"]
        ]
        assert len(bot_players) == 2
        assert all(player["id"].startswith("bot_") for player in bot_players)
        # Online AI turns are paced by the background runner; cleanup in tests.
        await service.wait_for_bots(match_id)
        doc = await repo.get_match(match_id)
        assert len(doc["bot_player_ids"]) == 2

        late = await client.post(f"/api/v1/matches/{match_id}/bots", headers=alice)
        assert late.status_code == 409
        assert late.json()["detail"]["code"] == "ROOM_NOT_IN_LOBBY"
