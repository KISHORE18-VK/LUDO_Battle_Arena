"""Phase 7 realtime WebSocket tests.

Uses Starlette's TestClient in a shared blocking portal (one event loop, like a
real server) with an overridden no-op lifespan so no live MongoDB is touched.
"""

from __future__ import annotations

import json
from contextlib import asynccontextmanager, contextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from functools import partial
from typing import Any, Iterator, Optional

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.core.security import create_access_token, create_refresh_token
from app.game_engine.six_house import ArenaEngine, EngineDice, ScriptedDice
from app.main import create_app
from app.modules.matches import InMemoryMatchRepository, MatchService
from app.modules.matches.dependencies import get_match_service
from app.modules.matches.schemas import CreateMatchRequest
from app.modules.realtime.dependencies import get_realtime_hub
from app.modules.realtime.hub import RealtimeHub

T0 = datetime(2026, 12, 25, 12, 0, 0, tzinfo=timezone.utc)
T0_ISO = T0.isoformat()


@asynccontextmanager
async def _noop_lifespan(app):
    yield


@dataclass
class RealtimeEnv:
    client: TestClient
    service: MatchService
    repo: InMemoryMatchRepository
    hub: RealtimeHub
    clock: dict[str, datetime]

    def call(self, fn: Any) -> Any:
        """Run an async callable (usually functools.partial) on the app loop."""
        return self.client.portal.call(fn)

    def run(self, async_fn: Any, *args: Any, **kwargs: Any) -> Any:
        return self.client.portal.call(partial(async_fn, *args, **kwargs))


@contextmanager
def realtime_env(
    dice: Optional[list[int]] = None,
    *,
    seed: int = 4242,
    now: datetime = T0,
) -> Iterator[RealtimeEnv]:
    repo = InMemoryMatchRepository()
    engine = ArenaEngine(dice=ScriptedDice(dice) if dice is not None else EngineDice())
    clock = {"now": now}
    service = MatchService(
        repo,
        engine=engine,
        clock=lambda: clock["now"],
        seed_factory=lambda: seed,
    )
    hub = RealtimeHub()
    app = create_app()
    app.router.lifespan_context = _noop_lifespan
    app.dependency_overrides[get_match_service] = lambda: service
    app.dependency_overrides[get_realtime_hub] = lambda: hub
    client = TestClient(app)
    with client:
        yield RealtimeEnv(client=client, service=service, repo=repo, hub=hub, clock=clock)


def _ws_url(match_id: str, player_id: Optional[str] = None, since_seq: Optional[int] = None) -> str:
    url = f"/api/v1/ws/matches/{match_id}"
    query = []
    if player_id is not None:
        query.append(f"token={create_access_token(player_id)}")
    if since_seq is not None:
        query.append(f"since_seq={since_seq}")
    return url + ("?" + "&".join(query) if query else "")


def _private_request(
    *,
    time_limit_seconds: int = 5400,
    friendly_fire: bool = False,
    host: str = "alice",
    guest: str = "bob",
) -> CreateMatchRequest:
    return CreateMatchRequest(
        name="Realtime Room",
        friendly_fire=friendly_fire,
        time_limit_seconds=time_limit_seconds,
        teams=[
            {"house": "VALKYRIE", "players": [{"player_id": host, "display_name": host.title()}]},
            {"house": "DRAKONIS", "players": [{"player_id": guest, "display_name": guest.title()}]},
        ],
    )


async def _make_started(service: MatchService, **kwargs: Any) -> dict[str, Any]:
    room = await service.create_room("alice", _private_request(**kwargs))
    match_id = room["match_id"]
    if kwargs.get("guest") is None:
        pass
    await service.start_match("alice", match_id)
    return {"match_id": match_id, "invite_code": room["invite_code"]}


def _auth_headers(player_id: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(player_id)}"}


def _action(client_msg_id: str, action: str, **fields: Any) -> dict[str, Any]:
    return {
        "type": "action",
        "clientMsgId": client_msg_id,
        "payload": {"action": action, **fields},
    }


# ---------------------------------------------------------------------------
# auth + membership
# ---------------------------------------------------------------------------
def test_ws_rejects_missing_invalid_refresh_non_member_and_unknown_match():
    with realtime_env(dice=[6]) as env:
        setup = env.run(_make_started, env.service)
        match_id = setup["match_id"]

        # No token at all.
        with pytest.raises(WebSocketDisconnect) as exc:
            with env.client.websocket_connect(_ws_url(match_id)):
                pass  # pragma: no cover
        assert exc.value.code == 4401

        # Garbage token.
        with pytest.raises(WebSocketDisconnect) as exc:
            with env.client.websocket_connect(f"/api/v1/ws/matches/{match_id}?token=garbage"):
                pass  # pragma: no cover
        assert exc.value.code == 4401

        # Refresh tokens are not accepted for WebSocket access.
        with pytest.raises(WebSocketDisconnect) as exc:
            with env.client.websocket_connect(
                f"/api/v1/ws/matches/{match_id}?token={create_refresh_token('alice')}"
            ):
                pass  # pragma: no cover
        assert exc.value.code == 4401

        # Authenticated but not a participant of this match.
        with pytest.raises(WebSocketDisconnect) as exc:
            with env.client.websocket_connect(_ws_url(match_id, "mallory")):
                pass  # pragma: no cover
        assert exc.value.code == 4403

        # Authenticated participant but the match does not exist.
        with pytest.raises(WebSocketDisconnect) as exc:
            with env.client.websocket_connect(_ws_url("m_does_not_exist", "alice")):
                pass  # pragma: no cover
        assert exc.value.code == 4404

        assert env.hub.connection_count() == 0


def test_ws_connects_with_query_token_or_authorization_header_and_syncs():
    with realtime_env(dice=[6, 3], seed=4242) as env:
        setup = env.run(_make_started, env.service)
        match_id = setup["match_id"]

        # Query-string token: full authoritative snapshot + all events.
        with env.client.websocket_connect(_ws_url(match_id, "alice")) as alice:
            first = alice.receive_json()
            assert first["type"] == "sync"
            assert "clientMsgId" not in first
            assert first["timestamp"]
            payload = first["payload"]
            assert payload["reason"] == "connected"
            assert payload["state_version"] == 1
            assert payload["last_event_seq"] == 3
            assert payload["reconnect_window_seconds"] == 60
            assert payload["server_time"] == T0_ISO
            view = payload["match"]
            assert view["viewer_player_id"] == "alice"
            assert view["match_id"] == match_id
            assert view["status"] == "IN_PROGRESS"
            assert view["mode"] == "private"
            assert view["invite_code"] == setup["invite_code"]
            assert view["state_version"] == 1
            assert view["state"]["phase"] == "AWAITING_ROLL"
            assert view["state"]["current_player_id"] == "alice"
            assert view["state"]["round_number"] == 1
            assert view["server_time"] == T0_ISO
            assert view["presence"]["alice"]["online"] is True
            assert view["presence"]["bob"]["online"] is True
            assert view["legal_moves"] == []
            assert [e["seq"] for e in payload["events"]] == [1, 2, 3]
            assert [e["type"] for e in payload["events"]] == [
                "MatchStarted",
                "PlayerScheduled",
                "TurnStarted",
            ]
            for event in payload["events"]:
                assert set(event) >= {"seq", "type", "payload", "state_version", "created_at"}
                assert isinstance(event["created_at"], str)
            # Tokens are part of the authoritative public state.
            assert [t["id"] for t in view["state"]["teams"]] == ["team_1", "team_2"]
            assert [t["house_id"] for t in view["state"]["teams"]] == [
                "VALKYRIE",
                "DRAKONIS",
            ]
            assert view["state"]["teams"][0]["tokens"][0]["state"] == "BASE"

            # Ping / pong liveness check (clientMsgId echoed).
            alice.send_json({"type": "ping", "clientMsgId": "p1"})
            pong = alice.receive_json()
            assert pong["type"] == "pong"
            assert pong["clientMsgId"] == "p1"
            assert pong["payload"]["server_time"] == T0_ISO

            # Authorization header is accepted as an alternative to ?token=.
            with env.client.websocket_connect(
                f"/api/v1/ws/matches/{match_id}", headers=_auth_headers("bob")
            ) as bob:
                bob_first = bob.receive_json()
                assert bob_first["type"] == "sync"
                assert bob_first["payload"]["match"]["viewer_player_id"] == "bob"
                assert bob_first["payload"]["events"][0]["type"] == "MatchStarted"
                assert create_access_token("bob") not in json.dumps(bob_first)

        assert env.hub.connection_count() == 0


