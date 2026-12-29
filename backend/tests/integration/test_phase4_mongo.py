"""Phase 4 MongoDB integration tests (isolated databases, local MongoDB)."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path

import pytest
import pytest_asyncio
from fastapi import HTTPException
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import MongoClient

from app.core.config import settings
from app.core.security import decode_access_token, hash_token, split_refresh_token
from app.game_engine.six_house.scenarios import new_match
from app.modules.authentication.schemas import (
    PlayerLogin,
    PlayerProfileUpdate,
    PlayerRegister,
)
from app.modules.authentication.service import MongoAuthService
from app.modules.authentication.session_repository import MongoSessionRepository
from app.modules.matches.stats import (
    MATCH_PARTICIPANTS,
    PLAYER_STATS,
    STAT_ENTRIES,
    MongoStatsRepository,
)
from app.modules.players.repository import MongoDBPlayerRepository
from scripts.backup_restore import (
    backup_database,
    restore_database,
    verify_backup,
)
from scripts.migrate_phase4 import (
    MIGRATION_ID,
    MIGRATIONS,
    run_migration,
)

MONGO_URL = "mongodb://127.0.0.1:27017"
T0 = datetime(2026, 12, 25, 12, 0, 0, tzinfo=timezone.utc)


@pytest_asyncio.fixture
async def mongo_db():
    client = AsyncIOMotorClient(MONGO_URL, serverSelectionTimeoutMS=2000)
    try:
        await client.admin.command("ping")
    except Exception as exc:  # noqa: BLE001
        client.close()
        pytest.skip(f"MongoDB not reachable at {MONGO_URL}: {exc}")
    db_name = f"ludo_battle_arena_phase4_{uuid.uuid4().hex[:10]}"
    db = client[db_name]
    try:
        yield db
    finally:
        await client.drop_database(db_name)
        client.close()


@pytest.fixture
def sync_db(mongo_db):
    client = MongoClient(MONGO_URL, serverSelectionTimeoutMS=2000)
    try:
        yield client[mongo_db.name]
    finally:
        client.close()


# ---------------------------------------------------------------------------
# persistent auth: hashed sessions, rotation, reuse detection, logout-all
# ---------------------------------------------------------------------------
async def test_mongo_auth_session_lifecycle_reuse_detection_and_logout_all(mongo_db):
    service = MongoAuthService(mongo_db)
    await service.ensure_indexes()

    tokens = await service.register(
        PlayerRegister(
            username="alice",
            email="alice@example.com",
            password="SecurePass123",
            display_name="Alice",
        )
    )
    session_id, secret = split_refresh_token(tokens.refresh_token)
    assert session_id == tokens.session_id and secret
    alice_id = decode_access_token(tokens.access_token)["sub"]
    assert decode_access_token(tokens.access_token)["sid"] == session_id

    stored = await mongo_db["sessions"].find_one({"session_id": session_id})
    assert stored is not None
    assert stored["refresh_token_hash"] == hash_token(tokens.refresh_token)
    assert tokens.refresh_token not in json.dumps(stored, default=str)
    assert secret not in json.dumps(stored, default=str)
    await service.validate_access_token(decode_access_token(tokens.access_token))

    # Rotation keeps the same session id but changes both tokens.
    rotated = await service.refresh(tokens.refresh_token)
    assert rotated.session_id == session_id
    assert rotated.refresh_token != tokens.refresh_token
    assert rotated.access_token != tokens.access_token
    await service.validate_access_token(decode_access_token(rotated.access_token))

    # Presenting the rotated-out token revokes the whole session family.
    with pytest.raises(HTTPException) as exc:
        await service.refresh(tokens.refresh_token)
    assert exc.value.status_code == 401
    revoked = await mongo_db["sessions"].find_one({"session_id": session_id})
    assert revoked["revoked_at"] is not None
    assert revoked["revoke_reason"] == "REFRESH_TOKEN_REUSE"
    with pytest.raises(HTTPException) as exc:
        await service.validate_access_token(decode_access_token(rotated.access_token))
    assert exc.value.status_code == 401
    with pytest.raises(HTTPException) as exc:
        await service.refresh(rotated.refresh_token)
    assert exc.value.status_code == 401

    # Fresh login creates a new session/family; list hides digests.
    login = await service.login(PlayerLogin(username="alice", password="SecurePass123"))
    assert login.session_id and login.session_id != session_id
    sessions = await service.list_sessions(alice_id)
    assert {row.session_id for row in sessions} == {session_id, login.session_id}
    assert all("refresh_token_hash" not in row.model_dump() for row in sessions)
    assert next(row for row in sessions if row.session_id == login.session_id).active is True

    # Another user cannot revoke Alice's session.
    bob = await service.register(
        PlayerRegister(username="bob", email="bob@example.com", password="SecurePass123")
    )
    bob_id = decode_access_token(bob.access_token)["sub"]
    with pytest.raises(HTTPException) as exc:
        await service.revoke_session(bob_id, login.session_id)
    assert exc.value.status_code == 404

    # Revoking a session invalidates its access token immediately.
    await service.revoke_session(alice_id, login.session_id)
    with pytest.raises(HTTPException) as exc:
        await service.validate_access_token(decode_access_token(login.access_token))
    assert exc.value.status_code == 401

    # logout-all revokes every session including the current one.
    relogin = await service.login(PlayerLogin(username="alice", password="SecurePass123"))
    await service.logout_all(alice_id)
    with pytest.raises(HTTPException) as exc:
        await service.validate_access_token(decode_access_token(relogin.access_token))
    assert exc.value.status_code == 401
    after = await service.list_sessions(alice_id)
    assert all(row.active is False and row.revoked_at is not None for row in after)
    with pytest.raises(HTTPException):
        await service.refresh(relogin.refresh_token)

    # Profile update rejects unsafe avatar URLs and persists allowed ones.
    updated = await service.update_profile(
        alice_id, PlayerProfileUpdate(display_name="Alicia", avatar_url="https://cdn.example.com/a.png")
    )
    assert updated.display_name == "Alicia"
    assert updated.avatar_url == "https://cdn.example.com/a.png"
    with pytest.raises(HTTPException) as exc:
        await service.update_profile(alice_id, PlayerProfileUpdate(avatar_url="javascript:alert(1)"))
    assert exc.value.status_code == 400

    # Auth events never contain raw tokens/passwords or password hashes.
    events = [doc async for doc in mongo_db["auth_events"].find({})]
    event_names = {event["event"] for event in events}
    assert {"register", "login", "refresh", "refresh_reuse_detected", "logout_all"} <= event_names
    agent_text = json.dumps(events, default=str)
    assert tokens.refresh_token not in agent_text
    assert relogin.refresh_token not in agent_text
    assert "SecurePass123" not in agent_text
    assert "$2b$" not in agent_text

    # Shared fixed-window rate limiter works against MongoDB.
    repo = MongoSessionRepository(mongo_db)
    now = datetime.now(timezone.utc)
    assert await repo.check_rate_limit("login:test-ip", 2, 60, now) == (True, 0)
    assert await repo.check_rate_limit("login:test-ip", 2, 60, now) == (True, 0)
    blocked, retry = await repo.check_rate_limit("login:test-ip", 2, 60, now)
    assert blocked is False and 1 <= retry <= 60


# ---------------------------------------------------------------------------
# ranked stats projection idempotency and leaderboard source data
# ---------------------------------------------------------------------------
async def test_mongo_stats_projection_is_idempotent_and_updates_players(mongo_db):
    await mongo_db["players"].insert_many(
        [
            {
                "player_id": pid,
                "username": f"user_{pid}",
                "email": f"{pid}@example.com",
                "password_hash": f"hash-{pid}",
                "display_name": pid.upper(),
                "account_status": "active",
                "match_stats": {"games_played": 0, "wins": 0, "losses": 0},
                "win_stats": {"total_wins": 0, "win_percentage": 0.0},
                "ranking": None,
            }
            for pid in ("p1", "p2", "p3")
        ]
    )

    engine, state, _ = new_match(composition=[2, 1], seed=11, match_id="m_stats_mongo")
    eliminated = engine.eliminate_player(state, "system", "p1").state
    finished = engine.terminate_match(eliminated, "system", reason="TIME_LIMIT").state
    doc = {
        "match_id": "m_stats_mongo",
        "status": "COMPLETED",
        "config": {"ranked": True},
        "finished_at": T0,
    }

    stats = MongoStatsRepository(mongo_db)
    await stats.ensure_indexes()
    assert await stats.finalize_match(doc, finished, T0) == 3
    assert await mongo_db[STAT_ENTRIES].count_documents({}) == 3
    assert await mongo_db[MATCH_PARTICIPANTS].count_documents({}) == 3
    assert await mongo_db[PLAYER_STATS].count_documents({}) == 3

    players = {
        row["player_id"]: row
        async for row in mongo_db["players"].find({"player_id": {"$in": ["p1", "p2", "p3"]}})
    }
    for pid, row in players.items():
        assert row["match_stats"]["games_played"] == 1
        assert row["match_stats"]["wins"] + row["match_stats"]["losses"] == 1
        assert row["applied_stat_matches"] == ["m_stats_mongo"]
        assert row["win_stats"]["win_percentage"] in (0.0, 100.0)
    # Eliminated teammate p1 shares the team's result with p2.
    assert players["p1"]["match_stats"]["wins"] == players["p2"]["match_stats"]["wins"]
    assert players["p1"]["match_stats"]["losses"] == players["p2"]["match_stats"]["losses"]
    assert players["p3"]["match_stats"]["wins"] == players["p2"]["match_stats"]["losses"]

    # Straight replay is a no-op.
    assert await stats.finalize_match(doc, finished, T0) == 0
    # Simulate a crash after applying player aggregates but before the stat
    # entry was marked applied: guards prevent any double counting.
    await mongo_db[STAT_ENTRIES].update_many({}, {"$set": {"applied": False}})
    await stats.finalize_match(doc, finished, T0)
    count_after = await mongo_db[STAT_ENTRIES].count_documents({"applied": True})
    assert count_after == 3
    for pid in ("p1", "p2", "p3"):
        row = await mongo_db["players"].find_one({"player_id": pid})
        assert row["match_stats"]["games_played"] == 1
        assert row["applied_stat_matches"] == ["m_stats_mongo"]
        stats_row = await mongo_db["player_stats"].find_one({"player_id": pid})
        assert stats_row["games_played"] == 1
        assert stats_row["applied_stat_matches"] == ["m_stats_mongo"]

    # Leaderboard derives from the projected player docs (winners first).
    leaderboard = await MongoDBPlayerRepository(mongo_db).list_leaderboard(limit=10)
    assert len(leaderboard) == 3
    assert all(row["games_played"] == 1 for row in leaderboard)
    assert leaderboard[0]["wins"] == 1 and leaderboard[-1]["wins"] == 0
    assert "email" not in leaderboard[0] and "password_hash" not in leaderboard[0]

    # Public profile record reflects updated stats but the router sanitizer
    # (tested separately) is what strips private fields.
    profile = await MongoDBPlayerRepository(mongo_db).get_by_id("p1")
    assert profile is not None and profile.match_stats["games_played"] == 1


# ---------------------------------------------------------------------------
# verified backup / restore scripts
# ---------------------------------------------------------------------------
async def test_backup_verify_and_restore_refuse_overwrite(mongo_db, sync_db, tmp_path):
    await mongo_db["users"].insert_one({"username": "legacy", "keep": True})
    await mongo_db["players"].insert_one(
        {
            "player_id": "p1",
            "username": "alice",
            "email": "private@example.com",
            "password_hash": "$2b$secret-hash",
            "match_stats": {"games_played": 2, "wins": 1, "losses": 1},
        }
    )
    await mongo_db["matches"].insert_one({"match_id": "m1", "status": "COMPLETED"})

    out_dir = tmp_path / "backup"
    manifest = backup_database(sync_db, out_dir)
    assert {"users", "players", "matches"} <= set(manifest["collections"])
    assert manifest["collections"]["players"]["count"] == 1
    assert (out_dir / "manifest.json").exists()
    manifest_text = (out_dir / "manifest.json").read_text(encoding="utf-8")
    assert "private@example.com" not in manifest_text
    assert "$2b$" not in manifest_text
    assert verify_backup(out_dir)["format"] == "ludo-arena-backup-v1"

    restore_name = f"{mongo_db.name}_restore"
    target_client = MongoClient(MONGO_URL, serverSelectionTimeoutMS=2000)
    try:
        target = target_client[restore_name]
        with pytest.raises(PermissionError):
            restore_database(target, out_dir, confirm=False)
        assert await mongo_db["users"].count_documents({}) == 1

        restored = restore_database(target, out_dir, confirm=True)
        assert restored["database"] == restore_name
        assert restored["restored"]["users"]["count"] == 1
        assert restored["restored"]["players"]["count"] == 1
        copied = target["players"].find_one({"player_id": "p1"})
        assert copied["email"] == "private@example.com"
        assert copied["match_stats"] == {"games_played": 2, "wins": 1, "losses": 1}
        assert target["matches"].find_one({"match_id": "m1"})["status"] == "COMPLETED"

        # Restore refuses to overwrite a non-empty database.
        with pytest.raises(RuntimeError):
            restore_database(sync_db, out_dir, confirm=True)
    finally:
        target_client.drop_database(restore_name)
        target_client.close()

    # Tampering with a data file fails verification.
    players_file = out_dir / "players.jsonl"
    players_file.write_text(
        players_file.read_text(encoding="utf-8") + '{"tampered": true}\n', encoding="utf-8"
    )
    with pytest.raises(ValueError):
        verify_backup(out_dir)


# ---------------------------------------------------------------------------
# additive, resumable migration
# ---------------------------------------------------------------------------
async def test_migration_dry_run_backup_backfill_and_idempotent_rerun(mongo_db, sync_db, tmp_path):
    await mongo_db["users"].insert_one({"username": "legacy-user", "keep": True})
    await mongo_db["players"].insert_many(
        [
            {
                "player_id": "old1",
                "username": "old1",
                "email": "old1@example.com",
                "password_hash": "hash1",
                "match_stats": {"games_played": 1, "wins": 1, "losses": 0},
            },
            {
                "player_id": "old2",
                "username": "old2",
                "email": "old2@example.com",
                "password_hash": "hash2",
                "is_active": False,
            },
            {
                "player_id": "old3",
                "username": "old3",
                "email": "old3@example.com",
                "password_hash": "hash3",
                "account_status": "suspended",
            },
        ]
    )

    dry = run_migration(sync_db, dry_run=True)
    assert dry["status"] == "dry_run" and dry["dry_run"] is True
    assert sync_db[MIGRATIONS].find_one({"_id": MIGRATION_ID}) is None
    assert sync_db["players"].find_one({"player_id": "old1"}).get("applied_stat_matches") is None
    assert "sessions" not in sync_db.list_collection_names()

    # Applying without a backup directory is refused before any write.
    with pytest.raises(ValueError):
        run_migration(sync_db)
    assert sync_db[MIGRATIONS].find_one({"_id": MIGRATION_ID}) is None

    backup_dir = tmp_path / "pre-phase4"
    result = run_migration(sync_db, backup_dir=backup_dir)
    assert result["status"] == "applied"
    assert (backup_dir / "manifest.json").exists()
    assert result["backup"]["collections"] >= 2
    verify_backup(backup_dir)

    # Indexes are additive and include TTL cleanup for disposable records.
    assert "ok:ux_session_id" in result["indexes"]["sessions"]
    assert "ok:ttl_session_purge" in result["indexes"]["sessions"]
    sessions_indexes = {
        name: info for name, info in sync_db["sessions"].index_information().items()
    }
    assert sessions_indexes["ux_session_id"].get("unique") is True
    assert sessions_indexes["ttl_session_purge"].get("expireAfterSeconds") == 0

    # Legacy documents are preserved; only missing additive fields are added.
    assert sync_db["users"].find_one({"username": "legacy-user"})["keep"] is True
    old1 = sync_db["players"].find_one({"player_id": "old1"})
    assert old1["applied_stat_matches"] == []
    assert old1["account_status"] == "active"
    assert old1["password_hash"] == "hash1"
    old2 = sync_db["players"].find_one({"player_id": "old2"})
    assert old2["applied_stat_matches"] == []
    assert "account_status" not in old2
    old3 = sync_db["players"].find_one({"player_id": "old3"})
    assert old3["applied_stat_matches"] == []
    assert old3["account_status"] == "suspended"
    assert result["backfill"]["players.applied_stat_matches"] == 3
    assert result["backfill"]["players.account_status"] == 1

    migration_doc = sync_db[MIGRATIONS].find_one({"_id": MIGRATION_ID})
    assert migration_doc["backup_path"] == str(backup_dir)
    assert migration_doc["application_version"] == "phase4"

    # Reruns are no-ops and do not mutate already-migrated data.
    sync_db["players"].update_one({"player_id": "old1"}, {"$set": {"account_status": "suspended"}})
    rerun = run_migration(sync_db, backup_dir=tmp_path / "unused")
    assert rerun == {"migration": MIGRATION_ID, "status": "already_applied"}
    assert sync_db["players"].find_one({"player_id": "old1"})["account_status"] == "suspended"
    assert not (tmp_path / "unused").exists()
