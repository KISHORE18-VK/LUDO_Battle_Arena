"""FastAPI dependency wiring for the matches module."""

from __future__ import annotations

from fastapi import HTTPException, status

from app.infrastructure.database.client import mongodb_client

from .repository import MongoMatchRepository
from .service import MatchService
from .stats import MongoStatsRepository

_service: MatchService | None = None
_service_database_id: int | None = None


def reset_match_service_cache() -> None:
    """Test helper: drop the cached Mongo-backed service (not the DB data)."""
    global _service, _service_database_id
    _service = None
    _service_database_id = None


async def get_match_service() -> MatchService:
    """Return a process-wide MatchService bound to the connected MongoDB.

    Rebuilt automatically if the underlying database object changes (e.g. a
    reconnect). A single instance is important: per-match asyncio locks and
    the queue lock live on the service.
    """
    global _service, _service_database_id
    database = mongodb_client.database
    if database is None or not mongodb_client.is_connected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "DATABASE_UNAVAILABLE", "message": "Database not connected"},
        )
    if _service is None or _service_database_id != id(database):
        repository = MongoMatchRepository(database)
        await repository.ensure_indexes()
        stats = MongoStatsRepository(database)
        await stats.ensure_indexes()
        _service = MatchService(repository, stats_repository=stats)
        _service_database_id = id(database)
        # Bind the process-wide realtime hub so WebSocket clients receive
        # pushes for REST actions, sweeper auto-skips and terminations alike.
        from app.modules.realtime.hub import realtime_hub

        realtime_hub.bind(_service)
    return _service