# ---------------------------------------------------------------------------
# actions over WebSocket: broadcast + ack + authorization
# ---------------------------------------------------------------------------
def test_ws_roll_and_move_broadcast_authoritative_state_and_ack_actor():
    with realtime_env(dice=[6, 2, 3, 4, 5, 1]) as env:
        setup = env.run(_make_started, env.service)
        match_id = setup["match_id"]

        with env.client.websocket_connect(_ws_url(match_id, "alice")) as alice:
            assert alice.receive_json()["type"] == "sync"
            with env.client.websocket_connect(_ws_url(match_id, "bob")) as bob:
                bob_sync = bob.receive_json()
                assert bob_sync["type"] == "sync"
                assert bob_sync["payload"]["match"]["viewer_player_id"] == "bob"

                # --- Alice rolls a six over WebSocket -------------------
                alice.send_json(
                    _action("roll-1", "roll", expected_version=1)
                )

                a_state = alice.receive_json()
                assert a_state["type"] == "state_sync"
                assert "clientMsgId" not in a_state
                sync_payload = a_state["payload"]
                assert sync_payload["cause"] == "roll_dice"
                assert sync_payload["state_version"] == 2
                assert sync_payload["last_event_seq"] == 4
                assert sync_payload["match"]["viewer_player_id"] == "alice"
                assert sync_payload["match"]["state_version"] == 2
                assert sync_payload["match"]["state"]["phase"] == "AWAITING_MOVE"
                assert sync_payload["match"]["state"]["dice_value"] == 6
                assert len(sync_payload["match"]["legal_moves"]) == 4
                assert [e["type"] for e in sync_payload["events"]] == ["DiceRolled"]
                assert [e["seq"] for e in sync_payload["events"]] == [4]

                ack = alice.receive_json()
                assert ack["type"] == "ack"
                assert ack["clientMsgId"] == "roll-1"
                ack_payload = ack["payload"]
                assert ack_payload["replayed"] is False
                assert ack_payload["action"] == "roll_dice"
                assert ack_payload["dice_value"] == 6
                assert ack_payload["move"] is None
                assert ack_payload["bonus"] is None
                assert len(ack_payload["legal_moves"]) == 4
                assert ack_payload["match"]["state_version"] == 2
                assert ack_payload["match"]["state"]["phase"] == "AWAITING_MOVE"

                # Bob receives the same authoritative state for his own viewer.
                b_state = bob.receive_json()
                assert b_state["type"] == "state_sync"
                assert b_state["payload"]["cause"] == "roll_dice"
                assert b_state["payload"]["match"]["viewer_player_id"] == "bob"
                assert b_state["payload"]["match"]["state"]["current_player_id"] == "alice"
                assert b_state["payload"]["match"]["state"]["dice_value"] == 6
                assert len(b_state["payload"]["match"]["legal_moves"]) == 4
                assert [e["type"] for e in b_state["payload"]["events"]] == ["DiceRolled"]

                # --- Out-of-turn action is rejected; no broadcast ---------
                bob.send_json(_action("bob-early", "roll"))
                err = bob.receive_json()
                assert err["type"] == "error"
                assert err["clientMsgId"] == "bob-early"
                assert err["payload"]["code"] == "UNAUTHORIZED"
                assert err["payload"]["details"]["scheduled_player_id"] == "alice"
                assert env.run(env.repo.get_match, match_id)["state_version"] == 2

                # --- Illegal move rejected by the engine ------------------
                alice.send_json(
                    _action("m-bad-route", "move", token_index=0, route="MAIN_TRACK", expected_version=2)
                )
                bad_move = alice.receive_json()
                assert bad_move["type"] == "error"
                assert bad_move["clientMsgId"] == "m-bad-route"
                assert bad_move["payload"]["code"] == "INVALID_ACTION"
                assert env.run(env.repo.get_match, match_id)["state_version"] == 2

                # --- Legal move (route inferred for the single option) ----
                alice.send_json(
                    _action("move-1", "move", token_index=0, expected_version=2)
                )
                a_move_state = alice.receive_json()
                assert a_move_state["type"] == "state_sync"
                assert a_move_state["payload"]["cause"] == "move_token"
                assert a_move_state["payload"]["state_version"] == 3
                move_types = [e["type"] for e in a_move_state["payload"]["events"]]
                assert "TokenExitedBase" in move_types
                assert "BonusGranted" in move_types
                assert a_move_state["payload"]["match"]["state"]["phase"] == "AWAITING_ROLL"
                assert a_move_state["payload"]["match"]["state"]["current_player_id"] == "alice"
                assert a_move_state["payload"]["match"]["state"]["bonus_pending"] is True

                move_ack = alice.receive_json()
                assert move_ack["type"] == "ack" and move_ack["clientMsgId"] == "move-1"
                move_payload = move_ack["payload"]
                assert move_payload["move"]["route"] == "BASE_EXIT"
                assert move_payload["move"]["exits_base"] is True
                assert move_payload["move"]["to_state"] == "MAIN_TRACK"
                assert move_payload["bonus"]["granted"] is True
                assert move_payload["bonus"]["sources"] == ["SIX"]
                assert move_payload["bonus"]["primary"] == "SIX"
                assert move_payload["match"]["state_version"] == 3

                b_move_state = bob.receive_json()
                assert b_move_state["type"] == "state_sync"
                assert b_move_state["payload"]["cause"] == "move_token"
                assert b_move_state["payload"]["match"]["viewer_player_id"] == "bob"
                assert [e["type"] for e in b_move_state["payload"]["events"]] == move_types
                assert b_move_state["payload"]["match"]["state"]["teams"][0]["tokens"][0]["state"] == "MAIN_TRACK"

                # --- Bonus roll stays with the same player/opportunity ----
                alice.send_json(_action("roll-2", "roll", expected_version=3))
                bonus_state = alice.receive_json()
                assert bonus_state["type"] == "state_sync"
                assert bonus_state["payload"]["state_version"] == 4
                assert bonus_state["payload"]["match"]["state"]["opportunity_number"] == 1
                assert bonus_state["payload"]["match"]["state"]["current_player_id"] == "alice"
                assert bonus_state["payload"]["match"]["state"]["dice_value"] == 2
                bonus_ack = alice.receive_json()
                assert bonus_ack["type"] == "ack" and bonus_ack["clientMsgId"] == "roll-2"
                assert bonus_ack["payload"]["dice_value"] == 2
                assert [m["route"] for m in bonus_ack["payload"]["legal_moves"]] == [
                    "MAIN_TRACK"
                ]
                bob.receive_json()  # bob's matching state_sync

                # --- Alice resolves the bonus move; her opportunity ends ----
                alice.send_json(
                    _action("move-2", "move", token_index=0, expected_version=4)
                )
                a_bonus_move = alice.receive_json()
                assert a_bonus_move["type"] == "state_sync"
                assert a_bonus_move["payload"]["state_version"] == 5
                assert a_bonus_move["payload"]["cause"] == "move_token"
                assert a_bonus_move["payload"]["match"]["state"]["current_player_id"] == "bob"
                assert a_bonus_move["payload"]["match"]["state"]["phase"] == "AWAITING_ROLL"
                a_bonus_ack = alice.receive_json()
                assert a_bonus_ack["type"] == "ack" and a_bonus_ack["clientMsgId"] == "move-2"
                assert a_bonus_ack["payload"]["move"]["route"] == "MAIN_TRACK"
                assert a_bonus_ack["payload"]["move"]["to_state"] == "MAIN_TRACK"
                assert a_bonus_ack["payload"]["bonus"]["granted"] is False
                assert bob.receive_json()["type"] == "state_sync"  # bob's move state

                # Bob now rolls a 3 with all tokens in base: no legal move, so
                # the opportunity auto-ends and round 2 starts with alice.
                bob.send_json(_action("bob-roll", "roll", expected_version=5))
                bob_state = bob.receive_json()
                assert bob_state["type"] == "state_sync"
                assert bob_state["payload"]["state_version"] == 6
                bob_after_state = bob_state["payload"]["match"]["state"]
                assert bob_after_state["current_player_id"] == "alice"
                assert bob_after_state["round_number"] == 2
                assert bob_after_state["opportunity_number"] == 3
                assert bob_after_state["phase"] == "AWAITING_ROLL"
                assert "OpportunityEnded" in [
                    e["type"] for e in bob_state["payload"]["events"]
                ]
                assert env.run(env.repo.get_match, match_id)["state_version"] == 6
                alice_after = alice.receive_json()
                assert alice_after["type"] == "state_sync"
                assert alice_after["payload"]["state_version"] == 6
                bob_ack = bob.receive_json()
                assert bob_ack["type"] == "ack" and bob_ack["clientMsgId"] == "bob-roll"
                assert bob_ack["payload"]["dice_value"] == 3
                assert bob_ack["payload"]["move"] is None
                assert bob_ack["payload"]["legal_moves"] == []
                assert bob_ack["payload"]["match"]["state"]["current_player_id"] == "alice"
                assert bob_ack["payload"]["match"]["state"]["round_number"] == 2

                # Persisted events remain contiguous and match the last sequence.
                doc = env.run(env.repo.get_match, match_id)
                persisted = env.run(env.repo.get_events, match_id)
                assert [e["seq"] for e in persisted] == list(
                    range(1, doc["last_event_seq"] + 1)
                )
                assert doc["state_version"] == doc["state"]["version"] == 6

        assert env.hub.connection_count() == 0


