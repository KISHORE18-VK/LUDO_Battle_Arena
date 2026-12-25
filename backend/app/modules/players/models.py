"""Player document schemas for MongoDB.

Defines the document structure for the ``players`` collection and helper
functions for converting between domain records and MongoDB documents.

All timestamps are stored as UTC datetimes. The ``player_id`` field is a
stable, application-generated identifier (UUID string) separate from
MongoDB's internal ``_id``.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from pydantic import BaseModel, EmailStr, Field


class PlayerStats(BaseModel):
    """Aggregate match statistics for a player."""

    games_played: int = Field(default=0, ge=0)
    wins: int = Field(default=0, ge=0)
    losses: int = Field(default=0, ge=0)


class PlayerWinStats(BaseModel):
    """Win-related statistics."""

    total_wins: int = Field(default=0, ge=0)
    win_percentage: float = Field(default=0.0, ge=0.0, le=100.0)


class PlayerDocument(BaseModel):
    """MongoDB document for the ``players`` collection.

    Fields:
        player_id: Stable, application-generated unique identifier.
        username: Unique username (indexed).
        email: Unique email address (indexed).
        password_hash: bcrypt hash of the player's password.
        display_name: Public display name (optional).
        avatar_url: URL to the player's avatar (optional).
        account_status: One of "active", "suspended", "deleted".
        created_at: UTC timestamp when the account was created.
        last_active_at: UTC timestamp of the player's last activity.
        match_stats: Aggregate match statistics.
        win_stats: Win-related statistics.
        ranking: Optional leaderboard ranking position.
    """

    player_id: str = Field(..., description="Stable unique player identifier")
    username: str = Field(..., min_length=3, max_length=30)
    email: EmailStr
    password_hash: str
    display_name: Optional[str] = Field(default=None, max_length=50)
    avatar_url: Optional[str] = None
    account_status: str = Field(default="active", max_length=20)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    last_active_at: Optional[datetime] = None
    match_stats: PlayerStats = Field(default_factory=PlayerStats)
    win_stats: PlayerWinStats = Field(default_factory=PlayerWinStats)
    ranking: Optional[int] = Field(default=None, ge=1)

    def to_mongo_dict(self) -> dict:
        """Serialize to a MongoDB-compatible dict (excludes unset defaults)."""
        return self.model_dump(exclude_none=True)

    @classmethod
    def from_mongo_dict(cls, data: dict) -> "PlayerDocument":
        """Deserialize from a MongoDB document dict.

        MongoDB stores ``_id`` separately; we pop it before validation.
        """
        data = dict(data)
        data.pop("_id", None)
        # Ensure datetimes are naive-aware UTC; pydantic handles most cases.
        return cls(**data)

    def to_record(self) -> PlayerRecord:
        """Convert to an application-facing PlayerRecord."""
        return PlayerRecord(
            id=self.player_id,
            username=self.username,
            email=self.email,
            password_hash=self.password_hash,
            display_name=self.display_name,
            avatar_url=self.avatar_url,
            account_status=self.account_status,
            created_at=self.created_at,
            last_active_at=self.last_active_at,
            match_stats=self.match_stats.model_dump(),
            win_stats=self.win_stats.model_dump(),
            ranking=self.ranking,
        )


class PlayerRecord(BaseModel):
    """Application-facing player record (auth data separated from public profile).

    Authentication credentials (password_hash) are included here because the
    repository layer owns both until a separate credentials table is introduced
    in a later phase.
    """

    id: str
    username: str
    email: EmailStr
    password_hash: str
    display_name: Optional[str] = None
    avatar_url: Optional[str] = None
    account_status: str = "active"
    created_at: datetime
    last_active_at: Optional[datetime] = None
    match_stats: dict = Field(default_factory=dict)
    win_stats: dict = Field(default_factory=dict)
    ranking: Optional[int] = None

    @classmethod
    def from_document(cls, doc: PlayerDocument) -> "PlayerRecord":
        return cls(
            id=doc.player_id,
            username=doc.username,
            email=doc.email,
            password_hash=doc.password_hash,
            display_name=doc.display_name,
            avatar_url=doc.avatar_url,
            account_status=doc.account_status,
            created_at=doc.created_at,
            last_active_at=doc.last_active_at,
            match_stats=doc.match_stats.model_dump(),
            win_stats=doc.win_stats.model_dump(),
            ranking=doc.ranking,
        )
