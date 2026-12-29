"""Persistent session-family repository, auth events and shared rate limiting.

Sessions replace the legacy plaintext ``refresh_tokens`` collection for all new
logins. Only a SHA-256 digest of the opaque refresh secret is stored; access
tokens carry a ``sid`` claim validated against this collection so logging out
or revoking a session disables its access tokens immediately.
"""

from __future__ import annotations

import copy
import threading
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from app.core.config import settings

SESSIONS = "sessions"
AUTH_EVENTS = "auth_events"
RATE_LIMITS = "rate_limits"


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


class MongoSessionRepository:
    """Mongo-backed session family, auth event and rate-limit storage."""

    def __init__(self, database: Any) -> None:
        self._db = database

    async def ensure_indexes(self) -> None:
        sessions = self._db[SESSIONS]
        await sessions.create_index("session_id", unique=True, name="ux_session_id")
        await sessions.create_index(
            "refresh_token_hash", unique=True, name="ux_session_refresh_hash"
        )
        await sessions.create_index("family_id", name="ix_session_family")
        await sessions.create_index(
            [("user_id", 1), ("created_at", -1)], name="ix_session_user_created"
        )
        # TTL only cleans disposable, already-expired session records. It never
        # executes gameplay or lifecycle logic (that is the durable worker).
        await sessions.create_index(
            "purge_at", name="ttl_session_purge", expireAfterSeconds=0
        )
        events = self._db[AUTH_EVENTS]
        await events.create_index(
            [("user_id", 1), ("created_at", -1)], name="ix_auth_event_user"
        )
        await events.create_index(
            "created_at",
            name="ttl_auth_event",
            expireAfterSeconds=int(settings.auth_event_ttl_days) * 86400,
        )
        limits = self._db[RATE_LIMITS]
        await limits.create_index(
            "expires_at", name="ttl_rate_limit", expireAfterSeconds=0
        )

    async def create_session(self, doc: dict[str, Any]) -> None:
        await self._db[SESSIONS].insert_one(copy.deepcopy(doc))

    async def get_by_id(self, session_id: str) -> Optional[dict[str, Any]]:
        return await self._db[SESSIONS].find_one({"session_id": session_id}, {"_id": 0})

    async def get_by_refresh_hash(self, token_hash: str) -> Optional[dict[str, Any]]:
        return await self._db[SESSIONS].find_one(
            {"refresh_token_hash": token_hash}, {"_id": 0}
        )

    async def rotate(
        self,
        session_id: str,
        old_hash: str,
        new_hash: str,
        new_expires_at: datetime,
        now: datetime,
    ) -> bool:
        purge_at = new_expires_at + timedelta(days=int(settings.session_purge_grace_days))
        result = await self._db[SESSIONS].update_one(
            {
                "session_id": session_id,
                "refresh_token_hash": old_hash,
                "revoked_at": None,
                "expires_at": {"$gt": now},
            },
            {
                "$set": {
                    "refresh_token_hash": new_hash,
                    "rotated_at": now,
                    "last_used_at": now,
                    "expires_at": new_expires_at,
                    "purge_at": purge_at,
                }
            },
        )
        return bool(result.modified_count == 1)

    async def touch_used(self, session_id: str, now: datetime) -> None:
        await self._db[SESSIONS].update_one(
            {"session_id": session_id}, {"$set": {"last_used_at": now}}
        )

    async def revoke(
        self, session_id: str, reason: str, now: datetime
    ) -> bool:
        purge_at = now + timedelta(days=int(settings.session_purge_grace_days))
        result = await self._db[SESSIONS].update_one(
            {"session_id": session_id, "revoked_at": None},
            {
                "$set": {
                    "revoked_at": now,
                    "revoke_reason": reason,
                    "purge_at": purge_at,
                }
            },
        )
        return bool(result.modified_count == 1)

    async def revoke_family(self, family_id: str, reason: str, now: datetime) -> int:
        purge_at = now + timedelta(days=int(settings.session_purge_grace_days))
        result = await self._db[SESSIONS].update_many(
            {"family_id": family_id, "revoked_at": None},
            {
                "$set": {
                    "revoked_at": now,
                    "revoke_reason": reason,
                    "purge_at": purge_at,
                }
            },
        )
        return int(result.modified_count)

    async def revoke_all_for_user(
        self,
        user_id: str,
        reason: str,
        now: datetime,
        *,
        except_session_id: Optional[str] = None,
    ) -> int:
        query: dict[str, Any] = {"user_id": user_id, "revoked_at": None}
        if except_session_id:
            query["session_id"] = {"$ne": except_session_id}
        purge_at = now + timedelta(days=int(settings.session_purge_grace_days))
        result = await self._db[SESSIONS].update_many(
            query,
            {
                "$set": {
                    "revoked_at": now,
                    "revoke_reason": reason,
                    "purge_at": purge_at,
                }
            },
        )
        return int(result.modified_count)

    async def get_active(self, session_id: str, now: datetime) -> Optional[dict[str, Any]]:
        return await self._db[SESSIONS].find_one(
            {
                "session_id": session_id,
                "revoked_at": None,
                "expires_at": {"$gt": now},
            },
            {"_id": 0},
        )

    async def list_for_user(self, user_id: str) -> list[dict[str, Any]]:
        cursor = (
            self._db[SESSIONS]
            .find({"user_id": user_id}, {"_id": 0})
            .sort("created_at", -1)
            .limit(100)
        )
        docs = [doc async for doc in cursor]
        # Never expose stored token digests.
        for doc in docs:
            doc.pop("refresh_token_hash", None)
        return docs

    async def record_auth_event(self, doc: dict[str, Any]) -> None:
        payload = copy.deepcopy(doc)
        payload.setdefault("created_at", _utcnow())
        await self._db[AUTH_EVENTS].insert_one(payload)

    async def check_rate_limit(
        self, key: str, limit: int, window_seconds: int, now: datetime
    ) -> tuple[bool, int]:
        """Atomic fixed-window counter. Returns ``(allowed, retry_after_seconds)``."""
        cutoff = now - timedelta(seconds=window_seconds)
        expires_at = now + timedelta(seconds=window_seconds)
        pipeline = [
            {
                "$set": {
                    "window_start": {
                        "$cond": [
                            {"$gt": ["$window_start", cutoff]},
                            "$window_start",
                            now,
                        ]
                    },
                    "count": {
                        "$cond": [
                            {"$gt": ["$window_start", cutoff]},
                            {"$add": [{"$ifNull": ["$count", 0]}, 1]},
                            1,
                        ]
                    },
                    "expires_at": expires_at,
                }
            }
        ]
        from pymongo import ReturnDocument

        doc = await self._db[RATE_LIMITS].find_one_and_update(
            {"_id": key},
            pipeline,
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
        count = int((doc or {}).get("count", 1))
        if count <= limit:
            return True, 0
        start = _as_utc((doc or {}).get("window_start", now))
        retry = max(1, int(window_seconds - (now - start).total_seconds()))
        return False, retry


class InMemorySessionRepository:
    """Thread-safe in-memory implementation used by unit tests."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.sessions: dict[str, dict[str, Any]] = {}
        self.events: list[dict[str, Any]] = []
        self.rate_limits: dict[str, dict[str, Any]] = {}

    async def ensure_indexes(self) -> None:
        return None

    async def create_session(self, doc: dict[str, Any]) -> None:
        with self._lock:
            self.sessions[doc["session_id"]] = copy.deepcopy(doc)

    async def get_by_id(self, session_id: str) -> Optional[dict[str, Any]]:
        with self._lock:
            doc = self.sessions.get(session_id)
            return copy.deepcopy(doc) if doc else None

    async def get_by_refresh_hash(self, token_hash: str) -> Optional[dict[str, Any]]:
        with self._lock:
            for doc in self.sessions.values():
                if doc.get("refresh_token_hash") == token_hash:
                    return copy.deepcopy(doc)
            return None

    async def rotate(
        self,
        session_id: str,
        old_hash: str,
        new_hash: str,
        new_expires_at: datetime,
        now: datetime,
    ) -> bool:
        with self._lock:
            doc = self.sessions.get(session_id)
            if (
                doc is None
                or doc.get("refresh_token_hash") != old_hash
                or doc.get("revoked_at") is not None
                or _as_utc(doc["expires_at"]) <= now
            ):
                return False
            doc["refresh_token_hash"] = new_hash
            doc["rotated_at"] = now
            doc["last_used_at"] = now
            doc["expires_at"] = new_expires_at
            doc["purge_at"] = new_expires_at + timedelta(
                days=int(settings.session_purge_grace_days)
            )
            return True

    async def touch_used(self, session_id: str, now: datetime) -> None:
        with self._lock:
            doc = self.sessions.get(session_id)
            if doc is not None:
                doc["last_used_at"] = now

    async def revoke(self, session_id: str, reason: str, now: datetime) -> bool:
        with self._lock:
            doc = self.sessions.get(session_id)
            if doc is None or doc.get("revoked_at") is not None:
                return False
            doc["revoked_at"] = now
            doc["revoke_reason"] = reason
            doc["purge_at"] = now + timedelta(
                days=int(settings.session_purge_grace_days)
            )
            return True

    async def revoke_family(self, family_id: str, reason: str, now: datetime) -> int:
        count = 0
        with self._lock:
            for doc in self.sessions.values():
                if doc.get("family_id") == family_id and doc.get("revoked_at") is None:
                    doc["revoked_at"] = now
                    doc["revoke_reason"] = reason
                    doc["purge_at"] = now + timedelta(
                        days=int(settings.session_purge_grace_days)
                    )
                    count += 1
        return count

    async def revoke_all_for_user(
        self,
        user_id: str,
        reason: str,
        now: datetime,
        *,
        except_session_id: Optional[str] = None,
    ) -> int:
        count = 0
        with self._lock:
            for doc in self.sessions.values():
                if (
                    doc.get("user_id") == user_id
                    and doc.get("revoked_at") is None
                    and (not except_session_id or doc.get("session_id") != except_session_id)
                ):
                    doc["revoked_at"] = now
                    doc["revoke_reason"] = reason
                    doc["purge_at"] = now + timedelta(
                        days=int(settings.session_purge_grace_days)
                    )
                    count += 1
        return count

    async def get_active(self, session_id: str, now: datetime) -> Optional[dict[str, Any]]:
        with self._lock:
            doc = self.sessions.get(session_id)
            if (
                doc is None
                or doc.get("revoked_at") is not None
                or _as_utc(doc["expires_at"]) <= now
            ):
                return None
            return copy.deepcopy(doc)

    async def list_for_user(self, user_id: str) -> list[dict[str, Any]]:
        with self._lock:
            docs = [
                copy.deepcopy(doc)
                for doc in self.sessions.values()
                if doc.get("user_id") == user_id
            ]
        docs.sort(key=lambda d: d.get("created_at", _utcnow()), reverse=True)
        for doc in docs:
            doc.pop("refresh_token_hash", None)
        return docs

    async def record_auth_event(self, doc: dict[str, Any]) -> None:
        payload = copy.deepcopy(doc)
        payload.setdefault("created_at", _utcnow())
        self.events.append(payload)

    async def check_rate_limit(
        self, key: str, limit: int, window_seconds: int, now: datetime
    ) -> tuple[bool, int]:
        with self._lock:
            entry = self.rate_limits.get(key)
            cutoff = now - timedelta(seconds=window_seconds)
            if entry is None or _as_utc(entry["window_start"]) <= cutoff:
                self.rate_limits[key] = {"window_start": now, "count": 1}
                return True, 0
            entry["count"] = int(entry["count"]) + 1
            if entry["count"] <= limit:
                return True, 0
            elapsed = (now - _as_utc(entry["window_start"])).total_seconds()
            return False, max(1, int(window_seconds - elapsed))