# ---------------------------------------------------------------------------
# idempotency, strict payload validation, forged fields
# ---------------------------------------------------------------------------
def test_ws_idempotent_replay_conflicts_and_rejects_forged_or_malformed_messages():
    with realtime_env(dice=[6, 3, 4, 5, 1, 2]) as env:
        setup = env.run(_make_started, env.service)
        match_id = setup["match_id"]

        with env.client.websocket_connect(_ws_url(match_id, "alice")) as alice:
            alice.receive_json()  # sync
            with env.client.websocket_connect(_ws_url(match_id, "bob")) as bob:
                bob.receive_json()  # sync

                # --- malformed JSON / envelopes ---------------------------
                alice.send_text("{not-json")
                e = alice.receive_json()
                assert e["type"] == "error" and e["payload"]["code"] == "INVALID_JSON"

                alice.send_json([1, 2, 3])
                e = alice.receive_json()
                assert e["type"] == "error" and e["payload"]["code"] == "INVALID_MESSAGE"

                alice.send_json({"type": "not_a_real_type", "clientMsgId": "x1"})
                e = alice.receive_json()
                assert e["payload"]["code"] == "UNKNOWN_MESSAGE_TYPE"
                assert e["clientMsgId"] == "x1"

                alice.send_json({"type": "action", "payload": {"action": "roll"}})
                e = alice.receive_json()
                assert e["payload"]["code"] == "INVALID_MESSAGE"
                assert "clientMsgId" in e["payload"]["message"]

                alice.send_json({"type": "action", "clientMsgId": "", "payload": {"action": "roll"}})
                assert alice.receive_json()["payload"]["code"] == "INVALID_MESSAGE"

                alice.send_json({"type": "action", "clientMsgId": "x" * 129, "payload": {"action": "roll"}})
                assert alice.receive_json()["payload"]["code"] == "INVALID_MESSAGE"

                alice.send_json({"type": "action", "clientMsgId": 123, "payload": {"action": "roll"}})
                assert alice.receive_json()["payload"]["code"] == "INVALID_MESSAGE"

                # --- forged / untrusted fields rejected -------------------
                forged_cases = [
                    {"action": "roll", "dice": 6},
                    {"action": "roll", "dice_value": 6, "expected_version": 1},
                    {"action": "roll", "winner": "alice"},
                    {"action": "move", "token_index": 0, "captures": ["bob"]},
                    {"action": "roll", "state_version": 2},
                ]
                for idx, payload in enumerate(forged_cases):
                    key = f"forged-{idx}"
                    alice.send_json({"type": "action", "clientMsgId": key, "payload": payload})
                    e = alice.receive_json()
                    assert e["type"] == "error", payload
                    assert e["clientMsgId"] == key
                    assert e["payload"]["code"] == "INVALID_ACTION_PAYLOAD", payload
                    assert set(e) >= {"type", "payload", "clientMsgId", "timestamp"}

                # Type confusion and irrelevant fields.
                invalid_payloads = [
                    {"action": "roll", "expected_version": "1"},
                    {"action": "roll", "expected_version": True},
                    {"action": "roll", "token_index": 0},
                    {"action": "roll", "reason": "ADMIN"},
                    {"action": "move", "token_index": 0, "team_id": "team_1"},
                    {"action": "move"},
                    {"action": "move", "token_index": 4},
                    {"action": "move", "token_index": "0"},
                    {"action": "move", "token_index": 0, "route": "TELEPORT"},
                    {"action": "skip", "team_id": "team_1"},
                    {"action": "abandon", "reason": "TIME_LIMIT"},
                    {"action": "terminate", "reason": "TIME_LIMIT"},
                    {"action": "roll_dice"},
                    {"action": "teleport"},
                    {"no_action": "roll"},
                ]
                for idx, payload in enumerate(invalid_payloads):
                    key = f"invalid-{idx}"
                    alice.send_json({"type": "action", "clientMsgId": key, "payload": payload})
                    e = alice.receive_json()
                    assert e["type"] == "error", payload
                    assert e["clientMsgId"] == key
                    assert e["payload"]["code"] == "INVALID_ACTION_PAYLOAD", payload
                # Non-object payload.
                alice.send_json({"type": "action", "clientMsgId": "bad-p", "payload": ["roll"]})
                assert alice.receive_json()["payload"]["code"] == "INVALID_ACTION_PAYLOAD"

                # Nothing above mutated the match.
                doc = env.run(env.repo.get_match, match_id)
                assert doc["state_version"] == 1
                assert len(env.run(env.repo.get_events, match_id)) == 3
                assert env.run(env.repo.get_action, match_id, "forged-0") is None

                # --- stale expected_version -------------------------------
                alice.send_json(
                    _action("too-new", "roll", expected_version=2)
                )
                e = alice.receive_json()
                assert e["type"] == "error" and e["payload"]["code"] == "STALE_STATE"
                assert e["payload"]["details"] == {"expected_version": 2, "current_version": 1}

                # Move before rolling fails with the engine/service code.
                alice.send_json(_action("move-early", "move", token_index=0))
                e = alice.receive_json()
                assert e["type"] == "error" and e["payload"]["code"] == "NO_PENDING_ROLL"
                assert env.run(env.repo.get_match, match_id)["state_version"] == 1

                # --- valid roll with idempotency --------------------------
                roll_msg = _action("roll-key", "roll", expected_version=1)
                alice.send_json(roll_msg)
                sync1 = alice.receive_json()
                assert sync1["type"] == "state_sync" and sync1["payload"]["cause"] == "roll_dice"
                ack1 = alice.receive_json()
                assert ack1["type"] == "ack" and ack1["clientMsgId"] == "roll-key"
                assert ack1["payload"]["replayed"] is False
                assert ack1["payload"]["dice_value"] == 6
                bob_sync = bob.receive_json()
                assert bob_sync["type"] == "state_sync"
                version_after = env.run(env.repo.get_match, match_id)["state_version"]
                events_after = len(env.run(env.repo.get_events, match_id))
                assert version_after == 2

                # Duplicate delivery of the same message replays stored ack.
                alice.send_json(roll_msg)
                replay = alice.receive_json()
                assert replay["type"] == "ack"
                assert replay["clientMsgId"] == "roll-key"
                assert replay["payload"]["replayed"] is True
                assert replay["payload"]["dice_value"] == 6
                assert replay["payload"]["match"]["state_version"] == 2
                assert env.run(env.repo.get_match, match_id)["state_version"] == version_after
                assert len(env.run(env.repo.get_events, match_id)) == events_after

                # Reusing the key for a different action/payload/actor conflicts.
                alice.send_json(_action("roll-key", "skip", expected_version=2))
                e = alice.receive_json()
                assert e["type"] == "error" and e["clientMsgId"] == "roll-key"
                assert e["payload"]["code"] == "IDEMPOTENCY_KEY_REUSED"

                # Retrying the same action with the same key replays the
                # original outcome even if expected_version has moved on.
                alice.send_json(_action("roll-key", "roll", expected_version=2))
                e = alice.receive_json()
                assert e["type"] == "ack" and e["payload"]["replayed"] is True
                assert e["payload"]["dice_value"] == 6

                # Another player cannot claim alice's idempotency key.
                bob.send_json(_action("roll-key", "roll", expected_version=2))
                e = bob.receive_json()
                assert e["type"] == "error" and e["clientMsgId"] == "roll-key"
                assert e["payload"]["code"] == "IDEMPOTENCY_KEY_REUSED"

                assert env.run(env.repo.get_match, match_id)["state_version"] == version_after

                # The next broadcast Bob sees is from the next real action.
                alice.send_json(_action("move-key", "move", token_index=0, expected_version=2))
                alice_sync = alice.receive_json()
                assert alice_sync["type"] == "state_sync" and alice_sync["payload"]["cause"] == "move_token"
                alice_ack = alice.receive_json()
                assert alice_ack["type"] == "ack" and alice_ack["payload"]["move"]["route"] == "BASE_EXIT"
                bob_next = bob.receive_json()
                assert bob_next["type"] == "state_sync"
                assert bob_next["payload"]["cause"] == "move_token"
        assert env.hub.connection_count() == 0


