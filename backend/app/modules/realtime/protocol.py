"""WebSocket message envelope and strict client-payload validation.

Client → server envelope (matches ``docs/architecture/multiplayer.md``)::

    {"type": "action", "clientMsgId": "...", "payload": {"action": "roll", ...}}
    {"type": "resync", "clientMsgId": "...", "payload": {"since_seq": 12}}
    {"type": "ping", "clientMsgId": "..."}

Server → client messages always carry ``type``, ``payload`` and ``timestamp``,
plus ``clientMsgId`` when replying to a specific client message.

Nothing a client sends is trusted for gameplay: dice, legal moves, captures,
bonus rolls, scheduling, winners and match status are always produced by the
server engine. Unknown payload fields (for example a client-supplied ``dice``
or ``winner``) are rejected outright rather than silently ignored.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, ValidationError

MAX_CLIENT_MSG_ID_LENGTH = 128

ACTION_TYPES = ("roll", "move", "skip", "abandon", "terminate")

_ACTION_FIELDS = {
    "roll": frozenset({"action", "expected_version"}),
    "move": frozenset({"action", "expected_version", "token_index", "route"}),
    "skip": frozenset({"action", "expected_version"}),
    "abandon": frozenset({"action", "expected_version", "team_id"}),
    "terminate": frozenset({"action", "expected_version", "reason"}),
}


class ActionPayload(BaseModel):
    """Strict action payload accepted over WebSocket.

    ``extra="forbid"`` guarantees forged fields (``dice``, ``move``, ``winner``,
    ``state_version``...) are rejected. ``strict=True`` rejects type-confused
    values such as ``"expected_version": "1"`` or ``true`` as an integer.
    """

    model_config = ConfigDict(extra="forbid", strict=True)

    action: Literal["roll", "move", "skip", "abandon", "terminate"]
    expected_version: Optional[int] = Field(default=None, ge=0)
    token_index: Optional[int] = Field(default=None, ge=0, le=3)
    route: Optional[
        Literal["BASE_EXIT", "MAIN_TRACK", "ENTER_LANE", "HOME_LANE"]
    ] = None
    team_id: Optional[str] = Field(default=None, min_length=1, max_length=64)
    reason: Optional[Literal["ADMIN"]] = None


class ResyncPayload(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    since_seq: int = Field(default=0, ge=0)


def utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def envelope(
    msg_type: str, payload: dict[str, Any], client_msg_id: Optional[str] = None
) -> dict[str, Any]:
    message: dict[str, Any] = {
        "type": msg_type,
        "payload": payload,
        "timestamp": utcnow_iso(),
    }
    if client_msg_id is not None:
        message["clientMsgId"] = client_msg_id
    return message


def error_message(
    code: str,
    message: str,
    *,
    client_msg_id: Optional[str] = None,
    details: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    return envelope(
        "error",
        {"code": code, "message": message, "details": details or {}},
        client_msg_id,
    )


def validation_errors(exc: ValidationError) -> list[dict[str, str]]:
    """JSON-safe subset of pydantic errors (no exception objects)."""
    return [
        {
            "loc": ".".join(str(part) for part in err.get("loc", ())),
            "msg": str(err.get("msg", "Invalid value")),
            "type": str(err.get("type", "value_error")),
        }
        for err in exc.errors()
    ]


def parse_action_payload(
    raw_payload: Any, *, client_msg_id: Optional[str] = None
) -> tuple[Optional[ActionPayload], Optional[dict[str, Any]]]:
    """Validate an action payload.

    Returns ``(payload, None)`` on success or ``(None, error_message)`` where
    the error is already an envelope ready to send back.
    """
    if not isinstance(raw_payload, dict):
        return None, error_message(
            "INVALID_ACTION_PAYLOAD",
            "Action payload must be a JSON object",
            client_msg_id=client_msg_id,
        )
    try:
        parsed = ActionPayload.model_validate(raw_payload)
    except ValidationError as exc:
        return None, error_message(
            "INVALID_ACTION_PAYLOAD",
            "Invalid action payload",
            client_msg_id=client_msg_id,
            details={"errors": validation_errors(exc)},
        )
    # Reject fields that are valid on other actions but irrelevant here.
    supplied = {key for key in raw_payload if key in {
        "expected_version", "token_index", "route", "team_id", "reason"
    }}
    allowed = _ACTION_FIELDS[parsed.action]
    unexpected = sorted((supplied | {"action"}) - allowed)
    if unexpected:
        return None, error_message(
            "INVALID_ACTION_PAYLOAD",
            f"Fields not allowed for action {parsed.action!r}: {', '.join(unexpected)}",
            client_msg_id=client_msg_id,
            details={"fields": unexpected, "action": parsed.action},
        )
    if parsed.action == "move" and parsed.token_index is None:
        return None, error_message(
            "INVALID_ACTION_PAYLOAD",
            "token_index is required to move a token",
            client_msg_id=client_msg_id,
            details={"field": "token_index"},
        )
    return parsed, None
