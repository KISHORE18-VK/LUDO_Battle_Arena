"""Player API routes.

Endpoints:

    GET   /api/v1/players/{player_id}  - get a player's public profile
    GET   /api/v1/players/{player_id}/stats - public aggregate stats
    GET   /api/v1/leaderboard          - public leaderboard
    GET   /api/v1/health/db            - database connectivity health check

Public responses never include credentials (password hash) or private email.
"""

from __future__ import annotations

import base64
import binascii
import io
import json
import uuid
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import Response
from motor.motor_asyncio import AsyncIOMotorGridFSBucket
from pydantic import BaseModel, ConfigDict

from app.core.config import settings
from app.infrastructure.database.client import mongodb_client
from app.infrastructure.database.connection import DatabaseDep
from app.modules.authentication.router import get_current_player
from app.modules.players.repository import MongoDBPlayerRepository

router = APIRouter(tags=["players"])


class PublicPlayerProfile(BaseModel):
    """Sanitized public view of a player (no password hash or email)."""

    model_config = ConfigDict(extra="forbid")

    player_id: str
    username: str
    display_name: Optional[str] = None
    avatar_url: Optional[str] = None
    account_status: str = "active"
    created_at: Optional[datetime] = None
    match_stats: dict = {}
    win_stats: dict = {}
    ranking: Optional[int] = None


class PublicPlayerStats(BaseModel):
    player_id: str
    match_stats: dict = {}
    win_stats: dict = {}
    ranking: Optional[int] = None


class LeaderboardEntry(BaseModel):
    rank: int
    player_id: str
    username: str
    display_name: Optional[str] = None
    avatar_url: Optional[str] = None
    games_played: int = 0
    wins: int = 0
    losses: int = 0
    win_percentage: float = 0.0


def get_player_repo(db: DatabaseDep) -> MongoDBPlayerRepository:
    """Dependency that provides a MongoDBPlayerRepository."""
    return MongoDBPlayerRepository(db)


def _public(record) -> PublicPlayerProfile:
    return PublicPlayerProfile(
        player_id=record.id,
        username=record.username,
        display_name=record.display_name,
        avatar_url=record.avatar_url,
        account_status=record.account_status,
        created_at=record.created_at,
        match_stats=record.match_stats,
        win_stats=record.win_stats,
        ranking=record.ranking,
    )


@router.get("/players/{player_id}", response_model=PublicPlayerProfile)
async def get_player(
    player_id: str,
    repo: MongoDBPlayerRepository = Depends(get_player_repo),
) -> PublicPlayerProfile:
    """Return a player's sanitized public profile by their stable player ID."""
    player = await repo.get_by_id(player_id)
    if player is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Player {player_id} not found",
        )
    return _public(player)


@router.get("/players/{player_id}/stats", response_model=PublicPlayerStats)
async def get_player_stats(
    player_id: str,
    repo: MongoDBPlayerRepository = Depends(get_player_repo),
) -> PublicPlayerStats:
    player = await repo.get_by_id(player_id)
    if player is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Player {player_id} not found",
        )
    return PublicPlayerStats(
        player_id=player.id,
        match_stats=player.match_stats,
        win_stats=player.win_stats,
        ranking=player.ranking,
    )


@router.get("/leaderboard", response_model=dict)
async def leaderboard(
    limit: int = Query(default=50, ge=1, le=100),
    repo: MongoDBPlayerRepository = Depends(get_player_repo),
) -> dict:
    """Public ranked leaderboard derived from completed ranked matches."""
    rows = await repo.list_leaderboard(limit=limit)
    entries = [
        LeaderboardEntry(
            rank=index,
            player_id=row["player_id"],
            username=row["username"],
            display_name=row.get("display_name"),
            avatar_url=row.get("avatar_url"),
            games_played=int(row.get("games_played", 0)),
            wins=int(row.get("wins", 0)),
            losses=int(row.get("losses", 0)),
            win_percentage=float(row.get("win_percentage", 0.0)),
        )
        for index, row in enumerate(rows, start=1)
    ]
    return {"entries": [entry.model_dump() for entry in entries], "limit": limit}


@router.get("/health/db", tags=["health"])
async def database_health() -> dict:
    """Return MongoDB connectivity status."""
    connected = await mongodb_client.health_check()
    return {
        "database": "connected" if connected else "disconnected",
        "status": "healthy" if connected else "degraded",
    }


# ---------------------------------------------------------------------------
# Avatar upload / download (GridFS bucket ``avatars``; no Pillow dependency)
# ---------------------------------------------------------------------------
_ALLOWED_IMAGE_TYPES = {"image/png", "image/jpeg", "image/webp"}


def _sniff_image(data: bytes) -> Optional[tuple[str, str]]:
    """Validate image magic bytes and return ``(content_type, extension)``."""
    if len(data) >= 8 and data.startswith(b"\x89PNG\r\n\x1a\n"):
        if len(data) >= 24:
            width = int.from_bytes(data[16:20], "big")
            height = int.from_bytes(data[20:24], "big")
            if width <= 0 or height <= 0 or width > 8192 or height > 8192:
                return None
        return "image/png", "png"
    if len(data) >= 3 and data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", "jpg"
    if (
        len(data) >= 12
        and data[:4] == b"RIFF"
        and data[8:12] == b"WEBP"
    ):
        return "image/webp", "webp"
    return None