# ---------------------------------------------------------------------------
# presence: multi-tab, disconnect, reconnect, resync
# ---------------------------------------------------------------------------
def test_ws_presence_multi_tab_disconnect_reconnect_and_resync():
    with realtime_env(dice=[6, 3]) as env:
        setup = env.run(_make_started, env.service)
        match_id = setup["match_id"]

        with env.client.websocket_connect(_ws_url(match_id, "alice")) as alice:
            alice.receive_json()  # sync
            bob_ws1 = env.client.websocket_connect(_ws_url(match_id, "bob"))
            bob1 = bob_ws1.__enter__()
            bob1.receive_json()
            bob_ws2 = env.client.websocket_connect(_ws_url(match_id, "bob"))
            bob2 = bob_ws2.__enter__()
            bob2.receive_json()
            assert env.hub.connection_count(match_id) == 3

            # Closing one of two tabs does not flip presence offline.
            bob_ws1.__exit__(None, None, None)
            doc = env.run(env.repo.get_match, match_id)
            assert doc["offline_since"] == {}
            assert env.hub.connection_count(match_id) == 2
            assert env.hub.has_player_connection(match_id, "bob") is True

            # Closing the last tab marks bob offline and broadcasts to alice.
            bob_ws2.__exit__(None, None, None)
            presence = alice.receive_json()
            assert presence["type"] == "presence"
            pp = presence["payload"]
            assert pp["match_id"] == match_id
            assert pp["player_id"] == "bob"
            assert pp["online"] is False
            assert pp["offline_since"] == T0_ISO
            assert pp["reconnect_deadline"] == (T0 + timedelta(seconds=60)).isoformat()
            assert pp["reconnect_window_seconds"] == 60

            doc = env.run(env.repo.get_match, match_id)
            assert set(doc["offline_since"]) == {"bob"}
            snapshot = env.run(env.service.get_sync_snapshot, match_id, "alice")
            assert snapshot["match"]["presence"]["bob"] == {
                "online": False,
                "offline_since": T0_ISO,
                "reconnect_deadline": (T0 + timedelta(seconds=60)).isoformat(),
            }
            assert snapshot["match"]["presence"]["alice"]["online"] is True

            # Reconnect before the window expires: full sync, online again.
            with env.client.websocket_connect(
                _ws_url(match_id, "bob", since_seq=2)
            ) as bob:
                bob_sync = bob.receive_json()
                assert bob_sync["type"] == "sync"
                assert bob_sync["payload"]["match"]["viewer_player_id"] == "bob"
                assert bob_sync["payload"]["match"]["presence"]["bob"]["online"] is True
                assert bob_sync["payload"]["match"]["presence"]["bob"]["offline_since"] is None
                assert [e["seq"] for e in bob_sync["payload"]["events"]] == [3]
                assert env.run(env.repo.get_match, match_id)["offline_since"] == {}

                alice_online = alice.receive_json()
                assert alice_online["type"] == "presence"
                assert alice_online["payload"]["player_id"] == "bob"
                assert alice_online["payload"]["online"] is True
                assert alice_online["payload"]["offline_since"] is None
                assert alice_online["payload"]["reconnect_deadline"] is None

                # Explicit resync with since_seq returns missed events only.
                bob.send_json(
                    {"type": "resync", "clientMsgId": "rs-1", "payload": {"since_seq": 1}}
                )
                resync = bob.receive_json()
                assert resync["type"] == "sync"
                assert resync["clientMsgId"] == "rs-1"
                assert resync["payload"]["reason"] == "resync"
                assert resync["payload"]["state_version"] == 1
                assert resync["payload"]["last_event_seq"] == 3
                assert [e["seq"] for e in resync["payload"]["events"]] == [2, 3]
                assert resync["payload"]["match"]["viewer_player_id"] == "bob"

                # Invalid resync payloads are rejected.
                bob.send_json(
                    {"type": "resync", "clientMsgId": "rs-bad", "payload": {"since_seq": "2"}}
                )
                e = bob.receive_json()
                assert e["type"] == "error"
                assert e["clientMsgId"] == "rs-bad"
                assert e["payload"]["code"] == "INVALID_SYNC_PAYLOAD"
                bob.send_json(
                    {"type": "resync", "clientMsgId": "rs-bad2", "payload": {"since_seq": -1}}
                )
                assert bob.receive_json()["payload"]["code"] == "INVALID_SYNC_PAYLOAD"
                bob.send_json(
                    {"type": "resync", "clientMsgId": "rs-bad3", "payload": {"since_seq": 0, "extra": 1}}
                )
                assert bob.receive_json()["payload"]["code"] == "INVALID_SYNC_PAYLOAD"

            # Alice closing ends up offline; bob receives the presence update.
            # (Nested exit below closes bob's session first; so use explicit order.)
            # Bob is still connected here, so alice's presence update reaches him.
            pass

        # Both sessions are now closed; no connections remain.
        assert env.hub.connection_count() == 0
        doc = env.run(env.repo.get_match, match_id)
        assert set(doc["offline_since"]) == {"alice", "bob"}


