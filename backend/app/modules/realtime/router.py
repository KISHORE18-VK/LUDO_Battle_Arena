"""WebSocket endpoint: authoritative realtime match channel.

Route: ``/api/v1/ws/matches/{match_id}?token=<JWT>&since_seq=<n>``

The JWT may alternatively be sent as an ``Authorization: Bearer ...`` header.
Every message received after connect is validated against the strict protocol
and forwarded to :class:`MatchService`; the hub pushes per-viewer
``state_sync`` snapshots to every connected participant whenever authoritative
state changes.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import time
import uuid
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect

from app.core.security import decode_access_token
from app.core.config import settings
from app.modules.matches.dependencies import get_match_service
from app.modules.matches.errors import (
    MatchForbiddenError,
    MatchNotFoundError,
    MatchServiceError,
)
from app.modules.matches.service import MatchService

from .dependencies import get_realtime_hub
from .hub import Connection, RealtimeHub
from .protocol import (
    MAX_CLIENT_MSG_ID_LENGTH,
    ActionPayload,
    ResyncPayload,
    envelope,
    error_message,
    parse_action_payload,
    parse_voice_signal_payload,
    validation_errors,
)

logger = logging.getLogger(__name__)

router = APIRouter()

WS_CLOSE_UNAUTHORIZED = 4401
WS_CLOSE_FORBIDDEN = 4403
WS_CLOSE_NOT_FOUND = 4404
WS_CLOSE_INTERNAL = 1011


def _bearer_token(header_value: Optional[str]) -> Optional[str]:
    if not header_value:
        return None
    scheme, _, credentials = header_value.partition(" ")
    if scheme.lower() != "bearer" or not credentials.strip():
        return None
    return credentials.strip()


def _message_client_id(message: dict[str, Any]) -> Optional[str]:
    value = message.get("clientMsgId")
    return value if isinstance(value, str) and value else None


def _clean_client_msg_id(value: Any) -> tuple[Optional[str], bool]:
    """Validate clientMsgId. Returns ``(clean_value, valid)``."""
    if value is None:
        return None, True
    if isinstance(value, str) and 1 <= len(value) <= MAX_CLIENT_MSG_ID_LENGTH:
        return value, True
    return None, False


async def _send_service_error(
    conn: Connection, exc: MatchServiceError, client_msg_id: Optional[str]
) -> None:
    await conn.send(
        error_message(
            exc.code,
            exc.message,
            client_msg_id=client_msg_id,
            details=exc.details,
        )
    )


async def _dispatch_action(
    service: MatchService,
    match_id: str,
    player_id: str,
    client_msg_id: str,
    payload: ActionPayload,
) -> dict[str, Any]:
    """Route a validated action through the same service pipeline as REST."""
    version = payload.expected_version
    if payload.action == "roll":
        return await service.roll_dice(
            match_id, player_id, client_msg_id, expected_version=version
        )
    if payload.action == "move":
        return await service.move_token(
            match_id,
            player_id,
            client_msg_id,
            token_index=int(payload.token_index),  # validated present by parser
            route=payload.route,
            expected_version=version,
        )
    if payload.action == "skip":
        return await service.skip_turn(
            match_id, player_id, client_msg_id, expected_version=version
        )
    if payload.action == "abandon":
        return await service.abandon_team(
            match_id,
            player_id,
            client_msg_id,
            team_id=payload.team_id,
            expected_version=version,
        )
    if payload.action == "terminate":
        return await service.terminate_match(
            match_id,
            player_id,
            client_msg_id,
            reason=payload.reason or "ADMIN",
            expected_version=version,
        )
    # Unreachable because ActionPayload.action is a strict Literal.
    raise MatchServiceError("Unsupported action", code="UNKNOWN_ACTION", status_code=400)


async def _handle_voice_signal(
    conn: Connection,
    payload: Any,
    hub: RealtimeHub,
    client_msg_id: Optional[str],
) -> None:
    """Relay one validated WebRTC signalling payload inside the same match.

    Voice signalling is completely separate from authoritative gameplay state:
    it never calls MatchService, never persists, and never advances event
    sequence numbers. Recipients are limited to sockets already authenticated
    and authorized for this match.
    """
    parsed, error = parse_voice_signal_payload(
        payload,
        client_msg_id=client_msg_id,
        sender_id=conn.player_id,
    )
    if error is not None:
        await conn.send(error)
        return
    assert parsed is not None

    # Track voice presence for disconnect cleanup without touching match state.
    if parsed.signal == "hello":
        hub.mark_voice_active(conn.match_id, conn.player_id)
    elif parsed.signal == "bye" and parsed.to is None:
        hub.mark_voice_inactive(conn.match_id, conn.player_id)

    relay_payload: dict[str, Any] = {
        "match_id": conn.match_id,
        "from": conn.player_id,
        **parsed.model_dump(exclude_none=True),
    }

    if parsed.to:
        recipients = hub.connections_for_player(conn.match_id, parsed.to)
        if not recipients:
            await conn.send(
                error_message(
                    "VOICE_TARGET_OFFLINE",
                    f"Voice recipient {parsed.to!r} is not connected to this match",
                    client_msg_id=client_msg_id,
                    details={"target": parsed.to},
                )
            )
            return
    else:
        # Broadcast signals (hello / mute / bye) never echo to the sender's
        # own tabs and never cross the match boundary.
        recipients = [
            candidate
            for candidate in hub.connections_for(conn.match_id)
            if candidate.player_id != conn.player_id
        ]
        if not recipients:
            return

    await hub.relay_voice_signal(recipients, relay_payload)


async def _handle_message(
    conn: Connection,
    message: Any,
    service: MatchService,
    hub: RealtimeHub,
) -> None:
    match_id = conn.match_id
    player_id = conn.player_id

    if not isinstance(message, dict):
        await conn.send(error_message("INVALID_MESSAGE", "Message must be a JSON object"))
        return

    client_msg_id, valid_id = _clean_client_msg_id(message.get("clientMsgId"))
    if not valid_id:
        await conn.send(
            error_message(
                "INVALID_MESSAGE",
                f"clientMsgId must be a 1..{MAX_CLIENT_MSG_ID_LENGTH} character string",
            )
        )
        return

    msg_type = message.get("type")
    payload = message.get("payload")
    if payload is None:
        payload = {}

    if msg_type == "ping":
        await conn.send(
            envelope(
                "pong",
                {"server_time": service.now().isoformat()},
                client_msg_id,
            )
        )
        return

    if msg_type == "resync":
        if not isinstance(payload, dict):
            await conn.send(
                error_message(
                    "INVALID_SYNC_PAYLOAD",
                    "resync payload must be a JSON object",
                    client_msg_id=client_msg_id,
                )
            )
            return
        try:
            resync = ResyncPayload.model_validate(payload)
        except Exception as exc:  # pydantic ValidationError
            await conn.send(
                error_message(
                    "INVALID_SYNC_PAYLOAD",
                    "Invalid resync payload",
                    client_msg_id=client_msg_id,
                    details={"errors": validation_errors(exc)},
                )
            )
            return
        try:
            snapshot = await service.get_sync_snapshot(
                match_id, player_id, since_seq=resync.since_seq
            )
        except MatchServiceError as exc:
            await _send_service_error(conn, exc, client_msg_id)
            return
        await conn.send(
            envelope("sync", {**snapshot, "reason": "resync"}, client_msg_id)
        )
        return

    if msg_type == "voice_signal":
        await _handle_voice_signal(conn, payload, hub, client_msg_id)
        return

    if msg_type != "action":
        await conn.send(
            error_message(
                "UNKNOWN_MESSAGE_TYPE",
                f"Unsupported message type: {msg_type!r}",
                client_msg_id=client_msg_id,
            )
        )
        return

    if not client_msg_id:
        await conn.send(
            error_message(
                "INVALID_MESSAGE",
                "clientMsgId is required for actions",
            )
        )
        return

    parsed, error = parse_action_payload(payload, client_msg_id=client_msg_id)
    if error is not None:
        await conn.send(error)
        return
    assert parsed is not None

    try:
        response = await _dispatch_action(
            service, match_id, player_id, client_msg_id, parsed
        )
    except MatchServiceError as exc:
        await _send_service_error(conn, exc, client_msg_id)
        return
    except Exception:  # noqa: BLE001 - never tear down the socket on bugs
        logger.exception("Unhandled realtime action error for match %s", match_id)
        await conn.send(
            error_message(
                "INTERNAL_ERROR", "Unexpected server error", client_msg_id=client_msg_id
            )
        )
        return

    await conn.send(envelope("ack", response, client_msg_id))


async def _finalize_disconnect(
    hub: RealtimeHub,
    service: MatchService,
    conn: Connection,
    removed: bool,
    was_last: bool,
) -> None:
    try:
        await service.remove_connection(conn.connection_id)
    except Exception:  # noqa: BLE001
        pass
    if not (removed and was_last):
        return
    match_id, player_id = conn.match_id, conn.player_id
    # Another process may still hold an active connection lease for this
    # player (cross-process presence), so only go offline when none remain.
    try:
        other_process_online = await service.has_other_active_connection(
            match_id, player_id
        )
    except Exception:  # noqa: BLE001
        other_process_online = False
    if other_process_online:
        try:
            await service.mark_online(match_id, player_id)
        except Exception:  # noqa: BLE001
            logger.exception("Failed restoring %s online in %s", player_id, match_id)
        return
    try:
        await service.mark_offline(match_id, player_id)
    except Exception:  # noqa: BLE001 - best effort presence
        logger.exception("Failed marking %s offline in %s", player_id, match_id)
        return
    # Guard against a reconnect racing this disconnect: if another socket is
    # already registered, clear the offline marker immediately.
    if hub.has_player_connection(match_id, player_id):
        try:
            await service.mark_online(match_id, player_id)
        except Exception:  # noqa: BLE001
            logger.exception("Failed restoring %s online in %s", player_id, match_id)
        return
    # Notify voice peers promptly; P2P media cleanup otherwise depends on ICE
    # state timeouts. Best effort and safe if no voice session was active.
    try:
        await hub.broadcast_voice_bye(match_id, player_id)
    except Exception:  # noqa: BLE001
        logger.exception("Failed broadcasting voice bye for %s in %s", player_id, match_id)
    snapshot = None
    try:
        snapshot = await service.get_sync_snapshot(match_id, player_id, since_seq=0)
    except MatchServiceError:
        return  # match no longer active/available; nothing to broadcast
    presence = snapshot["match"].get("presence", {}).get(player_id)
    if presence and presence.get("online") is False:
        await hub.broadcast_presence(
            match_id,
            player_id,
            online=False,
            offline_since=presence.get("offline_since"),
            reconnect_deadline=presence.get("reconnect_deadline"),
            reconnect_window_seconds=snapshot["reconnect_window_seconds"],
        )


@router.websocket("/matches/{match_id}")
async def match_websocket(
    websocket: WebSocket,
    match_id: str,
    token: Optional[str] = Query(default=None),
    since_seq: int = Query(default=0, ge=0),
    service: MatchService = Depends(get_match_service),
    hub: RealtimeHub = Depends(get_realtime_hub),
) -> None:
    """Authenticated match channel: sync on connect, actions, resync, presence."""
    origin = websocket.headers.get("origin")
    allowed_origins = {
        item.strip() for item in settings.cors_origins.split(",") if item.strip()
    }
    if origin and origin not in allowed_origins:
        await websocket.close(code=WS_CLOSE_FORBIDDEN)
        return
    raw_token = token or _bearer_token(websocket.headers.get("authorization"))
    claims = decode_access_token(raw_token) if raw_token else None
    player_id = claims.get("sub") if claims else None
    if (
        not raw_token
        or claims is None
        or not isinstance(player_id, str)
        or not player_id
        or claims.get("type") == "refresh"
    ):
        await websocket.close(code=WS_CLOSE_UNAUTHORIZED)
        return
    # Persistent sessions carry a sid claim: re-validate session revocation
    # and account status against MongoDB before accepting the socket.
    if claims.get("sid"):
        try:
            from app.modules.authentication.router import resolve_access_token

            await resolve_access_token(raw_token)
        except HTTPException as exc:
            code = (
                WS_CLOSE_INTERNAL
                if exc.status_code == 503
                else WS_CLOSE_UNAUTHORIZED
            )
            await websocket.close(code=code)
            return
        except Exception:  # noqa: BLE001
            await websocket.close(code=WS_CLOSE_UNAUTHORIZED)
            return
    token_expires_at: Optional[float] = None
    exp_claim = claims.get("exp")
    if isinstance(exp_claim, (int, float)):
        token_expires_at = float(exp_claim)

    hub.bind(service)

    # Authorize match membership before accepting the socket.
    try:
        initial = await service.get_sync_snapshot(match_id, player_id, since_seq=since_seq)
    except MatchNotFoundError:
        await websocket.close(code=WS_CLOSE_NOT_FOUND)
        return
    except MatchForbiddenError:
        await websocket.close(code=WS_CLOSE_FORBIDDEN)
        return
    except MatchServiceError:
        await websocket.close(code=WS_CLOSE_INTERNAL)
        return

    await websocket.accept()
    conn = Connection(
        connection_id=uuid.uuid4().hex,
        match_id=match_id,
        player_id=player_id,
        websocket=websocket,
    )
    first_for_player = hub.register(conn)
    try:
        await service.register_connection(conn.connection_id, match_id, player_id)
    except Exception:  # noqa: BLE001
        logger.debug("Unable to persist connection lease for %s", player_id)

    was_offline = (
        initial["match"].get("presence", {}).get(player_id, {}).get("online") is False
    )
    if first_for_player or was_offline:
        try:
            await service.mark_online(match_id, player_id)
        except Exception:  # noqa: BLE001 - presence is best effort
            logger.exception("Failed marking %s online in %s", player_id, match_id)
        if was_offline:
            try:
                initial = await service.get_sync_snapshot(
                    match_id, player_id, since_seq=since_seq
                )
            except MatchServiceError as exc:
                await conn.send(
                    error_message("SYNC_UNAVAILABLE", exc.message, details=exc.details)
                )
                await conn.force_close(code=WS_CLOSE_INTERNAL)
                return

    try:
        sent = await conn.send(
            envelope("sync", {**initial, "reason": "connected"})
        )
        if not sent:
            return
        if first_for_player and was_offline:
            await hub.broadcast_presence(
                match_id,
                player_id,
                online=True,
                reconnect_window_seconds=initial["reconnect_window_seconds"],
                exclude_connection_id=conn.connection_id,
            )

        while True:
            wait_timeout = 5.0
            if token_expires_at is not None:
                remaining = token_expires_at - time.time()
                if remaining <= 0:
                    await conn.send(
                        error_message("AUTH_EXPIRED", "Access token expired; re-authenticate")
                    )
                    await conn.force_close(code=WS_CLOSE_UNAUTHORIZED)
                    break
                wait_timeout = min(wait_timeout, max(0.05, remaining))
            try:
                raw = await asyncio.wait_for(
                    websocket.receive_text(), timeout=wait_timeout
                )
            except asyncio.TimeoutError:
                await service.touch_connection(conn.connection_id)
                continue
            except WebSocketDisconnect:
                break
            except Exception:  # noqa: BLE001 - non-text frame or transport error
                break
            try:
                message = json.loads(raw)
            except (json.JSONDecodeError, TypeError):
                await conn.send(
                    error_message("INVALID_JSON", "Message must be valid JSON")
                )
                continue
            await _handle_message(conn, message, service, hub)
    finally:
        # Unregister synchronously so the in-process presence view is accurate
        # immediately, even if this task is cancelled right after disconnect.
        removed, was_last = hub.unregister(conn)

        async def _cleanup() -> None:
            with contextlib.suppress(Exception):
                await websocket.close()
            try:
                await _finalize_disconnect(
                    hub, service, conn, removed, was_last
                )
            except Exception:  # noqa: BLE001 - cleanup must never leak errors
                logger.exception("Realtime disconnect cleanup failed")

        cleanup_task = asyncio.create_task(_cleanup())
        try:
            # Shield cleanup so an immediate task cancellation (for example a
            # test client closing the socket) cannot skip durable lease release
            # and offline presence fan-out.
            await asyncio.shield(cleanup_task)
        except asyncio.CancelledError:
            pass
