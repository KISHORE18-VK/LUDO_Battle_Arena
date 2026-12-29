"""MongoDB-backed player repository.

Implements the async player data-access layer using Motor (async MongoDB
driver). This is the Phase 2 implementation that can replace
:class:`app.modules.authentication.repository.InMemoryPlayerRepository`
once MongoDB connectivity is verified.

All timestamps are stored and returned as UTC datetimes. The ``player_id``
is a stable, application-generated identifier (UUID string) used as the
application-level key; MongoDB's internal ``_id`` is opaque to callers.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Optional

from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo.errors import DuplicateKeyError

from app.core.config import settings
from app.modules.players.models import (
    PlayerDocument,
    PlayerRecord,
    PlayerStats,
    PlayerWinStats,
)

logger = logging.getLogger(__name__)


class MongoDBPlayerRepository:
    """MongoDB-backed player data access.

    Uses Motor (async) for all operations. Collection: ``players``.

    Indexes created on :meth:`ensure_indexes`:
        * Unique index on ``player_id``
        * Unique index on ``username`` (case-insensitive via collation)
        * Unique index on ``email`` (case-insensitive via collation)
        * Index on ``account_status`` for status-based queries
    """

    COLLECTION = "players"

    def __init__(self, database: AsyncIOMotorDatabase) -> None:
        self._db = database
        self._collection = database[self.COLLECTION]

    # ------------------------------------------------------------------
    # index management
    # ------------------------------------------------------------------
    async def ensure_indexes(self) -> None:
        """Create required indexes. Idempotent (safe to call repeatedly)."""
        await self._collection.create_index(
            "player_id", unique=True, name="ux_players_player_id"
        )
        await self._collection.create_index(
            "username",
            unique=True,
            name="ux_players_username",
            collation={"locale": "en", "strength": 2},  # case-insensitive
        )
        await self._collection.create_index(
            "email",
            unique=True,
            name="ux_players_email",
            collation={"locale": "en", "strength": 2},  # case-insensitive
        )
        await self._collection.create_index(
            "account_status", name="ix_players_account_status"
        )
        logger.info("Player collection indexes ensured")

    # ------------------------------------------------------------------
    # CRUD
    # ------------------------------------------------------------------
    async def create(self, record: PlayerRecord) -> PlayerRecord:
        """Insert a new player document.

        Raises:
            ValueError: If username or email already exists (duplicate key).
        """
        doc = PlayerDocument(
            player_id=record.id,
            username=record.username,
            email=record.email,
            password_hash=record.password_hash,
            display_name=record.display_name,
            avatar_url=record.avatar_url,
            account_status=record.account_status,
            created_at=record.created_at,
            last_active_at=record.last_active_at,
            match_stats=(
                PlayerStats(**record.match_stats) if record.match_stats else PlayerStats()
            ),
            win_stats=(
                PlayerWinStats(**record.win_stats) if record.win_stats else PlayerWinStats()
            ),
            ranking=record.ranking,
        )
        try:
            await self._collection.insert_one(doc.to_mongo_dict())
        except DuplicateKeyError as exc:
            message = str(exc)
            if "username" in message:
                raise ValueError(f"Username '{record.username}' is already taken") from exc
            if "email" in message:
                raise ValueError(f"Email '{record.email}' is already registered") from exc
            raise ValueError(f"Player {record.id} already exists") from exc
        return record

    async def get_by_id(self, player_id: str) -> Optional[PlayerRecord]:
        """Return a player by their stable ``player_id``."""
        doc = await self._collection.find_one({"player_id": player_id})
        if doc is None:
            return None
        return PlayerDocument.from_mongo_dict(doc).to_record()

    async def get_by_username(self, username: str) -> Optional[PlayerRecord]:
        """Return a player by username (case-insensitive)."""
        doc = await self._collection.find_one(
            {"username": username},
            collation={"locale": "en", "strength": 2},
        )
        if doc is None:
            return None
        return PlayerDocument.from_mongo_dict(doc).to_record()

    async def get_by_email(self, email: str) -> Optional[PlayerRecord]:
        """Return a player by email (case-insensitive)."""
        doc = await self._collection.find_one(
            {"email": email},
            collation={"locale": "en", "strength": 2},
        )
        if doc is None:
            return None
        return PlayerDocument.from_mongo_dict(doc).to_record()

    async def update(self, player_id: str, updates: dict) -> Optional[PlayerRecord]:
        """Update a player's fields by ``player_id``.

        Returns the updated record, or None if not found.
        """
        # Remove None values so we don't overwrite with null.
        clean_updates = {k: v for k, v in updates.items() if v is not None}
        if not clean_updates:
            return await self.get_by_id(player_id)

        result = await self._collection.find_one_and_update(
            {"player_id": player_id},
            {"$set": clean_updates},
            return_document=True,  # return the updated document
        )
        if result is None:
            return None
        return PlayerDocument.from_mongo_dict(result).to_record()

    async def delete(self, player_id: str) -> bool:
        """Soft-delete by setting account_status to "deleted". Returns True if found."""
        result = await self._collection.update_one(
            {"player_id": player_id},
            {"$set": {"account_status": "deleted"}},
        )
        return result.matched_count > 0

    # ------------------------------------------------------------------
    # stats / activity
    # ------------------------------------------------------------------
    async def mark_active(self, player_id: str) -> None:
        """Update ``last_active_at`` to now."""
        await self._collection.update_one(
            {"player_id": player_id},
            {"$set": {"last_active_at": datetime.now(timezone.utc)}},
        )

    async def list_leaderboard(self, limit: int = 50) -> list[dict]:
        """Return public leaderboard rows derived from ranked stats.

        Only players with at least one completed ranked match are included.
        Projection omits credentials and email.
        """
        projection = {
            "_id": 0,
            "player_id": 1,
            "username": 1,
            "display_name": 1,
            "avatar_url": 1,
            "match_stats": 1,
            "win_stats": 1,
            "ranking": 1,
        }
        cursor = self._collection.find(
            {"account_status": {"$ne": "deleted"}}, projection
        )
        rows: list[dict] = []
        async for doc in cursor:
            stats = doc.get("match_stats") or {}
            games = int(stats.get("games_played", 0) or 0)
            if games <= 0:
                continue
            wins = int(stats.get("wins", 0) or 0)
            win_stats = doc.get("win_stats") or {}
            rows.append(
                {
                    "player_id": doc.get("player_id"),
                    "username": doc.get("username"),
                    "display_name": doc.get("display_name"),
                    "avatar_url": doc.get("avatar_url"),
                    "games_played": games,
                    "wins": wins,
                    "losses": int(stats.get("losses", 0) or 0),
                    "win_percentage": float(
                        win_stats.get("win_percentage", (wins / games * 100.0) if games else 0.0)
                    ),
                }
            )
        rows.sort(
            key=lambda r: (
                -r["wins"],
                -r["win_percentage"],
                -r["games_played"],
                r["username"] or "",
            )
        )
        return rows[:limit]

    async def increment_match_stats(
        self, player_id: str, games_played: int = 0, wins: int = 0, losses: int = 0
    ) -> None:
        """Increment match statistics counters."""
        update: dict = {}
        if games_played:
            update["$inc"] = {"match_stats.games_played": games_played}
        if wins:
            update.setdefault("$inc", {})["match_stats.wins"] = wins
        if losses:
            update.setdefault("$inc", {})["match_stats.losses"] = losses
        if update:
            await self._collection.update_one({"player_id": player_id}, update)