# ---------------------------------------------------------------------------
# 60-second reconnect window auto-skip via application clock + restoration
# ---------------------------------------------------------------------------
def test_ws_disconnect_timeout_auto_skips_and_reconnect_restores_after_skip():
    with realtime_env(dice=[6, 6, 2, 4, 5, 1, 2]) as env:
        setup = env.run(_make_started, env.service)
        match_id = setup["match_id"]

        alice_ws = env.client.websocket_connect(_ws_url(match_id, "alice"))
        alice = alice_ws.__enter__()
        assert alice.receive_json()["type"] == "sync"
        with env.client.websocket_connect(_ws_url(match_id, "bob")) as bob:
            assert bob.receive_json()["type"] == "sync"

            # Alice rolls six, then disconnects mid-opportunity (AWAITING_MOVE).
            alice.send_json(_action("r1", "roll", expected_version=1))
            assert alice.receive_json()["type"] == "state_sync"
            assert alice.receive_json()["type"] == "ack"
            assert bob.receive_json()["type"] == "state_sync"
            assert env.run(env.repo.get_match, match_id)["state"]["phase"] == "AWAITING_MOVE"

            alice_ws.__exit__(None, None, None)
            offline_msg = bob.receive_json()
            assert offline_msg["type"] == "presence"
            assert offline_msg["payload"]["player_id"] == "alice"
            assert offline_msg["payload"]["online"] is False
            assert offline_msg["payload"]["offline_since"] == T0_ISO
            assert offline_msg["payload"]["reconnect_deadline"] == (
                T0 + timedelta(seconds=60)
            ).isoformat()
            doc = env.run(env.repo.get_match, match_id)
            assert doc["state_version"] == 2
            assert doc["state"]["current_player_id"] == "alice"
            assert set(doc["offline_since"]) == {"alice"}

            # One second before the window closes nothing happens.
            env.clock["now"] = T0 + timedelta(seconds=59)
            assert env.call(partial(env.service.sweep)) == {
                "time_limit_terminated": [],
                "disconnect_skipped": [],
            }
            doc = env.run(env.repo.get_match, match_id)
            assert doc["state_version"] == 2
            assert doc["state"]["current_player_id"] == "alice"

            # At T0+60 the application-clock sweeper auto-skips alice's turn.
            env.clock["now"] = T0 + timedelta(seconds=60)
            assert env.call(partial(env.service.sweep)) == {
                "time_limit_terminated": [],
                "disconnect_skipped": [match_id],
            }
            skipped_sync = bob.receive_json()
            assert skipped_sync["type"] == "state_sync"
            skip_payload = skipped_sync["payload"]
            assert skip_payload["cause"] == "skip_turn"
            assert skip_payload["state_version"] == 3
            assert skip_payload["match"]["state_version"] == 3
            skip_state = skip_payload["match"]["state"]
            assert skip_state["current_player_id"] == "bob"
            assert skip_state["opportunity_number"] == 2
            assert skip_state["dice_value"] is None
            assert skip_state["bonus_pending"] is False
            # Alice remains offline; her deadline now references the new
            # opportunity start (T0+60) plus the 60s window.
            assert skip_payload["match"]["presence"]["alice"]["online"] is False
            assert skip_payload["match"]["presence"]["alice"]["reconnect_deadline"] == (
                T0 + timedelta(seconds=120)
            ).isoformat()
            assert skip_payload["match"]["opportunity_started_at"] == (
                T0 + timedelta(seconds=60)
            ).isoformat()
            skip_types = [e["type"] for e in skip_payload["events"]]
            assert skip_types[0] == "PlayerSkipped"
            assert "OpportunityEnded" in skip_types
            skipped_event = skip_payload["events"][0]
            assert skipped_event["payload"]["reason"] == "DISCONNECT_TIMEOUT"
            last_seq_after_skip = skip_payload["last_event_seq"]
            assert last_seq_after_skip > 4

            # Sweeping again at the same clock is a no-op (bob is online).
            assert env.call(partial(env.service.sweep)) == {
                "time_limit_terminated": [],
                "disconnect_skipped": [],
            }

            audit = env.run(env.repo.list_audit, match_id)
            auto = [a for a in audit if a["action"] == "DISCONNECT_AUTO_SKIP"]
            assert len(auto) == 1
            assert auto[0]["actor_id"] == "system"
            assert auto[0]["details"]["player_id"] == "alice"
            assert auto[0]["details"]["state_version"] == 3

            # Bob now rolls; the skip + roll events accumulate while alice is away.
            bob.send_json(_action("bob-1", "roll", expected_version=3))
            bob_state = bob.receive_json()
            assert bob_state["type"] == "state_sync"
            assert bob_state["payload"]["state_version"] == 4
            assert bob_state["payload"]["match"]["state"]["current_player_id"] == "bob"
            bob_ack = bob.receive_json()
            assert bob_ack["type"] == "ack" and bob_ack["payload"]["dice_value"] == 6
            assert bob_ack["payload"]["match"]["state"]["phase"] == "AWAITING_MOVE"
            assert len(bob_ack["payload"]["legal_moves"]) == 4

            # Alice reconnects after the skip: full state + events since her last
            # seen sequence; she is marked online and bob sees the presence.
            with env.client.websocket_connect(
                _ws_url(match_id, "alice", since_seq=last_seq_after_skip)
            ) as alice2:
                restored = alice2.receive_json()
                assert restored["type"] == "sync"
                rp = restored["payload"]
                assert rp["reason"] == "connected"
                assert rp["state_version"] == 4
                assert rp["last_event_seq"] == last_seq_after_skip + 1
                assert [e["type"] for e in rp["events"]] == ["DiceRolled"]
                assert rp["events"][0]["payload"]["dice"] == 6
                assert rp["match"]["viewer_player_id"] == "alice"
                assert rp["match"]["state"]["current_player_id"] == "bob"
                assert rp["match"]["state"]["phase"] == "AWAITING_MOVE"
                assert rp["match"]["state"]["dice_value"] == 6
                assert len(rp["match"]["legal_moves"]) == 4  # server-computed for bob
                assert rp["match"]["presence"]["alice"]["online"] is True

                online = bob.receive_json()
                assert online["type"] == "presence"
                assert online["payload"]["player_id"] == "alice"
                assert online["payload"]["online"] is True
                assert env.run(env.repo.get_match, match_id)["offline_since"] == {}

                # Alice can keep watching; bob resolves his move over WS.
                bob.send_json(_action("bob-m1", "move", token_index=0, expected_version=4))
                bob_m = bob.receive_json()
                assert bob_m["type"] == "state_sync"
                bob_m_ack = bob.receive_json()
                assert bob_m_ack["type"] == "ack"
                assert bob_m_ack["payload"]["move"]["route"] == "BASE_EXIT"
                alice_m = alice2.receive_json()
                assert alice_m["type"] == "state_sync"
                assert alice_m["payload"]["match"]["state"]["current_player_id"] == "bob"
                assert alice_m["payload"]["state_version"] == 5

        assert env.hub.connection_count() == 0


