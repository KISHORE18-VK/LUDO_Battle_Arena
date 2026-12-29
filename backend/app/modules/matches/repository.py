"""Persistence layer for matches, events, idempotency keys, queue and audits.

Two implementations share one protocol:

* :class:`MongoMatchRepository` - production persistence (Motor / MongoDB).
* :class:`InMemoryMatchRepository` - deterministic unit/API tests.

Collections (created additively; existing auth/player collections untouched):

``matches``            one document per room/match (state, config, revision)
``match_events``       append-only domain event stream (one doc per event)
``match_actions``      idempotency records keyed by (match_id, client_action_id)
``matchmaking_queue``  public matchmaking waiting/matching entries
``audit_logs``         lifecycle/audit trail (admin termination, optional time limit, ...)
"""

from __future__ import annotations

import copy
from datetime import datetime, timedelta, timezone
from typing import Any, Optional, Protocol, runtime_checkable

from pymongo.errors import DuplicateKeyError


_INT64_MIN = -(2**63)
_INT64_MAX = 2**63 - 1


def _mongo_safe(value: Any) -> Any:
    """Make values BSON-safe without losing data.

    Python ints outside signed 64-bit range (notably the engine's unsigned
    64-bit ``rng_state``) cannot be stored as BSON numbers. They are stored as
    decimal strings; ``state_from_dict`` already restores them via ``int()``.
    """
    if isinstance(value, bool) or value is None:
        return value
    if isinstance(value, int):
        if _INT64_MIN <= value <= _INT64_MAX:
            return value
        return str(value)
    if isinstance(value, dict):
        return {key: _mongo_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_mongo_safe(item) for item in value]
    return value


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


MATCHES = "matches"
MATCH_EVENTS = "match_events"
MATCH_ACTIONS = "match_actions"
MATCHMAKING_QUEUE = "matchmaking_queue"
AUDIT_LOGS = "audit_logs"
MATCH_JOBS = "match_jobs"
MATCH_CONNECTIONS = "match_connections"
MATCH_PARTICIPANTS = "match_participants"
STAT_ENTRIES = "stat_entries"
PLAYER_STATS = "player_stats"
WORKER_LEASES = "worker_leases"


@runtime_checkable
class MatchRepository(Protocol):
    async def ensure_indexes(self) -> None: ...
    async def insert_match(self, doc: dict[str, Any]) -> None: ...
    async def get_match(self, match_id: str) -> Optional[dict[str, Any]]: ...
    async def get_match_by_invite_code(self, invite_code: str) -> Optional[dict[str, Any]]: ...
    async def update_match(self, match_id: str, expected_revision: int, set_fields: dict[str, Any]) -> bool: ...
    async def cancel_match(self, match_id: str, host_player_id: str, set_fields: dict[str, Any]) -> bool: ...
    async def list_matches_for_player(self, player_id: str, limit: int = 50) -> list[dict[str, Any]]: ...
    async def find_active_match_for_player(self, player_id: str) -> Optional[dict[str, Any]]: ...
    async def list_active_matches(self) -> list[dict[str, Any]]: ...
    async def list_waiting_matches(self) -> list[dict[str, Any]]: ...
    async def insert_events(self, events: list[dict[str, Any]]) -> None: ...
    async def get_events(self, match_id: str, since_seq: int = 0) -> list[dict[str, Any]]: ...
    async def get_action(self, match_id: str, client_action_id: str) -> Optional[dict[str, Any]]: ...
    async def insert_action(self, doc: dict[str, Any]) -> bool: ...
    async def complete_action(self, match_id: str, client_action_id: str, response: dict[str, Any], state_version: int) -> None: ...
    async def delete_action(self, match_id: str, client_action_id: str) -> None: ...
    async def get_queue_entry(self, player_id: str) -> Optional[dict[str, Any]]: ...
    async def upsert_queue_entry(self, doc: dict[str, Any]) -> None: ...
    async def list_waiting_queue(self) -> list[dict[str, Any]]: ...
    async def claim_queue_entries(self, player_ids: list[str], match_id: str) -> bool: ...
    async def mark_queue_entries_matched(self, match_id: str) -> None: ...
    async def release_queue_entries(self, match_id: str) -> None: ...
    async def cancel_queue_entry(self, player_id: str) -> bool: ...
    async def append_audit(self, doc: dict[str, Any]) -> None: ...
    async def list_audit(self, match_id: Optional[str] = None, limit: int = 200) -> list[dict[str, Any]]: ...
    # Lifecycle / durable worker / presence coordination extensions
    async def expire_waiting_match(self, match_id: str, set_fields: dict[str, Any]) -> bool: ...
    async def mark_stats_finalized(self, match_id: str, now: datetime) -> bool: ...
    async def list_completed_ranked_unfinalized(self) -> list[dict[str, Any]]: ...
    async def enqueue_job(self, doc: dict[str, Any]) -> bool: ...
    async def claim_due_job(self, worker_id: str, now: datetime, lease_seconds: int) -> Optional[dict[str, Any]]: ...
    async def complete_job(self, job_id: str, worker_id: str, status: str, now: datetime, error: Optional[str] = None) -> bool: ...
    async def delete_completed_jobs_before(self, cutoff: datetime) -> int: ...
    async def acquire_leader_lease(self, worker_id: str, now: datetime, lease_seconds: int) -> bool: ...
    async def release_leader_lease(self, worker_id: str) -> None: ...
    async def upsert_connection(self, doc: dict[str, Any]) -> None: ...
    async def touch_connection(self, connection_id: str, now: datetime, expires_at: datetime) -> bool: ...
    async def remove_connection(self, connection_id: str) -> None: ...
    async def active_connection_player_ids(self, match_id: str, now: datetime) -> set[str]: ...
    async def active_connection_count(self, match_id: str, player_id: str, now: datetime) -> int: ...


