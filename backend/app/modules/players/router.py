"""Player API routes.

Endpoints:

    GET   /api/v1/players/{player_id}  - get a player's public profile
    GET   /api/v1/health/db            - database connectivity health check

Route handlers use dependency injection to receive the MongoDB database;
they never instantiate a MongoDB client directly.
"""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.infrastructure.database.client import mongodb_client
from app.infrastructure.database.connection import get_database, DatabaseDep
from app.modules.players.models import PlayerRecord
from app.modules.players.repository import MongoDBPlayerRepository

router = APIRouter(tags=["players"])


def get_player_repo(db: DatabaseDep) -> MongoDBPlayerRepository:
    """Dependency that provides a MongoDBPlayerRepository."""
    return MongoDBPlayerRepository(db)


@router.get("/players/{player_id}", response_model=PlayerRecord)
async def get_player(
    player_id: str,
    repo: MongoDBPlayerRepository = Depends(get_player_repo),
) -> PlayerRecord:
    """Return a player's public profile by their stable player ID."""
    player = await repo.get_by_id(player_id)
    if player is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Player {player_id} not found",
        )
    return player


@router.get("/health/db", tags=["health"])
async def database_health() -> dict:
    """Return MongoDB connectivity status."""
    connected = await mongodb_client.health_check()
    return {
        "database": "connected" if connected else "disconnected",
        "status": "healthy" if connected else "degraded",
    }