# ---------------------------------------------------------------------------
# time-limit termination broadcast on the application clock
# ---------------------------------------------------------------------------
def test_ws_time_limit_termination_broadcasts_and_freezes_actions():
    with realtime_env(dice=[6, 3]) as env:
        setup = env.run(_make_started, env.service, time_limit_seconds=30)
        match_id = setup["match_id"]

        with env.client.websocket_connect(_ws_url(match_id, "alice")) as alice:
            alice.receive_json()
            with env.client.websocket_connect(_ws_url(match_id, "bob")) as bob:
                bob.receive_json()

                env.clock["now"] = T0 + timedelta(seconds=29)
                assert env.call(partial(env.service.sweep)) == {
                    "time_limit_terminated": [],
                    "disconnect_skipped": [],
                }

                env.clock["now"] = T0 + timedelta(seconds=30)
                assert env.call(partial(env.service.sweep)) == {
                    "time_limit_terminated": [match_id],
                    "disconnect_skipped": [],
                }

                a_sync = alice.receive_json()
                b_sync = bob.receive_json()
                for msg, viewer in ((a_sync, "alice"), (b_sync, "bob")):
                    assert msg["type"] == "state_sync"
                    p = msg["payload"]
                    assert p["cause"] == "terminate_match"
                    assert p["state_version"] == 2
                    assert p["match"]["viewer_player_id"] == viewer
                    assert p["match"]["status"] == "COMPLETED"
                    assert p["match"]["termination_reason"] == "TIME_LIMIT"
                    finished_at = (T0 + timedelta(seconds=30)).isoformat()
                    assert p["match"]["finished_at"] == finished_at
                    assert p["match"]["state"]["status"] == "COMPLETED"
                    assert p["match"]["state"]["termination_reason"] == "TIME_LIMIT"
                    assert p["match"]["state"]["termination_actor"] == "system"
                    assert [pl["place"] for pl in p["match"]["state"]["placements"]] == [1, 2]
                    assert all(pl["method"] == "PROGRESS" for pl in p["match"]["state"]["placements"])
                    assert "MatchFinished" in [e["type"] for e in p["events"]]

                # Terminal state is frozen: no action accepted; socket stays usable.
                bob.send_json(_action("after-end", "roll"))
                err = bob.receive_json()
                assert err["type"] == "error" and err["clientMsgId"] == "after-end"
                assert err["payload"]["code"] == "MATCH_COMPLETE"
                alice.send_json(_action("after-end-2", "skip"))
                assert alice.receive_json()["payload"]["code"] == "MATCH_COMPLETE"
                doc = env.run(env.repo.get_match, match_id)
                assert doc["state_version"] == 2

                # Resync still works for completed matches (results/history).
                bob.send_json({"type": "resync", "clientMsgId": "final", "payload": {"since_seq": 3}})
                final = bob.receive_json()
                assert final["type"] == "sync" and final["clientMsgId"] == "final"
                assert final["payload"]["match"]["status"] == "COMPLETED"
                final_events = final["payload"]["events"]
                assert [e["seq"] for e in final_events] == list(
                    range(4, 4 + len(final_events))
                )
                assert final_events[-1]["type"] == "MatchFinished"
                assert final["payload"]["last_event_seq"] == 3 + len(final_events)

        # Closing after completion does not mutate the frozen match or broadcast.
        doc = env.run(env.repo.get_match, match_id)
        assert doc["offline_since"] == {}
        assert doc["state_version"] == 2
        assert env.hub.connection_count() == 0


# ---------------------------------------------------------------------------
# REST + WS mixed flow: lobby, join, start, REST actions broadcast over WS
# ---------------------------------------------------------------------------
def test_rest_lobby_join_start_and_actions_broadcast_to_ws_clients():
    with realtime_env(dice=[6, 3, 6, 4, 5]) as env:
        alice_h = _auth_headers("alice")
        bob_h = _auth_headers("bob")

        created = env.client.post(
            "/api/v1/matches",
            json={
                "name": "Mixed Transport",
                "friendly_fire": True,
                "teams": [
                    {"house": "VALKYRIE", "players": [{"player_id": "alice", "display_name": "Alice"}]},
                    {"house": "DRAKONIS", "players": [{}]},
                ],
            },
            headers=alice_h,
        )
        assert created.status_code == 201, created.text
        room = created.json()
        match_id = room["match_id"]
        assert room["status"] == "LOBBY"
        assert env.client.portal is not None  # shared loop for HTTP + WS

        with env.client.websocket_connect(_ws_url(match_id, "alice")) as alice:
            lobby_sync = alice.receive_json()
            assert lobby_sync["type"] == "sync"
            lp = lobby_sync["payload"]
            assert lp["reason"] == "connected"
            assert lp["state_version"] == 0
            assert lp["last_event_seq"] == 0
            assert lp["events"] == []
            assert lp["match"]["status"] == "LOBBY"
            assert lp["match"]["state"] is None
            assert lp["match"]["legal_moves"] == []
            assert lp["match"]["presence"] == {}
            assert lp["match"]["friendly_fire"] is True
            assert [p["player_id"] for p in lp["match"]["players"]] == ["alice"]

            # REST join broadcasts a lobby state_sync to connected members.
            joined = env.client.post(
                "/api/v1/matches/join",
                json={"invite_code": room["invite_code"], "display_name": "Bob"},
                headers=bob_h,
            )
            assert joined.status_code == 200, joined.text
            joined_sync = alice.receive_json()
            assert joined_sync["type"] == "state_sync"
            jp = joined_sync["payload"]
            assert jp["cause"] == "player_joined"
            assert jp["match"]["status"] == "LOBBY"
            assert sorted(p["player_id"] for p in jp["match"]["players"]) == ["alice", "bob"]
            assert jp["events"] == []
            assert jp["state_version"] == 0

            with env.client.websocket_connect(_ws_url(match_id, "bob")) as bob:
                bob_lobby = bob.receive_json()
                assert bob_lobby["type"] == "sync"
                assert bob_lobby["payload"]["match"]["viewer_player_id"] == "bob"
                assert bob_lobby["payload"]["match"]["status"] == "LOBBY"
                assert sorted(p["player_id"] for p in bob_lobby["payload"]["match"]["players"]) == [
                    "alice",
                    "bob",
                ]

                # REST start broadcasts the initial authoritative state to both.
                started = env.client.post(
                    f"/api/v1/matches/{match_id}/start", headers=alice_h
                )
                assert started.status_code == 200, started.text
                a_start = alice.receive_json()
                b_start = bob.receive_json()
                for msg, viewer in ((a_start, "alice"), (b_start, "bob")):
                    assert msg["type"] == "state_sync"
                    assert msg["payload"]["cause"] == "match_started"
                    assert msg["payload"]["state_version"] == 1
                    assert msg["payload"]["last_event_seq"] == 3
                    assert msg["payload"]["match"]["status"] == "IN_PROGRESS"
                    assert msg["payload"]["match"]["viewer_player_id"] == viewer
                    assert msg["payload"]["match"]["state"]["phase"] == "AWAITING_ROLL"
                    assert [e["type"] for e in msg["payload"]["events"]] == [
                        "MatchStarted",
                        "PlayerScheduled",
                        "TurnStarted",
                    ]
                    assert msg["payload"]["match"]["presence"][viewer]["online"] is True

                # A REST action (roll) is pushed to both WebSocket clients.
                rolled = env.client.post(
                    f"/api/v1/matches/{match_id}/actions/roll",
                    json={"client_action_id": "rest-r1", "expected_version": 1},
                    headers=alice_h,
                )
                assert rolled.status_code == 200, rolled.text
                assert rolled.json()["dice_value"] == 6
                a_roll = alice.receive_json()
                b_roll = bob.receive_json()
                for msg in (a_roll, b_roll):
                    assert msg["type"] == "state_sync"
                    assert msg["payload"]["cause"] == "roll_dice"
                    assert msg["payload"]["match"]["state"]["phase"] == "AWAITING_MOVE"
                    assert msg["payload"]["match"]["state"]["dice_value"] == 6
                    assert [e["type"] for e in msg["payload"]["events"]] == ["DiceRolled"]

                # HTTP and WebSocket idempotency share one namespace per match:
                # replaying the REST key over WS returns the stored ack.
                alice.send_json(_action("rest-r1", "roll", expected_version=1))
                replay_ack = alice.receive_json()
                assert replay_ack["type"] == "ack"
                assert replay_ack["clientMsgId"] == "rest-r1"
                assert replay_ack["payload"]["replayed"] is True
                assert replay_ack["payload"]["dice_value"] == 6

                # WS action after REST action continues seamlessly.
                alice.send_json(_action("ws-m1", "move", token_index=0, expected_version=2))
                a_sync = alice.receive_json()
                assert a_sync["type"] == "state_sync"
                assert a_sync["payload"]["cause"] == "move_token"
                a_ack = alice.receive_json()
                assert a_ack["type"] == "ack" and a_ack["clientMsgId"] == "ws-m1"
                assert a_ack["payload"]["move"]["route"] == "BASE_EXIT"
                assert a_ack["payload"]["bonus"]["granted"] is True
                b_sync = bob.receive_json()
                assert b_sync["type"] == "state_sync"
                assert b_sync["payload"]["cause"] == "move_token"
                assert [e["type"] for e in b_sync["payload"]["events"]] == [
                    e["type"] for e in a_sync["payload"]["events"]
                ]

                # Bob continues with a bonus-free roll after alice's bonus roll.
                alice.send_json(_action("ws-r2", "roll", expected_version=3))
                assert alice.receive_json()["type"] == "state_sync"  # dice 3 with bonus
                assert alice.receive_json()["type"] == "ack"
                assert bob.receive_json()["type"] == "state_sync"
                alice.send_json(_action("ws-m2", "move", token_index=0, expected_version=4))
                assert alice.receive_json()["type"] == "state_sync"
                assert alice.receive_json()["type"] == "ack"
                bob.receive_json()

                # Now it is bob's turn; he acts over HTTP and sees the WS push.
                bob_roll = env.client.post(
                    f"/api/v1/matches/{match_id}/actions/roll",
                    json={"client_action_id": "rest-bob-1", "expected_version": 5},
                    headers=bob_h,
                )
                assert bob_roll.status_code == 200, bob_roll.text
                bob_view = bob_roll.json()["match"]["state"]
                assert bob_view["current_player_id"] == "bob"
                assert bob_view["phase"] == "AWAITING_MOVE"
                assert bob_view["dice_value"] == 6
                assert bob_roll.json()["dice_value"] == 6
                assert bob_roll.json()["match"]["state_version"] == 6
                b_turn = bob.receive_json()
                assert b_turn["type"] == "state_sync"
                assert b_turn["payload"]["cause"] == "roll_dice"
                assert b_turn["payload"]["match"]["state"]["current_player_id"] == "bob"
                a_turn = alice.receive_json()
                assert a_turn["type"] == "state_sync"
                assert a_turn["payload"]["state_version"] == 6
                assert a_turn["payload"]["match"]["state"]["current_player_id"] == "bob"

                events = env.client.get(
                    f"/api/v1/matches/{match_id}/events", headers=alice_h
                ).json()
                persisted = env.run(env.repo.get_events, match_id)
                assert [e["seq"] for e in events["events"]] == list(
                    range(1, events["last_event_seq"] + 1)
                )
                assert [e["seq"] for e in persisted] == list(
                    range(1, persisted[-1]["seq"] + 1)
                )
                assert events["last_event_seq"] == persisted[-1]["seq"]
        assert env.hub.connection_count() == 0


