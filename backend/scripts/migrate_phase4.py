"""Phase 4 additive, resumable MongoDB migration.

Design constraints (standalone MongoDB, no destructive operations):

* Take a verified backup before applying any change (``backup_restore``).
* Only create collections/indexes or add missing additive fields. Never drop,
  rename, delete documents, or install strict validators on legacy collections.
* Record completion in ``schema_migrations`` so reruns are no-ops; individual
  steps are themselves idempotent (index creation and guarded field updates).
* Every step touches only additive data so an older application version can
  keep running while the migration is applied.

Usage::

    python -m scripts.migrate_phase4 --backup-dir ./backups/pre-phase4
    python -m scripts.migrate_phase4 --dry-run
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from pymongo import ASCENDING, DESCENDING, MongoClient

from scripts.backup_restore import backup_database, verify_backup


MIGRATION_ID = "phase4_production_hardening_v1"
DEFAULT_URI = os.environ.get("MONGODB_URL", "mongodb://localhost:27017")
DEFAULT_DB = os.environ.get("MONGODB_DATABASE", "ludo_battle_arena")
MIGRATIONS = "schema_migrations"
SESSIONS = "sessions"
AUTH_EVENTS = "auth_events"
RATE_LIMITS = "rate_limits"
MATCH_JOBS = "match_jobs"
MATCH_CONNECTIONS = "match_connections"
STAT_ENTRIES = "stat_entries"
MATCH_PARTICIPANTS = "match_participants"
PLAYER_STATS = "player_stats"
WORKER_LEASES = "worker_leases"
ERROR_EVENTS = "error_events"


# Index specifications mirror the application's ensure_indexes() calls. They
# are additive only; existing legacy indexes are left untouched.
INDEX_SPECS: dict[str, list[dict[str, Any]]] = {
    SESSIONS: [
        {"keys": [("session_id", ASCENDING)], "unique": True, "name": "ux_session_id"},
        {
            "keys": [("refresh_token_hash", ASCENDING)],
            "unique": True,
            "name": "ux_session_refresh_hash",
        },
        {"keys": [("family_id", ASCENDING)], "name": "ix_session_family"},
        {
            "keys": [("user_id", ASCENDING), ("created_at", DESCENDING)],
            "name": "ix_session_user_created",
        },
        {
            "keys": [("purge_at", ASCENDING)],
            "name": "ttl_session_purge",
            "expireAfterSeconds": 0,
        },
    ],
    AUTH_EVENTS: [
        {
            "keys": [("user_id", ASCENDING), ("created_at", DESCENDING)],
            "name": "ix_auth_event_user",
        },
        {
            "keys": [("created_at", ASCENDING)],
            "name": "ttl_auth_event",
            "expireAfterSeconds": 30 * 86400,
        },
    ],
    RATE_LIMITS: [
        {
            "keys": [("expires_at", ASCENDING)],
            "name": "ttl_rate_limit",
            "expireAfterSeconds": 0,
        }
    ],
    MATCH_JOBS: [
        {"keys": [("job_id", ASCENDING)], "unique": True, "name": "ux_job_id"},
        {
            "keys": [("idempotency_key", ASCENDING)],
            "unique": True,
            "sparse": True,
            "name": "ux_job_idempotency",
        },
        {
            "keys": [
                ("status", ASCENDING),
                ("due_at", ASCENDING),
                ("lease_until", ASCENDING),
            ],
            "name": "ix_job_claim",
        },
        {"keys": [("completed_at", ASCENDING)], "name": "ix_job_completed"},
    ],
    MATCH_CONNECTIONS: [
        {
            "keys": [("connection_id", ASCENDING)],
            "unique": True,
            "name": "ux_connection_id",
        },
        {
            "keys": [
                ("match_id", ASCENDING),
                ("player_id", ASCENDING),
                ("expires_at", ASCENDING),
            ],
            "name": "ix_connection_match_player",
        },
        {
            "keys": [("expires_at", ASCENDING)],
            "name": "ttl_connection_lease",
            "expireAfterSeconds": 0,
        },
    ],
    STAT_ENTRIES: [
        {
            "keys": [("match_id", ASCENDING), ("player_id", ASCENDING)],
            "unique": True,
            "name": "ux_stat_entry_match_player",
        },
        {"keys": [("player_id", ASCENDING)], "name": "ix_stat_entry_player"},
    ],
    MATCH_PARTICIPANTS: [
        {
            "keys": [("match_id", ASCENDING), ("player_id", ASCENDING)],
            "unique": True,
            "name": "ux_participant_match_player",
        },
        {
            "keys": [("player_id", ASCENDING), ("finished_at", DESCENDING)],
            "name": "ix_participant_player",
        },
    ],
    PLAYER_STATS: [
        {
            "keys": [("player_id", ASCENDING)],
            "unique": True,
            "name": "ux_player_stats",
        }
    ],
    WORKER_LEASES: [
        {"keys": [("lease_id", ASCENDING)], "unique": True, "name": "ux_worker_lease"}
    ],
    ERROR_EVENTS: [
        {
            "keys": [("created_at", ASCENDING)],
            "name": "ttl_error_events",
            "expireAfterSeconds": 30 * 86400,
        },
        {
            "keys": [("source", ASCENDING), ("created_at", DESCENDING)],
            "name": "ix_error_source_time",
        },
    ],
    "players": [
        {"keys": [("player_id", ASCENDING)], "unique": True, "name": "ux_players_player_id"},
        {
            "keys": [("username", ASCENDING)],
            "unique": True,
            "name": "ux_players_username",
            "collation": {"locale": "en", "strength": 2},
        },
        {
            "keys": [("email", ASCENDING)],
            "unique": True,
            "name": "ux_players_email",
            "collation": {"locale": "en", "strength": 2},
        },
        {"keys": [("account_status", ASCENDING)], "name": "ix_players_account_status"},
    ],
    "matches": [
        {"keys": [("match_id", ASCENDING)], "unique": True, "name": "ux_match_id"},
        {
            "keys": [("invite_code", ASCENDING)],
            "unique": True,
            "sparse": True,
            "name": "ux_invite_code",
        },
        {"keys": [("player_ids", ASCENDING)], "name": "ix_player_ids"},
        {"keys": [("status", ASCENDING)], "name": "ix_match_status"},
        {
            "keys": [
                ("player_ids", ASCENDING),
                ("status", ASCENDING),
                ("updated_at", DESCENDING),
                ("match_id", ASCENDING),
            ],
            "name": "ix_player_status_updated",
        },
        {
            "keys": [("mode", ASCENDING), ("status", ASCENDING)],
            "name": "ix_match_mode_status",
        },
        {
            "keys": [("status", ASCENDING), ("created_at", ASCENDING)],
            "name": "ix_match_status_created",
        },
    ],
    "match_events": [
        {
            "keys": [("match_id", ASCENDING), ("seq", ASCENDING)],
            "unique": True,
            "name": "ux_match_event_seq",
        }
    ],
    "match_actions": [
        {
            "keys": [("match_id", ASCENDING), ("client_action_id", ASCENDING)],
            "unique": True,
            "name": "ux_match_client_action",
        }
    ],
    "matchmaking_queue": [
        {"keys": [("player_id", ASCENDING)], "unique": True, "name": "ux_queue_player"},
        {
            "keys": [("status", ASCENDING), ("joined_at", ASCENDING)],
            "name": "ix_queue_status_joined",
        },
    ],
    "audit_logs": [
        {
            "keys": [("match_id", ASCENDING), ("created_at", ASCENDING)],
            "name": "ix_audit_match",
        }
    ],
}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def already_applied(db) -> bool:
    return db[MIGRATIONS].find_one({"_id": MIGRATION_ID}) is not None


def apply_indexes(db, *, dry_run: bool = False) -> dict[str, list[str]]:
    """Create additive indexes; tolerate legacy duplicate-key conflicts."""
    outcomes: dict[str, list[str]] = {}
    for collection_name, specs in INDEX_SPECS.items():
        collection = db[collection_name]
        collection_outcomes: list[str] = []
        for spec in specs:
            keys = spec["keys"]
            kwargs: dict[str, Any] = {}
            for key in ("unique", "sparse", "name", "expireAfterSeconds", "collation"):
                if key in spec:
                    kwargs[key] = spec[key]
            if dry_run:
                collection_outcomes.append(f"would_create:{kwargs.get('name')}")
                continue
            try:
                collection.create_index(keys, **kwargs)
                collection_outcomes.append(f"ok:{kwargs.get('name')}")
            except Exception as exc:  # noqa: BLE001 - legacy data can block unique indexes
                collection_outcomes.append(f"skipped:{kwargs.get('name')}:{type(exc).__name__}")
        outcomes[collection_name] = collection_outcomes
    return outcomes


def backfill_additive_fields(db, *, dry_run: bool = False) -> dict[str, int]:
    """Add missing additive fields without altering existing values."""
    counts: dict[str, int] = {}
    steps = [
        # Guard list for idempotent ranked stats projection.
        (
            "players.applied_stat_matches",
            db["players"].update_many(
                {"applied_stat_matches": {"$exists": False}},
                {"$set": {"applied_stat_matches": []}},
            ),
        ),
        # Account status default used by session validation.
        (
            "players.account_status",
            db["players"].update_many(
                {
                    "account_status": {"$exists": False},
                    "is_active": {"$ne": False},
                    "is_banned": {"$ne": True},
                },
                {"$set": {"account_status": "active"}},
            ),
        ),
    ]
    for label, result in steps:
        counts[label] = int(getattr(result, "matched_count", 0) or 0)
    # Dry-run operations are still safe additive updates; report matched counts.
    return counts


def run_migration(
    db,
    *,
    backup_dir: Path | None = None,
    dry_run: bool = False,
    skip_backup: bool = False,
) -> dict[str, Any]:
    if already_applied(db) and not dry_run:
        return {"migration": MIGRATION_ID, "status": "already_applied"}
    result: dict[str, Any] = {"migration": MIGRATION_ID, "dry_run": dry_run}
    if not dry_run and not skip_backup:
        if backup_dir is None:
            raise ValueError("A backup directory is required before applying the migration")
        manifest = backup_database(db, backup_dir)
        verify_backup(backup_dir, manifest=manifest)
        result["backup"] = {
            "path": str(backup_dir),
            "collections": len(manifest["collections"]),
            "documents": sum(
                int(meta["count"]) for meta in manifest["collections"].values()
            ),
        }
    result["indexes"] = apply_indexes(db, dry_run=dry_run)
    if not dry_run:
        result["backfill"] = backfill_additive_fields(db)
        db[MIGRATIONS].update_one(
            {"_id": MIGRATION_ID},
            {
                "$setOnInsert": {
                    "_id": MIGRATION_ID,
                    "applied_at": _utcnow(),
                    "backup_path": str(backup_dir) if backup_dir else None,
                    "application_version": "phase4",
                }
            },
            upsert=True,
        )
        result["status"] = "applied"
    else:
        result["status"] = "dry_run"
    return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Apply Phase 4 additive MongoDB migration")
    parser.add_argument("--uri", default=DEFAULT_URI)
    parser.add_argument("--database", default=DEFAULT_DB)
    parser.add_argument("--backup-dir", default=None)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument(
        "--skip-backup",
        action="store_true",
        help="Not recommended; only when an external verified backup already exists",
    )
    args = parser.parse_args(argv)
    client = MongoClient(args.uri, serverSelectionTimeoutMS=8000)
    try:
        client.admin.command("ping")
        database = client[args.database]
        backup_dir = Path(args.backup_dir) if args.backup_dir else None
        if backup_dir is None and not args.dry_run and not args.skip_backup:
            backup_dir = Path("backups") / f"pre-phase4-{_utcnow().strftime('%Y%m%dT%H%M%SZ')}"
        result = run_migration(
            database,
            backup_dir=backup_dir,
            dry_run=args.dry_run,
            skip_backup=args.skip_backup,
        )
        print(json.dumps(result, indent=2, default=str))
        return 0
    except Exception as exc:  # noqa: BLE001 - CLI boundary
        print(f"error: {exc}", file=sys.stderr)
        return 1
    finally:
        client.close()


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