# ---------------------------------------------------------------------------
# MongoDB implementation
# ---------------------------------------------------------------------------
class MongoMatchRepository:
    """Mongo-backed repository. ``database`` is an AsyncIOMotorDatabase."""

    def __init__(self, database: Any) -> None:
        self._db = database
        self._indexes_ready = False

    async def ensure_indexes(self) -> None:
        if self._indexes_ready:
            return
        matches = self._db[MATCHES]
        await matches.create_index("match_id", unique=True, name="ux_match_id")
        await matches.create_index(
            "invite_code", unique=True, sparse=True, name="ux_invite_code"
        )
        await matches.create_index("player_ids", name="ix_player_ids")
        await matches.create_index("status", name="ix_match_status")
        await matches.create_index(
            [("player_ids", 1), ("status", 1), ("updated_at", -1), ("match_id", 1)],
            name="ix_player_status_updated",
        )
        await matches.create_index(
            [("mode", 1), ("status", 1)], name="ix_match_mode_status"
        )
        events = self._db[MATCH_EVENTS]
        await events.create_index(
            [("match_id", 1), ("seq", 1)], unique=True, name="ux_match_event_seq"
        )
        actions = self._db[MATCH_ACTIONS]
        await actions.create_index(
            [("match_id", 1), ("client_action_id", 1)],
            unique=True,
            name="ux_match_client_action",
        )
        queue = self._db[MATCHMAKING_QUEUE]
        await queue.create_index("player_id", unique=True, name="ux_queue_player")
        await queue.create_index(
            [("status", 1), ("joined_at", 1)], name="ix_queue_status_joined"
        )
        audit = self._db[AUDIT_LOGS]
        await audit.create_index(
            [("match_id", 1), ("created_at", 1)], name="ix_audit_match"
        )
        await matches.create_index(
            [("status", 1), ("created_at", 1)], name="ix_match_status_created"
        )
        jobs = self._db[MATCH_JOBS]
        await jobs.create_index("job_id", unique=True, name="ux_job_id")
        await jobs.create_index(
            "idempotency_key", unique=True, sparse=True, name="ux_job_idempotency"
        )
        await jobs.create_index(
            [("status", 1), ("due_at", 1), ("lease_until", 1)], name="ix_job_claim"
        )
        await jobs.create_index("completed_at", name="ix_job_completed")
        connections = self._db[MATCH_CONNECTIONS]
        await connections.create_index(
            "connection_id", unique=True, name="ux_connection_id"
        )
        await connections.create_index(
            [("match_id", 1), ("player_id", 1), ("expires_at", 1)],
            name="ix_connection_match_player",
        )
        # TTL only removes disposable expired connection leases. Gameplay
        # lifecycle decisions are made by the durable worker, never by TTL.
        await connections.create_index(
            "expires_at", name="ttl_connection_lease", expireAfterSeconds=0
        )
        entries = self._db[STAT_ENTRIES]
        await entries.create_index(
            [("match_id", 1), ("player_id", 1)],
            unique=True,
            name="ux_stat_entry_match_player",
        )
        await entries.create_index("player_id", name="ix_stat_entry_player")
        participants = self._db[MATCH_PARTICIPANTS]
        await participants.create_index(
            [("match_id", 1), ("player_id", 1)],
            unique=True,
            name="ux_participant_match_player",
        )
        await participants.create_index(
            [("player_id", 1), ("finished_at", -1)], name="ix_participant_player"
        )
        await self._db[PLAYER_STATS].create_index(
            "player_id", unique=True, name="ux_player_stats"
        )
        self._indexes_ready = True

    async def insert_match(self, doc: dict[str, Any]) -> None:
        try:
            await self._db[MATCHES].insert_one(_mongo_safe(copy.deepcopy(doc)))
        except DuplicateKeyError as exc:  # pragma: no cover - defensive
            raise ValueError(f"Duplicate match document: {doc.get('match_id')}") from exc

    async def get_match(self, match_id: str) -> Optional[dict[str, Any]]:
        return await self._db[MATCHES].find_one({"match_id": match_id}, {"_id": 0})

    async def get_match_by_invite_code(self, invite_code: str) -> Optional[dict[str, Any]]:
        return await self._db[MATCHES].find_one(
            {"invite_code": invite_code.upper()}, {"_id": 0}
        )

    async def update_match(self, match_id: str, expected_revision: int, set_fields: dict[str, Any]) -> bool:
        payload = _mongo_safe(copy.deepcopy(set_fields))
        result = await self._db[MATCHES].update_one(
            {"match_id": match_id, "revision": expected_revision},
            {"$set": payload, "$inc": {"revision": 1}},
        )
        return bool(result.modified_count == 1)

    async def cancel_match(self, match_id: str, host_player_id: str, set_fields: dict[str, Any]) -> bool:
        """Atomically transition a WAITING (LOBBY) arena to CANCELLED.

        The conditional update only succeeds while the arena is still waiting
        and the requesting player is its host, so a concurrent join or start
        can never be overwritten and a cancelled arena can never be revived.
        """
        payload = _mongo_safe(copy.deepcopy(set_fields))
        result = await self._db[MATCHES].update_one(
            {"match_id": match_id, "status": "LOBBY", "host_player_id": host_player_id},
            {"$set": payload, "$inc": {"revision": 1}},
        )
        return bool(result.modified_count == 1)

    async def list_matches_for_player(self, player_id: str, limit: int = 50) -> list[dict[str, Any]]:
        cursor = (
            self._db[MATCHES]
            .find({"player_ids": player_id}, {"_id": 0})
            .sort("updated_at", -1)
            .limit(limit)
        )
        return [doc async for doc in cursor]

    async def find_active_match_for_player(self, player_id: str) -> Optional[dict[str, Any]]:
        return await self._db[MATCHES].find_one(
            {"player_ids": player_id, "status": {"$in": ["LOBBY", "IN_PROGRESS"]}},
            {"_id": 0},
            sort=[("updated_at", -1), ("match_id", 1)],
        )

    async def list_active_matches(self) -> list[dict[str, Any]]:
        cursor = self._db[MATCHES].find({"status": "IN_PROGRESS"}, {"_id": 0})
        return [doc async for doc in cursor]

    async def list_waiting_matches(self) -> list[dict[str, Any]]:
        cursor = self._db[MATCHES].find({"status": "LOBBY"}, {"_id": 0})
        return [doc async for doc in cursor]

    async def insert_events(self, events: list[dict[str, Any]]) -> None:
        if not events:
            return
        await self._db[MATCH_EVENTS].insert_many(_mongo_safe(copy.deepcopy(events)), ordered=True)

    async def get_events(self, match_id: str, since_seq: int = 0) -> list[dict[str, Any]]:
        cursor = (
            self._db[MATCH_EVENTS]
            .find({"match_id": match_id, "seq": {"$gt": since_seq}}, {"_id": 0})
            .sort("seq", 1)
        )
        return [doc async for doc in cursor]

    async def get_action(self, match_id: str, client_action_id: str) -> Optional[dict[str, Any]]:
        return await self._db[MATCH_ACTIONS].find_one(
            {"match_id": match_id, "client_action_id": client_action_id}, {"_id": 0}
        )

    async def insert_action(self, doc: dict[str, Any]) -> bool:
        try:
            await self._db[MATCH_ACTIONS].insert_one(_mongo_safe(copy.deepcopy(doc)))
            return True
        except DuplicateKeyError:
            return False

    async def complete_action(self, match_id: str, client_action_id: str, response: dict[str, Any], state_version: int) -> None:
        await self._db[MATCH_ACTIONS].update_one(
            {"match_id": match_id, "client_action_id": client_action_id},
            {"$set": {"response": _mongo_safe(copy.deepcopy(response)), "state_version": state_version, "status": "completed"}},
        )

    async def delete_action(self, match_id: str, client_action_id: str) -> None:
        await self._db[MATCH_ACTIONS].delete_one(
            {"match_id": match_id, "client_action_id": client_action_id, "status": "pending"}
        )

    async def get_queue_entry(self, player_id: str) -> Optional[dict[str, Any]]:
        return await self._db[MATCHMAKING_QUEUE].find_one({"player_id": player_id}, {"_id": 0})

    async def upsert_queue_entry(self, doc: dict[str, Any]) -> None:
        await self._db[MATCHMAKING_QUEUE].replace_one(
            {"player_id": doc["player_id"]}, _mongo_safe(copy.deepcopy(doc)), upsert=True
        )

    async def list_waiting_queue(self) -> list[dict[str, Any]]:
        cursor = (
            self._db[MATCHMAKING_QUEUE]
            .find({"status": "waiting"}, {"_id": 0})
            .sort([("joined_at", 1), ("player_id", 1)])
        )
        return [doc async for doc in cursor]

    async def claim_queue_entries(self, player_ids: list[str], match_id: str) -> bool:
        unique = list(dict.fromkeys(player_ids))
        if not unique:
            return False
        result = await self._db[MATCHMAKING_QUEUE].update_many(
            {"player_id": {"$in": unique}, "status": "waiting"},
            {"$set": {"status": "matching", "match_id": match_id, "updated_at": _utcnow()}},
        )
        if bool(result.modified_count == len(unique)):
            return True
        # All-or-nothing: a partial claim must be rolled back so unmatched
        # players are not stranded in "matching".
        await self.release_queue_entries(match_id)
        return False

    async def mark_queue_entries_matched(self, match_id: str) -> None:
        await self._db[MATCHMAKING_QUEUE].update_many(
            {"match_id": match_id, "status": "matching"},
            {"$set": {"status": "matched", "updated_at": _utcnow()}},
        )

    async def release_queue_entries(self, match_id: str) -> None:
        await self._db[MATCHMAKING_QUEUE].update_many(
            {"match_id": match_id, "status": "matching"},
            {"$set": {"status": "waiting", "match_id": None, "updated_at": _utcnow()}},
        )

    async def cancel_queue_entry(self, player_id: str) -> bool:
        result = await self._db[MATCHMAKING_QUEUE].update_one(
            {"player_id": player_id, "status": "waiting"},
            {"$set": {"status": "cancelled", "updated_at": _utcnow()}},
        )
        return bool(result.modified_count == 1)

    async def append_audit(self, doc: dict[str, Any]) -> None:
        await self._db[AUDIT_LOGS].insert_one(_mongo_safe(copy.deepcopy(doc)))

    async def list_audit(self, match_id: Optional[str] = None, limit: int = 200) -> list[dict[str, Any]]:
        query: dict[str, Any] = {} if match_id is None else {"match_id": match_id}
        cursor = (
            self._db[AUDIT_LOGS]
            .find(query, {"_id": 0})
            .sort([("created_at", 1), ("_id", 1)])
            .limit(limit)
        )
        return [doc async for doc in cursor]

    # -- lifecycle / worker / presence -------------------------------------
    async def expire_waiting_match(self, match_id: str, set_fields: dict[str, Any]) -> bool:
        payload = _mongo_safe(copy.deepcopy(set_fields))
        result = await self._db[MATCHES].update_one(
            {"match_id": match_id, "status": "LOBBY"},
            {"$set": payload, "$inc": {"revision": 1}},
        )
        return bool(result.modified_count == 1)

    async def mark_stats_finalized(self, match_id: str, now: datetime) -> bool:
        result = await self._db[MATCHES].update_one(
            {"match_id": match_id, "stats_finalized_at": None},
            {"$set": {"stats_finalized_at": now, "updated_at": now}},
        )
        return bool(result.modified_count == 1)

    async def list_completed_ranked_unfinalized(self) -> list[dict[str, Any]]:
        cursor = self._db[MATCHES].find(
            {
                "status": "COMPLETED",
                "config.ranked": True,
                "stats_finalized_at": None,
            },
            {"_id": 0},
        )
        return [doc async for doc in cursor]

    async def enqueue_job(self, doc: dict[str, Any]) -> bool:
        payload = _mongo_safe(copy.deepcopy(doc))
        try:
            await self._db[MATCH_JOBS].insert_one(payload)
            return True
        except DuplicateKeyError:
            return False

    async def claim_due_job(
        self, worker_id: str, now: datetime, lease_seconds: int
    ) -> Optional[dict[str, Any]]:
        from pymongo import ReturnDocument

        lease_until = now + timedelta(seconds=int(lease_seconds))
        doc = await self._db[MATCH_JOBS].find_one_and_update(
            {
                "due_at": {"$lte": now},
                "$or": [
                    {"status": "pending"},
                    {"status": "leased", "lease_until": {"$lte": now}},
                ],
            },
            {
                "$set": {
                    "status": "leased",
                    "lease_owner": worker_id,
                    "lease_until": lease_until,
                    "updated_at": now,
                },
                "$inc": {"attempts": 1},
            },
            sort=[("due_at", 1), ("created_at", 1)],
            return_document=ReturnDocument.AFTER,
            projection={"_id": 0},
        )
        return doc

    async def complete_job(
        self,
        job_id: str,
        worker_id: str,
        status: str,
        now: datetime,
        error: Optional[str] = None,
    ) -> bool:
        result = await self._db[MATCH_JOBS].update_one(
            {"job_id": job_id, "lease_owner": worker_id, "status": "leased"},
            {
                "$set": {
                    "status": status,
                    "completed_at": now if status == "done" else None,
                    "last_error": error,
                    "updated_at": now,
                    "lease_owner": None,
                    "lease_until": None,
                    "expire_at": now,
                }
            },
        )
        return bool(result.modified_count == 1)

    async def delete_completed_jobs_before(self, cutoff: datetime) -> int:
        result = await self._db[MATCH_JOBS].delete_many(
            {"status": "done", "completed_at": {"$lt": cutoff}}
        )
        return int(result.deleted_count)

    async def acquire_leader_lease(
        self, worker_id: str, now: datetime, lease_seconds: int
    ) -> bool:
        lease_until = now + timedelta(seconds=int(lease_seconds))
        try:
            result = await self._db[WORKER_LEASES].update_one(
                {
                    "_id": "primary",
                    "$or": [
                        {"owner": worker_id},
                        {"lease_until": {"$lte": now}},
                    ],
                },
                {
                    "$set": {
                        "owner": worker_id,
                        "lease_until": lease_until,
                        "updated_at": now,
                    }
                },
                upsert=True,
            )
            return bool(result.matched_count == 1 or result.upserted_id is not None)
        except DuplicateKeyError:
            return False

    async def release_leader_lease(self, worker_id: str) -> None:
        await self._db[WORKER_LEASES].delete_one({"_id": "primary", "owner": worker_id})

    async def upsert_connection(self, doc: dict[str, Any]) -> None:
        payload = _mongo_safe(copy.deepcopy(doc))
        await self._db[MATCH_CONNECTIONS].replace_one(
            {"connection_id": payload["connection_id"]}, payload, upsert=True
        )

    async def touch_connection(
        self, connection_id: str, now: datetime, expires_at: datetime
    ) -> bool:
        result = await self._db[MATCH_CONNECTIONS].update_one(
            {"connection_id": connection_id},
            {"$set": {"last_seen_at": now, "expires_at": expires_at}},
        )
        return bool(result.matched_count == 1)

    async def remove_connection(self, connection_id: str) -> None:
        await self._db[MATCH_CONNECTIONS].delete_one({"connection_id": connection_id})

    async def active_connection_player_ids(self, match_id: str, now: datetime) -> set[str]:
        players = await self._db[MATCH_CONNECTIONS].distinct(
            "player_id", {"match_id": match_id, "expires_at": {"$gt": now}}
        )
        return {str(p) for p in players if p}

    async def active_connection_count(
        self, match_id: str, player_id: str, now: datetime
    ) -> int:
        return int(
            await self._db[MATCH_CONNECTIONS].count_documents(
                {
                    "match_id": match_id,
                    "player_id": player_id,
                    "expires_at": {"$gt": now},
                }
            )
        )