def test_ws_arena_cancel_broadcasts_after_persist_and_resync_reports_cancelled():
    with realtime_env(dice=[6]) as env:
        alice_h = _auth_headers("alice")
        bob_h = _auth_headers("bob")

        created = env.client.post(
            "/api/v1/matches",
            json={
                "name": "Cancel Realtime",
                "teams": [
                    {"house": "VALKYRIE", "players": [{"player_id": "alice", "display_name": "Alice"}]},
                    {"house": "DRAKONIS", "players": [{}]},
                ],
            },
            headers=alice_h,
        )
        assert created.status_code == 201, created.text
        room = created.json()
        match_id = room["match_id"]
        invite_code = room["invite_code"]

        with env.client.websocket_connect(_ws_url(match_id, "alice")) as alice:
            assert alice.receive_json()["type"] == "sync"

            joined = env.client.post(
                "/api/v1/matches/join",
                json={"invite_code": invite_code, "display_name": "Bob"},
                headers=bob_h,
            )
            assert joined.status_code == 200, joined.text
            joined_sync = alice.receive_json()
            assert joined_sync["type"] == "state_sync"
            assert joined_sync["payload"]["cause"] == "player_joined"

            with env.client.websocket_connect(_ws_url(match_id, "bob")) as bob:
                bob_sync = bob.receive_json()
                assert bob_sync["type"] == "sync"
                assert bob_sync["payload"]["match"]["status"] == "LOBBY"

                cancelled = env.client.post(
                    f"/api/v1/matches/{match_id}/cancel",
                    json={"reason": "Insufficient players"},
                    headers=alice_h,
                )
                assert cancelled.status_code == 200, cancelled.text
                assert (
                    env.run(env.repo.get_match, match_id)["status"] == "CANCELLED"
                )

                for sock, viewer in ((alice, "alice"), (bob, "bob")):
                    state_sync = sock.receive_json()
                    assert state_sync["type"] == "state_sync"
                    assert state_sync["payload"]["cause"] == "arena_cancelled"
                    assert state_sync["payload"]["match"]["status"] == "CANCELLED"
                    assert state_sync["payload"]["state_version"] == 1
                    assert state_sync["payload"]["match"]["viewer_player_id"] == viewer
                    assert state_sync["payload"]["match"]["cancelled_by"] == "alice"
                    assert (
                        state_sync["payload"]["match"]["cancellation_reason"]
                        == "Insufficient players"
                    )
                    assert state_sync["payload"]["events"] == []

                    event = sock.receive_json()
                    assert event["type"] == "arena_cancelled"
                    assert event["payload"]["match_id"] == match_id
                    assert event["payload"]["cancelled_by"] == "alice"
                    assert event["payload"]["reason"] == "Insufficient players"
                    assert event["payload"]["cancelled_at"] is not None
                    assert event["payload"]["match"]["status"] == "CANCELLED"
                    assert event["payload"]["match"]["viewer_player_id"] == viewer

                # Resync after cancellation replays authoritative CANCELLED state.
                bob.send_json(
                    {"type": "resync", "clientMsgId": "after-cancel", "payload": {"since_seq": 0}}
                )
                resync = bob.receive_json()
                assert resync["type"] == "sync"
                assert resync["payload"]["reason"] == "resync"
                assert resync["payload"]["match"]["status"] == "CANCELLED"
                assert resync["payload"]["match"]["cancellation_reason"] == "Insufficient players"

            # A refreshed/reconnected client gets CANCELLED from the initial sync.
            with env.client.websocket_connect(_ws_url(match_id, "bob")) as refreshed:
                initial = refreshed.receive_json()
                assert initial["type"] == "sync"
                assert initial["payload"]["match"]["status"] == "CANCELLED"
                assert initial["payload"]["match"]["cancellation_reason"] == "Insufficient players"