async def _extract_avatar_bytes(request: Request) -> bytes:
    content_type = (request.headers.get("content-type") or "").split(";")[0].strip().lower()
    raw = await request.body()
    if content_type == "application/json":
        try:
            payload = json.loads(raw.decode("utf-8"))
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "INVALID_AVATAR", "message": "Invalid JSON payload"},
            ) from exc
        encoded = None
        if isinstance(payload, dict):
            encoded = payload.get("data_base64") or payload.get("image_base64")
            if encoded and isinstance(encoded, str):
                if encoded.startswith("data:"):
                    _, _, encoded = encoded.partition(",")
        if not isinstance(encoded, str) or not encoded:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "INVALID_AVATAR", "message": "Missing base64 image data"},
            )
        try:
            raw = base64.b64decode(encoded, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "INVALID_AVATAR", "message": "Invalid base64 image data"},
            ) from exc
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "EMPTY_AVATAR", "message": "Avatar file is empty"},
        )
    if len(raw) > int(settings.avatar_max_bytes):
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail={
                "code": "AVATAR_TOO_LARGE",
                "message": f"Avatar must be at most {settings.avatar_max_bytes} bytes",
            },
        )
    if content_type in ("image/svg+xml",):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "UNSUPPORTED_AVATAR_TYPE", "message": "SVG avatars are not allowed"},
        )
    detected = _sniff_image(raw)
    if detected is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "UNSUPPORTED_AVATAR_TYPE",
                "message": "Avatar must be a valid PNG, JPEG or WebP image",
            },
        )
    if content_type in _ALLOWED_IMAGE_TYPES and content_type != detected[0]:
        # Magic bytes are authoritative; reject mismatched declared types.
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "UNSUPPORTED_AVATAR_TYPE",
                "message": "Declared content type does not match image data",
            },
        )
    request.state.detected_avatar = detected
    return raw


async def _store_avatar(player_id: str, data: bytes, content_type: str, ext: str) -> str:
    database = mongodb_client.database
    if database is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "DATABASE_UNAVAILABLE", "message": "Database not connected"},
        )
    bucket = AsyncIOMotorGridFSBucket(database, bucket_name="avatars")
    # Remove previous avatar assets for this player (replace semantics).
    old = database["avatars.files"].find({"metadata.player_id": player_id}, {"_id": 1})
    async for doc in old:
        try:
            await bucket.delete(doc["_id"])
        except Exception:  # noqa: BLE001
            pass
    file_id = await bucket.upload_from_stream(
        f"{player_id}-{uuid.uuid4().hex[:8]}.{ext}",
        io.BytesIO(data),
        metadata={
            "player_id": player_id,
            "content_type": content_type,
            "size": len(data),
        },
    )
    url = f"{settings.api_v1_prefix}/players/{player_id}/avatar?v={str(file_id)}"
    await database["players"].update_one(
        {"player_id": player_id}, {"$set": {"avatar_url": url, "updated_at": datetime.utcnow()}}
    )
    return url


@router.post("/players/me/avatar")
@router.post("/players/me/avatar/")
async def upload_my_avatar(
    request: Request,
    player_id: str = Depends(get_current_player),
) -> dict:
    """Upload the authenticated player's avatar as raw image bytes or JSON base64."""
    database = mongodb_client.database
    if database is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "DATABASE_UNAVAILABLE", "message": "Database not connected"},
        )
    exists = await database["players"].find_one({"player_id": player_id}, {"_id": 1})
    if exists is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "PLAYER_NOT_FOUND", "message": "Player not found"},
        )
    data = await _extract_avatar_bytes(request)
    detected = getattr(request.state, "detected_avatar", None) or _sniff_image(data)
    assert detected is not None
    content_type, ext = detected
    url = await _store_avatar(player_id, data, content_type, ext)
    return {
        "player_id": player_id,
        "avatar_url": url,
        "content_type": content_type,
        "size": len(data),
    }


@router.put("/players/{player_id}/avatar")
async def upload_player_avatar(
    player_id: str,
    request: Request,
    current_player_id: str = Depends(get_current_player),
) -> dict:
    """Self-only alias for avatar upload (authenticated identity must match)."""
    if player_id != current_player_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": "You may only change your own avatar"},
        )
    return await upload_my_avatar(request, current_player_id)


@router.delete("/players/me/avatar")
async def delete_my_avatar(player_id: str = Depends(get_current_player)) -> dict:
    database = mongodb_client.database
    if database is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "DATABASE_UNAVAILABLE", "message": "Database not connected"},
        )
    bucket = AsyncIOMotorGridFSBucket(database, bucket_name="avatars")
    old = database["avatars.files"].find({"metadata.player_id": player_id}, {"_id": 1})
    async for doc in old:
        try:
            await bucket.delete(doc["_id"])
        except Exception:  # noqa: BLE001
            pass
    await database["players"].update_one(
        {"player_id": player_id}, {"$set": {"avatar_url": None}}
    )
    return {"player_id": player_id, "avatar_url": None}


@router.get("/players/{player_id}/avatar")
async def get_player_avatar(player_id: str) -> Response:
    database = mongodb_client.database
    if database is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "DATABASE_UNAVAILABLE", "message": "Database not connected"},
        )
    file_doc = await database["avatars.files"].find_one(
        {"metadata.player_id": player_id},
        sort=[("uploadDate", -1)],
    )
    if file_doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "AVATAR_NOT_FOUND", "message": "Avatar not found"},
        )
    bucket = AsyncIOMotorGridFSBucket(database, bucket_name="avatars")
    stream = await bucket.open_download_stream(file_doc["_id"])
    data = await stream.read()
    metadata = file_doc.get("metadata") or {}
    content_type = metadata.get("content_type") or "application/octet-stream"
    return Response(
        content=data,
        media_type=content_type,
        headers={"Cache-Control": "public, max-age=3600"},
    )
