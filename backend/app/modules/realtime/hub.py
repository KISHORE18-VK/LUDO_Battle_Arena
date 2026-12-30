"""In-process WebSocket connection hub and match-update broadcaster.

Design notes
------------
* A :class:`Connection` is one WebSocket bound to ``(match_id, player_id)``.
  Multiple sockets per player are supported (multiple tabs); presence flips to
  offline only when the player's last socket for the match disconnects.
* Sends are serialised per connection with a short timeout so one slow or dead
  client can never block a match action or another player's broadcast.
* The hub subscribes to :class:`MatchService` committed updates (actions,
  lobby joins, start, sweeper auto-skips/terminations) and pushes per-viewer
  ``state_sync`` snapshots. Clients can always request a full ``sync``.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import TYPE_CHECKING, Any, Optional

from fastapi import WebSocket

from app.core.config import settings

if TYPE_CHECKING:  # pragma: no cover - typing only, avoids import cycles
    from app.modules.matches.service import MatchService

logger = logging.getLogger(__name__)

SEND_TIMEOUT_SECONDS = 2.0


def utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass(eq=False)
class Connection:
    """A single authenticated WebSocket session."""

    connection_id: str
    match_id: str
    player_id: str
    websocket: WebSocket
    send_lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    closed: bool = False

    async def send(self, message: dict[str, Any]) -> bool:
        """Send one JSON message; never raises. Returns ``True`` on success."""
        if self.closed:
            return False
        try:
            async with self.send_lock:
                if self.closed:
                    return False
                await asyncio.wait_for(
                    self.websocket.send_json(message), timeout=SEND_TIMEOUT_SECONDS
                )
            return True
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001 - dead/slow socket
            self.closed = True
            logger.debug(
                "Realtime send failed for %s/%s: %s", self.match_id, self.player_id, exc
            )
            return False

    async def force_close(self, code: int = 1011) -> None:
        """Best-effort close used when a send fails so the receive loop wakes."""
        self.closed = True
        try:
            await asyncio.wait_for(self.websocket.close(code=code), timeout=1.0)
        except Exception:  # noqa: BLE001
            pass


class RealtimeHub:
    """Tracks live connections per match and fans out authoritative updates."""

    def __init__(self) -> None:
        self._service: Optional["MatchService"] = None
        self._connections: dict[str, set[Connection]] = defaultdict(set)
        self._player_connections: dict[tuple[str, str], set[Connection]] = defaultdict(set)
        self._voice_active: set[tuple[str, str]] = set()
        self._seen_versions: dict[str, tuple[Any, Any, Any]] = {}
        self._poll_task: Optional[asyncio.Task[None]] = None

    # ------------------------------------------------------------------
    # service binding
    # ------------------------------------------------------------------
    def bind(self, service: "MatchService") -> None:
        """Attach to a MatchService (idempotent for the same instance)."""
        if self._service is service:
            return
        if self._service is not None:
            self._service.remove_listener(self.on_match_updated)
        self._service = service
        self._seen_versions.clear()
        service.add_listener(self.on_match_updated)

    @property
    def bound_service(self) -> Optional["MatchService"]:
        return self._service

    # ------------------------------------------------------------------
    # connection registry
    # ------------------------------------------------------------------
    def register(self, conn: Connection) -> bool:
        """Register a connection; returns ``True`` if it is the player's first."""
        self._connections[conn.match_id].add(conn)
        bucket = self._player_connections[(conn.match_id, conn.player_id)]
        bucket.add(conn)
        if self._service is not None and self._poll_task is None:
            try:
                self._poll_task = asyncio.create_task(self._poll_updates())
            except RuntimeError:
                self._poll_task = None
        return len(bucket) == 1

    def unregister(self, conn: Connection) -> tuple[bool, bool]:
        """Remove a connection. Returns ``(removed, was_last_for_player)``."""
        conn.closed = True
        removed = False
        match_conns = self._connections.get(conn.match_id)
        if match_conns is not None and conn in match_conns:
            match_conns.discard(conn)
            removed = True
            if not match_conns:
                self._connections.pop(conn.match_id, None)

        was_last = False
        key = (conn.match_id, conn.player_id)
        bucket = self._player_connections.get(key)
        if bucket is not None and conn in bucket:
            bucket.discard(conn)
            if not bucket:
                self._player_connections.pop(key, None)
                was_last = True
        return removed, was_last

    def has_player_connection(self, match_id: str, player_id: str) -> bool:
        return bool(self._player_connections.get((match_id, player_id)))

    def connections_for(self, match_id: str) -> list[Connection]:
        return list(self._connections.get(match_id, ()))

    def connections_for_player(self, match_id: str, player_id: str) -> list[Connection]:
        return list(self._player_connections.get((match_id, player_id), ()))

    def connection_count(self, match_id: Optional[str] = None) -> int:
        if match_id is not None:
            return len(self._connections.get(match_id, ()))
        return sum(len(conns) for conns in self._connections.values())

    def connected_player_ids(self, match_id: str) -> set[str]:
        return {conn.player_id for conn in self._connections.get(match_id, ())}

    async def close_match(self, match_id: str, code: int = 1001) -> int:
        """Close every live socket for a match (used on shutdown/rebind)."""
        conns = self.connections_for(match_id)
        for conn in conns:
            conn.closed = True
        if conns:
            await asyncio.gather(
                *(conn.force_close(code=code) for conn in conns), return_exceptions=True
            )
        return len(conns)

    async def close_all(self, code: int = 1001) -> int:
        task = self._poll_task
        self._poll_task = None
        if task is not None:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await task
        total = 0
        for match_id in list(self._connections.keys()):
            total += await self.close_match(match_id, code=code)
        return total

    @staticmethod
    def _version_key(doc: dict[str, Any]) -> tuple[Any, ...]:
        # Presence leases bump ``revision`` only; they must not trigger a full
        # cross-process state_sync (presence has its own lightweight fan-out).
        return (
            doc.get("status"),
            doc.get("state_version"),
            doc.get("last_event_seq"),
            doc.get("termination_reason"),
            doc.get("cancelled_at"),
            doc.get("stats_finalized_at"),
        )

    async def _poll_updates(self) -> None:  # pragma: no cover - background loop
        """Detect committed updates from other processes by polling Mongo state."""
        try:
            while self._connections:
                await asyncio.sleep(max(0.05, float(settings.realtime_poll_interval_seconds)))
                service = self._service
                if service is None:
                    break
                for match_id in list(self._connections.keys()):
                    if match_id not in self._connections:
                        continue
                    try:
                        doc = await service.repo.get_match(match_id)
                    except Exception:  # noqa: BLE001
                        continue
                    if doc is None:
                        continue
                    key = self._version_key(doc)
                    seen = self._seen_versions.get(match_id)
                    if seen is None:
                        self._seen_versions[match_id] = key
                        continue
                    if key == seen:
                        continue
                    self._seen_versions[match_id] = key
                    events: list[dict[str, Any]] = []
                    try:
                        stored = await service.repo.get_events(
                            match_id, since_seq=int(seen[2] or 0)
                        )
                        events = [
                            {
                                "seq": int(event["seq"]),
                                "type": event["type"],
                                "payload": event.get("payload", {}),
                                "state_version": int(event.get("state_version", 0)),
                                "created_at": (
                                    event["created_at"].isoformat()
                                    if hasattr(event.get("created_at"), "isoformat")
                                    else event.get("created_at")
                                ),
                            }
                            for event in stored
                        ]
                    except Exception:  # noqa: BLE001
                        events = []
                    try:
                        await self.on_match_updated(match_id, doc, events, "remote_update")
                    except Exception:  # noqa: BLE001
                        logger.exception("Remote update fan-out failed for %s", match_id)
        finally:
            self._poll_task = None

    # ------------------------------------------------------------------
    # fan-out helpers
    # ------------------------------------------------------------------
    async def _send_many(self, deliveries: list[tuple[Connection, dict[str, Any]]]) -> None:
        if not deliveries:
            return
        results = await asyncio.gather(
            *(conn.send(message) for conn, message in deliveries),
            return_exceptions=True,
        )
        for (conn, _message), ok in zip(deliveries, results):
            if ok is not True:
                # Wake the endpoint's receive loop so disconnect presence runs.
                await conn.force_close(code=1011)

    async def on_match_updated(
        self,
        match_id: str,
        doc: dict[str, Any],
        events: list[dict[str, Any]],
        cause: str,
    ) -> None:
        """MatchService listener: push per-viewer authoritative state to sockets."""
        service = self._service
        self._seen_versions[match_id] = self._version_key(doc)
        conns = self.connections_for(match_id)
        if service is None or not conns:
            return
        delivered_at = utcnow_iso()
        per_viewer: list[tuple[Connection, dict[str, Any], dict[str, Any]]] = []
        for conn in conns:
            try:
                view = service.view_for(doc, conn.player_id)
            except Exception:  # noqa: BLE001 - never propagate view errors
                logger.exception("Failed building realtime view for %s", conn.player_id)
                continue
            per_viewer.append((conn, view, {
                "type": "state_sync",
                "payload": {
                    "match": view,
                    "events": events,
                    "state_version": view.get("state_version", 0),
                    "last_event_seq": view.get("last_event_seq", 0),
                    "cause": cause,
                    "server_time": view.get("server_time"),
                },
                "timestamp": delivered_at,
            }))

        await self._send_many([(conn, message) for conn, _view, message in per_viewer])

        if cause == "arena_cancelled" and per_viewer:
            # Explicit cancellation notification (in addition to state_sync),
            # sent only after persistence. Safe to re-send/replay: clients
            # treat it as an idempotent status update and resync from REST.
            cancelled_at = doc.get("cancelled_at")
            if isinstance(cancelled_at, datetime):
                cancelled_at = cancelled_at.isoformat()
            cancellation_deliveries: list[tuple[Connection, dict[str, Any]]] = []
            for conn, view, _message in per_viewer:
                payload: dict[str, Any] = {
                    "match_id": match_id,
                    "cancelled_by": doc.get("cancelled_by"),
                    "cancelled_at": cancelled_at,
                    "reason": doc.get("cancellation_reason"),
                    "cancellation_reason": doc.get("cancellation_reason"),
                    "state_version": view.get("state_version", 0),
                    "last_event_seq": view.get("last_event_seq", 0),
                    "match": view,
                    "server_time": view.get("server_time"),
                }
                cancellation_deliveries.append(
                    (
                        conn,
                        {
                            "type": "arena_cancelled",
                            "payload": payload,
                            "timestamp": delivered_at,
                        },
                    )
                )
            await self._send_many(cancellation_deliveries)

    async def relay_voice_signal(
        self, recipients: list[Connection], payload: dict[str, Any]
    ) -> int:
        """Relay one validated WebRTC signalling payload to specific sockets.

        Unlike match broadcasts this never mutates match state or sequence
        numbers. Sends are serialized per connection and best-effort; a dead
        recipient is force-closed so its own presence cleanup can run.
        """
        if not recipients:
            return 0
        message = {
            "type": "voice_signal",
            "payload": payload,
            "timestamp": utcnow_iso(),
        }
        await self._send_many([(conn, message) for conn in recipients])
        return len(recipients)

    def mark_voice_active(self, match_id: str, player_id: str) -> None:
        """Remember that a player announced an active voice session."""
        self._voice_active.add((match_id, player_id))

    def mark_voice_inactive(self, match_id: str, player_id: str) -> None:
        self._voice_active.discard((match_id, player_id))

    def is_voice_active(self, match_id: str, player_id: str) -> bool:
        return (match_id, player_id) in self._voice_active

    async def broadcast_voice_bye(
        self,
        match_id: str,
        player_id: str,
        *,
        exclude_connection_id: Optional[str] = None,
    ) -> None:
        """Tell remaining match sockets that an active voice session ended.

        Only emits a frame when the player had announced ``hello`` on this
        match, so ordinary disconnects (and all non-voice sockets) keep the
        existing presence-only wire behaviour.
        """
        if not self.is_voice_active(match_id, player_id):
            return
        self.mark_voice_inactive(match_id, player_id)
        recipients = [
            conn
            for conn in self.connections_for(match_id)
            if conn.player_id != player_id
            and conn.connection_id != exclude_connection_id
        ]
        if not recipients:
            return
        await self.relay_voice_signal(
            recipients,
            {
                "match_id": match_id,
                "from": player_id,
                "signal": "bye",
            },
        )

    async def broadcast_presence(
        self,
        match_id: str,
        player_id: str,
        *,
        online: bool,
        offline_since: Optional[str] = None,
        reconnect_deadline: Optional[str] = None,
        reconnect_window_seconds: int = 60,
        exclude_connection_id: Optional[str] = None,
    ) -> None:
        conns = [
            conn
            for conn in self.connections_for(match_id)
            if conn.connection_id != exclude_connection_id
        ]
        if not conns:
            return
        message = {
            "type": "presence",
            "payload": {
                "match_id": match_id,
                "player_id": player_id,
                "online": online,
                "offline_since": offline_since,
                "reconnect_deadline": reconnect_deadline,
                "reconnect_window_seconds": int(reconnect_window_seconds),
            },
            "timestamp": utcnow_iso(),
        }
        await self._send_many([(conn, message) for conn in conns])


# Process-wide hub singleton; dependency wiring binds it to the MatchService.
realtime_hub = RealtimeHub()
