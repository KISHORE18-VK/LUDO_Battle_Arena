"""Authentication data repository.

Defines the ``PlayerRepository`` protocol and an in-memory implementation used
during Phase 1. The repository boundary is intentional: Phase 2 (database
integration) can swap in a MongoDB-backed implementation without changing the
auth service or routes.

No database connection is attempted here; connectivity is not claimed until
verified in Phase 2.
"""

from __future__ import annotations

import threading
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Optional, Protocol, runtime_checkable


@dataclass
class PlayerRecord:
    """Stored representation of a registered player.

    Authentication credentials (password hash) are kept here; public profile
    fields are also stored for convenience until a separate profiles table is
    introduced in a later phase.
    """

    id: str
    username: str
    email: str
    password_hash: str
    display_name: Optional[str] = None
    avatar_url: Optional[str] = None
    account_status: str = "active"
    created_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    last_active_at: Optional[datetime] = None
    match_stats: dict = field(default_factory=dict)
    win_stats: dict = field(default_factory=dict)
    ranking: Optional[int] = None


@dataclass
class RefreshTokenRecord:
    """Stored refresh token.

    Kept in memory for Phase 1; persisted to MongoDB in Phase 2.
    """

    token: str
    player_id: str
    expires_at: datetime


@runtime_checkable
class PlayerRepository(Protocol):
    """Protocol for player data access.

    Implementations may be in-memory (Phase 1) or MongoDB-backed (Phase 2).
    """

    def get_by_id(self, player_id: str) -> Optional[PlayerRecord]: ...
    def get_by_username(self, username: str) -> Optional[PlayerRecord]: ...
    def get_by_email(self, email: str) -> Optional[PlayerRecord]: ...
    def create(self, record: PlayerRecord) -> PlayerRecord: ...
    def update(self, player_id: str, updates: dict) -> Optional[PlayerRecord]: ...
    def store_refresh_token(self, record: RefreshTokenRecord) -> None: ...
    def get_refresh_token(self, token: str) -> Optional[RefreshTokenRecord]: ...
    def delete_refresh_token(self, token: str) -> None: ...


class InMemoryPlayerRepository:
    """Thread-safe in-memory player repository.

    Used for Phase 1. All data is lost when the process restarts; this is
    acceptable until Phase 2 adds MongoDB persistence.
    """

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._players: dict[str, PlayerRecord] = {}
        self._by_username: dict[str, str] = {}
        self._by_email: dict[str, str] = {}
        self._refresh_tokens: dict[str, RefreshTokenRecord] = {}

    # ------------------------------------------------------------------
    # players
    # ------------------------------------------------------------------
    def get_by_id(self, player_id: str) -> Optional[PlayerRecord]:
        with self._lock:
            return self._players.get(player_id)

    def get_by_username(self, username: str) -> Optional[PlayerRecord]:
        with self._lock:
            pid = self._by_username.get(username.lower())
            if pid is None:
                return None
            return self._players.get(pid)

    def get_by_email(self, email: str) -> Optional[PlayerRecord]:
        with self._lock:
            pid = self._by_email.get(email.lower())
            if pid is None:
                return None
            return self._players.get(pid)

    def create(self, record: PlayerRecord) -> PlayerRecord:
        with self._lock:
            if record.id in self._players:
                raise ValueError(f"Player {record.id} already exists")
            if record.username.lower() in self._by_username:
                raise ValueError(f"Username '{record.username}' is already taken")
            if record.email.lower() in self._by_email:
                raise ValueError(f"Email '{record.email}' is already taken")
            self._players[record.id] = record
            self._by_username[record.username.lower()] = record.id
            self._by_email[record.email.lower()] = record.id
            return record

    def update(self, player_id: str, updates: dict) -> Optional[PlayerRecord]:
        with self._lock:
            record = self._players.get(player_id)
            if record is None:
                return None
            for key, value in updates.items():
                if hasattr(record, key):
                    setattr(record, key, value)
            self._players[player_id] = record
            return record

    # ------------------------------------------------------------------
    # refresh tokens
    # ------------------------------------------------------------------
    def store_refresh_token(self, record: RefreshTokenRecord) -> None:
        with self._lock:
            self._refresh_tokens[record.token] = record

    def get_refresh_token(self, token: str) -> Optional[RefreshTokenRecord]:
        with self._lock:
            return self._refresh_tokens.get(token)

    def delete_refresh_token(self, token: str) -> None:
        with self._lock:
            self._refresh_tokens.pop(token, None)


# Module-level singleton. Injected into routes via get_player_repository().
_repository: Optional[InMemoryPlayerRepository] = None


def get_player_repository() -> InMemoryPlayerRepository:
    """Return the (singleton) player repository instance.

    FastAPI dependency injection uses this to supply the repository to route
    handlers. Phase 2 can replace this with a MongoDB-backed factory.
    """
    global _repository
    if _repository is None:
        _repository = InMemoryPlayerRepository()
    return _repository