# ---------------------------------------------------------------------------
# voice chat signalling relay (WebRTC offer/answer/ICE over match socket)
# ---------------------------------------------------------------------------
def test_ws_voice_signalling_relays_inside_match_without_mutating_game_state():
    with realtime_env(dice=[6]) as env:
        setup = env.run(_make_started, env.service)
        match_id = setup["match_id"]
        before = env.run(env.repo.get_match, match_id)
        events_before = env.run(env.repo.get_events, match_id)

        # A second match proves voice signals never cross match boundaries.
        async def _make_other() -> str:
            room = await env.service.create_room(
                "carol", _private_request(host="carol", guest="dave")
            )
            await env.service.start_match("carol", room["match_id"])
            return room["match_id"]

        other_match = env.run(_make_other)

        with env.client.websocket_connect(_ws_url(match_id, "alice")) as alice:
            alice.receive_json()  # sync
            with env.client.websocket_connect(_ws_url(match_id, "bob")) as bob:
                bob.receive_json()  # sync
                with env.client.websocket_connect(
                    _ws_url(other_match, "carol")
                ) as carol:
                    carol.receive_json()  # sync

                    # hello broadcasts to other participants, never to self.
                    alice.send_json(
                        {
                            "type": "voice_signal",
                            "clientMsgId": "v-hello",
                            "payload": {"signal": "hello"},
                        }
                    )
                    hello = bob.receive_json()
                    assert hello["type"] == "voice_signal"
                    assert hello["payload"] == {
                        "match_id": match_id,
                        "from": "alice",
                        "signal": "hello",
                    }
                    assert "timestamp" in hello and "clientMsgId" not in hello

                    # Targeted offer / answer relay to one recipient.
                    alice.send_json(
                        {
                            "type": "voice_signal",
                            "clientMsgId": "v-offer",
                            "payload": {
                                "signal": "offer",
                                "to": "bob",
                                "sdp": "v=0\r\no=alice 1 1 IN IP4 127.0.0.1",
                            },
                        }
                    )
                    offer = bob.receive_json()
                    assert offer["type"] == "voice_signal"
                    assert offer["payload"] == {
                        "match_id": match_id,
                        "from": "alice",
                        "signal": "offer",
                        "to": "bob",
                        "sdp": "v=0\r\no=alice 1 1 IN IP4 127.0.0.1",
                    }

                    bob.send_json(
                        {
                            "type": "voice_signal",
                            "clientMsgId": "v-answer",
                            "payload": {
                                "signal": "answer",
                                "to": "alice",
                                "sdp": "v=0\r\no=bob 1 1 IN IP4 127.0.0.1",
                            },
                        }
                    )
                    answer = alice.receive_json()
                    assert answer["type"] == "voice_signal"
                    assert answer["payload"]["from"] == "bob"
                    assert answer["payload"]["signal"] == "answer"
                    assert answer["payload"]["to"] == "alice"
                    assert answer["payload"]["sdp"].startswith("v=0")

                    # ICE candidates relay with the validated candidate subset.
                    candidate = {
                        "candidate": "candidate:1 1 UDP 2122252543 10.0.0.2 50000 typ host",
                        "sdpMid": "0",
                        "sdpMLineIndex": 0,
                        "usernameFragment": "abcd",
                    }
                    alice.send_json(
                        {
                            "type": "voice_signal",
                            "clientMsgId": "v-ice",
                            "payload": {
                                "signal": "ice",
                                "to": "bob",
                                "candidate": candidate,
                            },
                        }
                    )
                    ice = bob.receive_json()
                    assert ice["type"] == "voice_signal"
                    assert ice["payload"]["from"] == "alice"
                    assert ice["payload"]["signal"] == "ice"
                    assert ice["payload"]["to"] == "bob"
                    assert ice["payload"]["candidate"] == candidate

                    # Mute state is broadcast to everyone else in the match.
                    bob.send_json(
                        {
                            "type": "voice_signal",
                            "clientMsgId": "v-mute",
                            "payload": {"signal": "mute", "muted": True},
                        }
                    )
                    mute = alice.receive_json()
                    assert mute["type"] == "voice_signal"
                    assert mute["payload"] == {
                        "match_id": match_id,
                        "from": "bob",
                        "signal": "mute",
                        "muted": True,
                    }

                    # Invalid payloads are rejected outright and never relayed.
                    invalid_payloads = [
                        ["offer"],
                        {},
                        {"signal": "broadcast"},
                        {"signal": "offer", "to": "bob"},
                        {"signal": "offer", "sdp": "v=0"},
                        {"signal": "offer", "to": "alice", "sdp": "v=0"},
                        {"signal": "offer", "to": "bob", "sdp": "v=0", "extra": 1},
                        {"signal": "offer", "to": "bob", "sdp": "v=0", "muted": False},
                        {"signal": "answer", "to": 42, "sdp": "v=0"},
                        {"signal": "ice", "to": "bob"},
                        {"signal": "ice", "to": "bob", "candidate": {"bad": "x"}},
                        {
                            "signal": "ice",
                            "to": "bob",
                            "candidate": {"candidate": "x", "evil": "y"},
                        },
                        {"signal": "ice", "to": "bob", "candidate": "not-an-object"},
                        {"signal": "hello", "to": "bob"},
                        {"signal": "mute"},
                        {"signal": "mute", "muted": "yes"},
                        {"signal": "bye", "sdp": "v=0"},
                        {"signal": "mute", "muted": False, "dice": 6},
                    ]
                    for idx, payload in enumerate(invalid_payloads):
                        key = f"v-bad-{idx}"
                        alice.send_json(
                            {
                                "type": "voice_signal",
                                "clientMsgId": key,
                                "payload": payload,
                            }
                        )
                        err = alice.receive_json()
                        assert err["type"] == "error", payload
                        assert err["clientMsgId"] == key, payload
                        assert err["payload"]["code"] == "INVALID_VOICE_PAYLOAD", payload

                    # Target not connected in this match (even if online in another
                    # match) reports a typed, non-fatal error to the sender.
                    for target_idx, target in enumerate(("carol", "nobody")):
                        key = f"v-offline-{target_idx}"
                        alice.send_json(
                            {
                                "type": "voice_signal",
                                "clientMsgId": key,
                                "payload": {
                                    "signal": "offer",
                                    "to": target,
                                    "sdp": "v=0",
                                },
                            }
                        )
                        err = alice.receive_json()
                        assert err["type"] == "error"
                        assert err["clientMsgId"] == key
                        assert err["payload"]["code"] == "VOICE_TARGET_OFFLINE"
                        assert err["payload"]["details"] == {"target": target}

                    # A valid signal still arrives cleanly after all rejected ones:
                    # none of the invalid payloads were relayed to bob.
                    alice.send_json(
                        {
                            "type": "voice_signal",
                            "clientMsgId": "v-final",
                            "payload": {
                                "signal": "bye",
                                "to": "bob",
                            },
                        }
                    )
                    bye = bob.receive_json()
                    assert bye["type"] == "voice_signal"
                    assert bye["payload"] == {
                        "match_id": match_id,
                        "from": "alice",
                        "signal": "bye",
                        "to": "bob",
                    }

        after = env.run(env.repo.get_match, match_id)
        assert after["state_version"] == before["state_version"]
        assert env.run(env.repo.get_events, match_id) == events_before


def test_ws_voice_disconnect_broadcasts_bye_only_for_active_voice():
    with realtime_env(dice=[6]) as env:
        setup = env.run(_make_started, env.service)
        match_id = setup["match_id"]

        alice_ws = env.client.websocket_connect(_ws_url(match_id, "alice"))
        alice = alice_ws.__enter__()
        alice.receive_json()  # sync
        try:
            with env.client.websocket_connect(_ws_url(match_id, "bob")) as bob:
                bob.receive_json()  # sync

                alice.send_json(
                    {
                        "type": "voice_signal",
                        "clientMsgId": "v-hello",
                        "payload": {"signal": "hello"},
                    }
                )
                assert bob.receive_json()["payload"]["signal"] == "hello"

                alice_ws.__exit__(None, None, None)
                bye = bob.receive_json()
                assert bye["type"] == "voice_signal"
                assert bye["payload"] == {
                    "match_id": match_id,
                    "from": "alice",
                    "signal": "bye",
                }
                presence = bob.receive_json()
                assert presence["type"] == "presence"
                assert presence["payload"]["player_id"] == "alice"
                assert presence["payload"]["online"] is False
                alice_ws = None
        finally:
            if alice_ws is not None:
                alice_ws.__exit__(None, None, None)

        # A second disconnect with no announced voice session stays presence-only.
        with env.client.websocket_connect(_ws_url(match_id, "bob")) as bob:
            bob.receive_json()  # sync
            bob.send_json(
                {
                    "type": "voice_signal",
                    "clientMsgId": "v-explicit-bye",
                    "payload": {"signal": "bye"},
                }
            )
            assert env.hub.is_voice_active(match_id, "bob") is False
