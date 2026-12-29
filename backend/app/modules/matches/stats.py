"""Idempotent ranked-stat finalization projection.

Only terminal ``COMPLETED`` ranked matches are projected (never ``ABANDONED``
no-contests or unranked private rooms).  Every participant counts, including an
eliminated teammate who shares the team's final placement.

Standalone MongoDB has no multi-document transactions, so correctness relies on
unique keys (``stat_entries`` per match/player), an ``applied_stat_matches``
guard on each player document, and atomic conditional updates.  Replaying the
projection is always safe.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from pymongo.errors import DuplicateKeyError

STAT_ENTRIES = "stat_entries"
MATCH_PARTICIPANTS = "match_participants"
PLAYER_STATS = "player_stats"


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def build_stat_rows(doc: dict[str, Any], state: Any) -> list[dict[str, Any]]:
    """Build one deterministic projection row per match participant."""
    if state.status.value != "COMPLETED":
        return []
    if not (doc.get("config") or {}).get("ranked"):
        return []
    placements = {p.team_id: p for p in state.placements}
    rows: list[dict[str, Any]] = []
    for team in state.teams:
        placement = placements.get(team.id)
        if placement is None:
            continue
        won = placement.place == 1
        for player in team.players:
            rows.append(
                {
                    "match_id": state.match_id,
                    "player_id": player.id,
                    "team_id": team.id,
                    "place": placement.place,
                    "method": placement.method.value,
                    "result": "WIN" if won else "LOSS",
                    "won": won,
                    "ranked": True,
                }
            )
    return rows


class InMemoryStatsRepository:
    """In-memory stats projection for deterministic service tests."""

    def __init__(self) -> None:
        self.stat_entries: dict[tuple[str, str], dict[str, Any]] = {}
        self.participants: dict[tuple[str, str], dict[str, Any]] = {}
        self.player_stats: dict[str, dict[str, Any]] = {}

    async def ensure_indexes(self) -> None:
        return None

    async def finalize_match(self, doc: dict[str, Any], state: Any, now: Optional[datetime] = None) -> int:
        stamp = now or _utcnow()
        rows = build_stat_rows(doc, state)
        applied = 0
        for row in rows:
            key = (row["match_id"], row["player_id"])
            self.participants[key] = {
                **row,
                "finished_at": doc.get("finished_at") or stamp,
                "recorded_at": stamp,
            }
            if key in self.stat_entries:
                continue
            self.stat_entries[key] = {**row, "created_at": stamp}
            stats = self.player_stats.setdefault(
                row["player_id"],
                {
                    "player_id": row["player_id"],
                    "games_played": 0,
                    "wins": 0,
                    "losses": 0,
                    "win_percentage": 0.0,
                    "applied_stat_matches": [],
                },
            )
            if row["match_id"] in stats["applied_stat_matches"]:
                continue
            stats["applied_stat_matches"].append(row["match_id"])
            stats["games_played"] += 1
            if row["won"]:
                stats["wins"] += 1
            else:
                stats["losses"] += 1
            stats["win_percentage"] = round(
                (stats["wins"] / stats["games_played"]) * 100.0, 2
            ) if stats["games_played"] else 0.0
            applied += 1
        return applied


class MongoStatsRepository:
    """Mongo-backed idempotent stats projection."""

    def __init__(self, database: Any) -> None:
        self._db = database

    async def ensure_indexes(self) -> None:
        await self._db[STAT_ENTRIES].create_index(
            [("match_id", 1), ("player_id", 1)],
            unique=True,
            name="ux_stat_entry_match_player",
        )
        await self._db[STAT_ENTRIES].create_index("player_id", name="ix_stat_entry_player")
        await self._db[MATCH_PARTICIPANTS].create_index(
            [("match_id", 1), ("player_id", 1)],
            unique=True,
            name="ux_participant_match_player",
        )
        await self._db[MATCH_PARTICIPANTS].create_index(
            [("player_id", 1), ("finished_at", -1)], name="ix_participant_player"
        )
        await self._db[PLAYER_STATS].create_index(
            "player_id", unique=True, name="ux_player_stats"
        )

    async def finalize_match(self, doc: dict[str, Any], state: Any, now: Optional[datetime] = None) -> int:
        stamp = now or _utcnow()
        rows = build_stat_rows(doc, state)
        applied = 0
        finished_at = doc.get("finished_at") or stamp
        for row in rows:
            match_id = row["match_id"]
            player_id = row["player_id"]
            await self._db[MATCH_PARTICIPANTS].update_one(
                {"match_id": match_id, "player_id": player_id},
                {
                    "$setOnInsert": {
                        **row,
                        "finished_at": finished_at,
                        "recorded_at": stamp,
                    }
                },
                upsert=True,
            )
            entry = await self._db[STAT_ENTRIES].find_one(
                {"match_id": match_id, "player_id": player_id}
            )
            if entry is None:
                try:
                    await self._db[STAT_ENTRIES].insert_one(
                        {**row, "applied": False, "created_at": stamp}
                    )
                except DuplicateKeyError:
                    pass
                entry = await self._db[STAT_ENTRIES].find_one(
                    {"match_id": match_id, "player_id": player_id}
                )
            if entry is not None and entry.get("applied") is True:
                continue

            won = bool(row["won"])
            await self._apply_to_player(player_id, match_id, won, stamp)
            await self._apply_to_player_stats(player_id, match_id, won, stamp)
            await self._db[STAT_ENTRIES].update_one(
                {"match_id": match_id, "player_id": player_id},
                {"$set": {"applied": True, "applied_at": stamp}},
            )
            applied += 1
        return applied

    async def _apply_to_player(
        self, player_id: str, match_id: str, won: bool, stamp: datetime
    ) -> bool:
        win_inc = 1 if won else 0
        loss_inc = 0 if won else 1
        pipeline = [
            {
                "$set": {
                    "match_stats.games_played": {
                        "$add": [{"$ifNull": ["$match_stats.games_played", 0]}, 1]
                    },
                    "match_stats.wins": {
                        "$add": [{"$ifNull": ["$match_stats.wins", 0]}, win_inc]
                    },
                    "match_stats.losses": {
                        "$add": [{"$ifNull": ["$match_stats.losses", 0]}, loss_inc]
                    },
                }
            },
            {
                "$set": {
                    "win_stats.total_wins": "$match_stats.wins",
                    "win_stats.win_percentage": {
                        "$cond": [
                            {"$gt": ["$match_stats.games_played", 0]},
                            {
                                "$round": [
                                    {
                                        "$multiply": [
                                            {
                                                "$divide": [
                                                    "$match_stats.wins",
                                                    "$match_stats.games_played",
                                                ]
                                            },
                                            100,
                                        ]
                                    },
                                    2,
                                ]
                            },
                            0,
                        ]
                    },
                    "applied_stat_matches": {
                        "$concatArrays": [
                            {"$ifNull": ["$applied_stat_matches", []]},
                            [match_id],
                        ]
                    },
                    "stats_updated_at": stamp,
                }
            },
        ]
        result = await self._db["players"].update_one(
            {"player_id": player_id, "applied_stat_matches": {"$ne": match_id}},
            pipeline,
        )
        return bool(result.modified_count == 1)

    async def _apply_to_player_stats(
        self, player_id: str, match_id: str, won: bool, stamp: datetime
    ) -> None:
        win_inc = 1 if won else 0
        loss_inc = 0 if won else 1
        pipeline = [
            {
                "$set": {
                    "games_played": {
                        "$add": [{"$ifNull": ["$games_played", 0]}, 1]
                    },
                    "wins": {"$add": [{"$ifNull": ["$wins", 0]}, win_inc]},
                    "losses": {"$add": [{"$ifNull": ["$losses", 0]}, loss_inc]},
                    "updated_at": stamp,
                }
            },
            {
                "$set": {
                    "win_percentage": {
                        "$cond": [
                            {"$gt": ["$games_played", 0]},
                            {
                                "$round": [
                                    {
                                        "$multiply": [
                                            {"$divide": ["$wins", "$games_played"]},
                                            100,
                                        ]
                                    },
                                    2,
                                ]
                            },
                            0,
                        ]
                    },
                    "applied_stat_matches": {
                        "$concatArrays": [
                            {"$ifNull": ["$applied_stat_matches", []]},
                            [match_id],
                        ]
                    },
                }
            },
        ]
        try:
            await self._db[PLAYER_STATS].update_one(
                {"player_id": player_id, "applied_stat_matches": {"$ne": match_id}},
                pipeline,
                upsert=True,
            )
        except DuplicateKeyError:
            # Another worker already inserted/applied this player_stats doc.
            pass
