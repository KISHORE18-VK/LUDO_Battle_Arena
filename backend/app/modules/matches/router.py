"""Matches REST API (private rooms, actions, events, audit).

All gameplay actions are idempotent by ``client_action_id`` and optionally
version-guarded with ``expected_version``. The server is authoritative: dice,
legal moves, captures, bonus evaluation, scheduling and placements are decided
by the engine, never by client payloads.
"""

from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.modules.authentication.router import get_current_player

from .dependencies import get_match_service
from .errors import MatchServiceError
from .schemas import (
    AbandonRequest,
    AddBotRequest,
    CancelMatchRequest,
    CreateMatchRequest,
    JoinMatchRequest,
    MoveRequest,
    RollRequest,
    SkipRequest,
    TerminateRequest,
)
from .service import MatchService

router = APIRouter()


def _http(exc: MatchServiceError) -> HTTPException:
    return HTTPException(
        status_code=exc.status_code,
        detail={"code": exc.code, "message": exc.message, "details": exc.details},
    )


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_match(
    request: CreateMatchRequest,
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    """Create a private invite-code room. The host is auto-seated if not listed."""
    try:
        return await service.create_room(player_id, request)
    except MatchServiceError as exc:
        raise _http(exc) from exc


@router.post("/join")
async def join_match(
    request: JoinMatchRequest,
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    """Join a private room lobby using its invite code (idempotent for members)."""
    try:
        return await service.join_by_invite_code(
            player_id,
            request.invite_code,
            team_id=request.team_id,
            seat_index=request.seat,
            display_name=request.display_name,
        )
    except MatchServiceError as exc:
        raise _http(exc) from exc


@router.get("/invite/{invite_code}")
async def preview_invite(
    invite_code: str,
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    """Public lobby preview for an invite code (no player identity needed)."""
    try:
        return await service.preview_invite(invite_code)
    except MatchServiceError as exc:
        raise _http(exc) from exc


@router.get("")
async def list_my_matches(
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    matches = await service.list_matches(player_id)
    return {"matches": matches}


@router.get("/me/active")
async def recover_my_active_match(
    match_id: str | None = Query(default=None, min_length=1),
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    """Recover this player's active match; an optional hint is membership checked."""
    try:
        return await service.recover_active_match(player_id, match_id=match_id)
    except MatchServiceError as exc:
        raise _http(exc) from exc


@router.get("/{match_id}")
async def get_match(
    match_id: str,
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    try:
        return await service.get_match(match_id, player_id)
    except MatchServiceError as exc:
        raise _http(exc) from exc


@router.get("/{match_id}/events")
async def get_match_events(
    match_id: str,
    since_seq: int = Query(default=0, ge=0),
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    try:
        return await service.get_events(match_id, player_id, since_seq=since_seq)
    except MatchServiceError as exc:
        raise _http(exc) from exc


@router.get("/{match_id}/audit")
async def get_match_audit(
    match_id: str,
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    try:
        entries = await service.get_audit(match_id, player_id)
        return {"match_id": match_id, "entries": entries}
    except MatchServiceError as exc:
        raise _http(exc) from exc


@router.post("/{match_id}/start")
async def start_match(
    match_id: str,
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    """Host starts a private room; engine state is created and frozen config begins."""
    try:
        return await service.start_match(player_id, match_id)
    except MatchServiceError as exc:
        raise _http(exc) from exc


@router.post("/{match_id}/bots")
async def add_bot(
    match_id: str,
    request: Optional[AddBotRequest] = None,
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    """Host fills one open lobby seat with an AI-controlled player."""
    payload = request or AddBotRequest()
    try:
        return await service.add_bot(
            player_id,
            match_id,
            team_id=payload.team_id,
            seat_index=payload.seat,
            display_name=payload.display_name,
        )
    except MatchServiceError as exc:
        raise _http(exc) from exc


@router.post("/{match_id}/cancel")
async def cancel_match(
    match_id: str,
    request: Optional[CancelMatchRequest] = None,
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    """Host cancels a waiting room; repeated cancellations are idempotent."""
    reason = request.reason if request is not None else None
    try:
        return await service.cancel_match(player_id, match_id, reason=reason)
    except MatchServiceError as exc:
        raise _http(exc) from exc


@router.post("/{match_id}/actions/roll")
async def action_roll(
    match_id: str,
    request: RollRequest,
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    try:
        return await service.roll_dice(
            match_id,
            player_id,
            request.client_action_id,
            expected_version=request.expected_version,
        )
    except MatchServiceError as exc:
        raise _http(exc) from exc


@router.post("/{match_id}/actions/move")
async def action_move(
    match_id: str,
    request: MoveRequest,
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    try:
        return await service.move_token(
            match_id,
            player_id,
            request.client_action_id,
            token_index=request.token_index,
            route=request.route,
            expected_version=request.expected_version,
        )
    except MatchServiceError as exc:
        raise _http(exc) from exc


@router.post("/{match_id}/actions/skip")
async def action_skip(
    match_id: str,
    request: SkipRequest,
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    try:
        return await service.skip_turn(
            match_id,
            player_id,
            request.client_action_id,
            expected_version=request.expected_version,
        )
    except MatchServiceError as exc:
        raise _http(exc) from exc


@router.post("/{match_id}/actions/abandon")
async def action_abandon(
    match_id: str,
    request: AbandonRequest,
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    try:
        return await service.abandon_team(
            match_id,
            player_id,
            request.client_action_id,
            team_id=request.team_id,
            expected_version=request.expected_version,
        )
    except MatchServiceError as exc:
        raise _http(exc) from exc


@router.post("/{match_id}/actions/terminate")
async def action_terminate(
    match_id: str,
    request: TerminateRequest,
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    """Explicit, audited ADMIN termination by the room host (or system via sweeper)."""
    try:
        return await service.terminate_match(
            match_id,
            player_id,
            request.client_action_id,
            reason=request.reason,
            expected_version=request.expected_version,
        )
    except MatchServiceError as exc:
        raise _http(exc) from exc