# ---------------------------------------------------------------------------
# In-memory implementation (tests)
# ---------------------------------------------------------------------------
class InMemoryMatchRepository:
    """Dict-backed repository used by unit/API tests. Deep-copies all data."""

    def __init__(self) -> None:
        self.matches: dict[str, dict[str, Any]] = {}
        self.events: list[dict[str, Any]] = []
        self.actions: dict[tuple[str, str], dict[str, Any]] = {}
        self.queue: dict[str, dict[str, Any]] = {}
        self.audit: list[dict[str, Any]] = []
        self.jobs: dict[str, dict[str, Any]] = {}
        self.connections: dict[str, dict[str, Any]] = {}
        self.leader: Optional[dict[str, Any]] = None
        self.indexes_ensured = False

    async def ensure_indexes(self) -> None:
        self.indexes_ensured = True

    async def insert_match(self, doc: dict[str, Any]) -> None:
        match_id = doc["match_id"]
        if match_id in self.matches:
            raise ValueError(f"Duplicate match document: {match_id}")
        invite = doc.get("invite_code")
        if invite:
            for existing in self.matches.values():
                if existing.get("invite_code") == invite:
                    raise ValueError(f"Duplicate invite code: {invite}")
        self.matches[match_id] = copy.deepcopy(doc)

    async def get_match(self, match_id: str) -> Optional[dict[str, Any]]:
        doc = self.matches.get(match_id)
        return copy.deepcopy(doc) if doc is not None else None

    async def get_match_by_invite_code(self, invite_code: str) -> Optional[dict[str, Any]]:
        code = invite_code.upper()
        for doc in self.matches.values():
            if doc.get("invite_code") == code:
                return copy.deepcopy(doc)
        return None

    async def update_match(self, match_id: str, expected_revision: int, set_fields: dict[str, Any]) -> bool:
        doc = self.matches.get(match_id)
        if doc is None or doc.get("revision") != expected_revision:
            return False
        updated = copy.deepcopy(doc)
        updated.update(copy.deepcopy(set_fields))
        updated["revision"] = expected_revision + 1
        self.matches[match_id] = updated
        return True

    async def cancel_match(self, match_id: str, host_player_id: str, set_fields: dict[str, Any]) -> bool:
        doc = self.matches.get(match_id)
        if (
            doc is None
            or doc.get("status") != "LOBBY"
            or doc.get("host_player_id") != host_player_id
        ):
            return False
        updated = copy.deepcopy(doc)
        updated.update(copy.deepcopy(set_fields))
        updated["revision"] = int(doc.get("revision", 0)) + 1
        self.matches[match_id] = updated
        return True

    async def list_matches_for_player(self, player_id: str, limit: int = 50) -> list[dict[str, Any]]:
        docs = [copy.deepcopy(d) for d in self.matches.values() if player_id in d.get("player_ids", [])]
        docs.sort(key=lambda d: d.get("match_id", ""))
        docs.sort(key=lambda d: d.get("updated_at") or d["created_at"], reverse=True)
        return docs[:limit]

    async def find_active_match_for_player(self, player_id: str) -> Optional[dict[str, Any]]:
        docs = [
            doc for doc in self.matches.values()
            if player_id in doc.get("player_ids", []) and doc.get("status") in {"LOBBY", "IN_PROGRESS"}
        ]
        if not docs:
            return None
        docs.sort(key=lambda d: d.get("match_id", ""))
        docs.sort(key=lambda d: (d.get("updated_at") or d["created_at"]), reverse=True)
        return copy.deepcopy(docs[0])

    async def list_active_matches(self) -> list[dict[str, Any]]:
        return [copy.deepcopy(d) for d in self.matches.values() if d.get("status") == "IN_PROGRESS"]

    async def list_waiting_matches(self) -> list[dict[str, Any]]:
        return [copy.deepcopy(d) for d in self.matches.values() if d.get("status") == "LOBBY"]

    async def insert_events(self, events: list[dict[str, Any]]) -> None:
        for event in events:
            key = (event["match_id"], event["seq"])
            if any((e["match_id"], e["seq"]) == key for e in self.events):
                raise ValueError(f"Duplicate event seq: {key}")
        self.events.extend(copy.deepcopy(events))

    async def get_events(self, match_id: str, since_seq: int = 0) -> list[dict[str, Any]]:
        return [
            copy.deepcopy(e)
            for e in sorted(
                (e for e in self.events if e["match_id"] == match_id and e["seq"] > since_seq),
                key=lambda e: e["seq"],
            )
        ]

    async def get_action(self, match_id: str, client_action_id: str) -> Optional[dict[str, Any]]:
        record = self.actions.get((match_id, client_action_id))
        return copy.deepcopy(record) if record is not None else None

    async def insert_action(self, doc: dict[str, Any]) -> bool:
        key = (doc["match_id"], doc["client_action_id"])
        if key in self.actions:
            return False
        self.actions[key] = copy.deepcopy(doc)
        return True

    async def complete_action(self, match_id: str, client_action_id: str, response: dict[str, Any], state_version: int) -> None:
        record = self.actions.get((match_id, client_action_id))
        if record is None:
            return
        record["response"] = copy.deepcopy(response)
        record["state_version"] = state_version
        record["status"] = "completed"

    async def delete_action(self, match_id: str, client_action_id: str) -> None:
        key = (match_id, client_action_id)
        record = self.actions.get(key)
        if record is not None and record.get("status") == "pending":
            del self.actions[key]

    async def get_queue_entry(self, player_id: str) -> Optional[dict[str, Any]]:
        entry = self.queue.get(player_id)
        return copy.deepcopy(entry) if entry is not None else None

    async def upsert_queue_entry(self, doc: dict[str, Any]) -> None:
        self.queue[doc["player_id"]] = copy.deepcopy(doc)

    async def list_waiting_queue(self) -> list[dict[str, Any]]:
        entries = [copy.deepcopy(e) for e in self.queue.values() if e.get("status") == "waiting"]
        entries.sort(key=lambda e: (e["joined_at"], e["player_id"]))
        return entries

    async def claim_queue_entries(self, player_ids: list[str], match_id: str) -> bool:
        unique = list(dict.fromkeys(player_ids))
        for pid in unique:
            entry = self.queue.get(pid)
            if entry is None or entry.get("status") != "waiting":
                return False
        now = _utcnow()
        for pid in unique:
            self.queue[pid]["status"] = "matching"
            self.queue[pid]["match_id"] = match_id
            self.queue[pid]["updated_at"] = now
        return True

    async def mark_queue_entries_matched(self, match_id: str) -> None:
        now = _utcnow()
        for entry in self.queue.values():
            if entry.get("match_id") == match_id and entry.get("status") == "matching":
                entry["status"] = "matched"
                entry["updated_at"] = now

    async def release_queue_entries(self, match_id: str) -> None:
        now = _utcnow()
        for entry in self.queue.values():
            if entry.get("match_id") == match_id and entry.get("status") == "matching":
                entry["status"] = "waiting"
                entry["match_id"] = None
                entry["updated_at"] = now

    async def cancel_queue_entry(self, player_id: str) -> bool:
        entry = self.queue.get(player_id)
        if entry is None or entry.get("status") != "waiting":
            return False
        entry["status"] = "cancelled"
        entry["updated_at"] = _utcnow()
        return True

    async def append_audit(self, doc: dict[str, Any]) -> None:
        self.audit.append(copy.deepcopy(doc))

    async def list_audit(self, match_id: Optional[str] = None, limit: int = 200) -> list[dict[str, Any]]:
        entries = [copy.deepcopy(a) for a in self.audit if match_id is None or a.get("match_id") == match_id]
        return entries[:limit]

    # -- lifecycle / worker / presence -------------------------------------
    async def expire_waiting_match(self, match_id: str, set_fields: dict[str, Any]) -> bool:
        doc = self.matches.get(match_id)
        if doc is None or doc.get("status") != "LOBBY":
            return False
        updated = copy.deepcopy(doc)
        updated.update(copy.deepcopy(set_fields))
        updated["revision"] = int(doc.get("revision", 0)) + 1
        self.matches[match_id] = updated
        return True

    async def mark_stats_finalized(self, match_id: str, now: datetime) -> bool:
        doc = self.matches.get(match_id)
        if doc is None or doc.get("stats_finalized_at") is not None:
            return False
        doc["stats_finalized_at"] = now
        doc["updated_at"] = now
        return True

    async def list_completed_ranked_unfinalized(self) -> list[dict[str, Any]]:
        return [
            copy.deepcopy(doc)
            for doc in self.matches.values()
            if doc.get("status") == "COMPLETED"
            and (doc.get("config") or {}).get("ranked") is True
            and doc.get("stats_finalized_at") is None
        ]

    async def enqueue_job(self, doc: dict[str, Any]) -> bool:
        for existing in self.jobs.values():
            if existing.get("job_id") == doc.get("job_id"):
                return False
            if doc.get("idempotency_key") and existing.get("idempotency_key") == doc.get("idempotency_key"):
                return False
        self.jobs[doc["job_id"]] = copy.deepcopy(doc)
        return True

    async def claim_due_job(
        self, worker_id: str, now: datetime, lease_seconds: int
    ) -> Optional[dict[str, Any]]:
        candidates = []
        for job in self.jobs.values():
            due = job.get("due_at")
            if due is not None and _utc_aware(due) > _utc_aware(now):
                continue
            if job.get("status") == "pending" or (
                job.get("status") == "leased"
                and job.get("lease_until") is not None
                and _utc_aware(job["lease_until"]) <= _utc_aware(now)
            ):
                candidates.append(job)
        if not candidates:
            return None
        candidates.sort(
            key=lambda j: (
                _utc_aware(j.get("due_at")) if j.get("due_at") else now,
                _utc_aware(j.get("created_at")) if j.get("created_at") else now,
            )
        )
        job = candidates[0]
        job["status"] = "leased"
        job["lease_owner"] = worker_id
        job["lease_until"] = _utc_aware(now) + timedelta(seconds=int(lease_seconds))
        job["updated_at"] = _utc_aware(now)
        job["attempts"] = int(job.get("attempts", 0)) + 1
        return copy.deepcopy(job)

    async def complete_job(
        self,
        job_id: str,
        worker_id: str,
        status: str,
        now: datetime,
        error: Optional[str] = None,
    ) -> bool:
        job = self.jobs.get(job_id)
        if (
            job is None
            or job.get("lease_owner") != worker_id
            or job.get("status") != "leased"
        ):
            return False
        job["status"] = status
        job["completed_at"] = _utc_aware(now) if status == "done" else None
        job["last_error"] = error
        job["updated_at"] = _utc_aware(now)
        job["lease_owner"] = None
        job["lease_until"] = None
        return True

    async def delete_completed_jobs_before(self, cutoff: datetime) -> int:
        removed = 0
        for job_id, job in list(self.jobs.items()):
            completed = job.get("completed_at")
            if (
                job.get("status") == "done"
                and completed is not None
                and _utc_aware(completed) < _utc_aware(cutoff)
            ):
                del self.jobs[job_id]
                removed += 1
        return removed

    async def acquire_leader_lease(
        self, worker_id: str, now: datetime, lease_seconds: int
    ) -> bool:
        now_utc = _utc_aware(now)
        lease = self.leader
        if lease is not None and lease.get("owner") != worker_id:
            until = lease.get("lease_until")
            if until is not None and _utc_aware(until) > now_utc:
                return False
        self.leader = {
            "owner": worker_id,
            "lease_until": now_utc + timedelta(seconds=int(lease_seconds)),
            "updated_at": now_utc,
        }
        return True

    async def release_leader_lease(self, worker_id: str) -> None:
        if self.leader is not None and self.leader.get("owner") == worker_id:
            self.leader = None

    async def upsert_connection(self, doc: dict[str, Any]) -> None:
        self.connections[doc["connection_id"]] = copy.deepcopy(doc)

    async def touch_connection(
        self, connection_id: str, now: datetime, expires_at: datetime
    ) -> bool:
        entry = self.connections.get(connection_id)
        if entry is None:
            return False
        entry["last_seen_at"] = _utc_aware(now)
        entry["expires_at"] = _utc_aware(expires_at)
        return True

    async def remove_connection(self, connection_id: str) -> None:
        self.connections.pop(connection_id, None)

    async def active_connection_player_ids(self, match_id: str, now: datetime) -> set[str]:
        now_utc = _utc_aware(now)
        result = set()
        for entry in self.connections.values():
            if (
                entry.get("match_id") == match_id
                and entry.get("expires_at") is not None
                and _utc_aware(entry["expires_at"]) > now_utc
            ):
                result.add(str(entry["player_id"]))
        return result

    async def active_connection_count(
        self, match_id: str, player_id: str, now: datetime
    ) -> int:
        now_utc = _utc_aware(now)
        return sum(
            1
            for entry in self.connections.values()
            if entry.get("match_id") == match_id
            and entry.get("player_id") == player_id
            and entry.get("expires_at") is not None
            and _utc_aware(entry["expires_at"]) > now_utc
        )


def _utc_aware(value: Optional[datetime]) -> Optional[datetime]:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)
