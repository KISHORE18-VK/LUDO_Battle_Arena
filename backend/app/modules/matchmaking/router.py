"""Public matchmaking REST API (H-1 balanced active houses)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from app.modules.authentication.router import get_current_player
from app.modules.matches.dependencies import get_match_service
from app.modules.matches.errors import MatchServiceError
from app.modules.matches.schemas import EnqueueRequest
from app.modules.matches.service import MatchService

router = APIRouter()


def _http(exc: MatchServiceError) -> HTTPException:
    return HTTPException(
        status_code=exc.status_code,
        detail={"code": exc.code, "message": exc.message, "details": exc.details},
    )


@router.post("/queue")
async def enqueue(
    request: EnqueueRequest,
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    """Enter public matchmaking; returns waiting position or the matched game."""
    try:
        return await service.enqueue(player_id, request)
    except MatchServiceError as exc:
        raise _http(exc) from exc


@router.get("/status")
async def queue_status(
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    try:
        return await service.queue_status(player_id)
    except MatchServiceError as exc:
        raise _http(exc) from exc


@router.delete("/queue")
async def cancel_queue(
    player_id: str = Depends(get_current_player),
    service: MatchService = Depends(get_match_service),
) -> dict[str, Any]:
    try:
        return await service.cancel_queue(player_id)
    except MatchServiceError as exc:
        raise _http(exc) from exc
