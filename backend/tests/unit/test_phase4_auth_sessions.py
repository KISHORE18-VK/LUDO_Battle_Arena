"""Phase 4 persistent session families, rotation and rate-limit unit tests."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.core.config import settings
from app.core.security import (
    generate_refresh_token,
    hashes_match,
    hash_token,
    split_refresh_token,
)
from app.modules.authentication.session_repository import InMemorySessionRepository

T0 = datetime(2026, 12, 25, 12, 0, 0, tzinfo=timezone.utc)


def _session_doc(session_id, token, *, user_id="player-1", family_id="fam-1", now=T0):
    return {
        "session_id": session_id,
        "family_id": family_id,
        "user_id": user_id,
        "refresh_token_hash": hash_token(token),
        "created_at": now,
        "updated_at": now,
        "rotated_at": None,
        "last_used_at": now,
        "expires_at": now + timedelta(days=int(settings.session_refresh_days)),
        "purge_at": now
        + timedelta(
            days=int(settings.session_refresh_days) + int(settings.session_purge_grace_days)
        ),
        "revoked_at": None,
        "revoke_reason": None,
    }


def test_opaque_refresh_tokens_are_session_bound_and_hashed():
    token = generate_refresh_token("session-abc")
    session_id, secret = split_refresh_token(token)
    assert session_id == "session-abc"
    assert secret and secret != token
    assert len(secret) >= 32
    assert token != generate_refresh_token("session-abc")
    assert split_refresh_token("") == (None, None)
    assert split_refresh_token("no-dot") == (None, None)
    assert split_refresh_token(".secret") == (None, None)
    assert split_refresh_token("session.") == (None, None)

    digest = hash_token(token)
    assert len(digest) == 64
    assert digest == hash_token(token)
    assert digest != token and secret not in digest
    assert hashes_match(digest, hash_token(token)) is True
    assert hashes_match(digest, hash_token("other")) is False
    assert hashes_match(None, digest) is False


async def test_session_rotation_revoke_and_active_queries():
    repo = InMemorySessionRepository()
    token1 = generate_refresh_token("s1")
    await repo.create_session(_session_doc("s1", token1))
    stored = await repo.get_by_id("s1")
    assert stored["user_id"] == "player-1"
    assert stored["refresh_token_hash"] == hash_token(token1)

    token2 = generate_refresh_token("s1")
    assert await repo.rotate(
        "s1", hash_token(token1), hash_token(token2),
        T0 + timedelta(days=60), T0 + timedelta(minutes=1),
    ) is True
    rotated = await repo.get_by_id("s1")
    assert rotated["refresh_token_hash"] == hash_token(token2)
    assert rotated["rotated_at"] == T0 + timedelta(minutes=1)
    assert rotated["expires_at"] == T0 + timedelta(days=60)
    assert await repo.get_by_refresh_hash(hash_token(token2)) is not None
    assert await repo.get_by_refresh_hash(hash_token(token1)) is None

    # Replaying the old digest is rejected and cannot rotate.
    assert await repo.rotate(
        "s1", hash_token(token1), "new", T0 + timedelta(days=90), T0 + timedelta(minutes=2)
    ) is False

    # Expired sessions are inactive and cannot rotate.
    expired_sid = "s_expired"
    expired_doc = _session_doc(expired_sid, generate_refresh_token(expired_sid), now=T0 - timedelta(days=400))
    await repo.create_session(expired_doc)
    assert await repo.get_active(expired_sid, T0) is None
    assert await repo.rotate(
        expired_sid, expired_doc["refresh_token_hash"], "new",
        T0 + timedelta(days=1), T0,
    ) is False

    # Revoking is idempotent and updates purge metadata.
    assert await repo.revoke("s1", "USER_REVOKED", T0 + timedelta(minutes=3)) is True
    assert await repo.revoke("s1", "OTHER", T0 + timedelta(minutes=4)) is False
    revoked = await repo.get_active("s1", T0 + timedelta(minutes=5))
    assert revoked is None
    assert (await repo.get_by_id("s1"))["revoke_reason"] == "USER_REVOKED"
    assert (await repo.get_by_id("s1"))["purge_at"] == T0 + timedelta(minutes=3) + timedelta(
        days=int(settings.session_purge_grace_days)
    )


async def test_session_family_revocation_listing_and_logout_all():
    repo = InMemorySessionRepository()
    for sid, fam, user in (
        ("s1", "fam-a", "u1"),
        ("s2", "fam-a", "u1"),
        ("s3", "fam-b", "u1"),
        ("s4", "fam-c", "u2"),
    ):
        await repo.create_session(_session_doc(sid, generate_refresh_token(sid), user_id=user, family_id=fam))

    # Listing strips token digests and is scoped to the user.
    listed = await repo.list_for_user("u1")
    assert {row["session_id"] for row in listed} == {"s1", "s2", "s3"}
    assert all("refresh_token_hash" not in row for row in listed)
    u2_sessions = await repo.list_for_user("u2")
    assert u2_sessions[0]["session_id"] == "s4"

    # Reuse revokes only the affected family.
    assert await repo.revoke_family("fam-a", "REFRESH_TOKEN_REUSE", T0 + timedelta(minutes=1)) == 2
    assert await repo.revoke_family("fam-a", "REFRESH_TOKEN_REUSE", T0 + timedelta(minutes=2)) == 0
    for sid in ("s1", "s2"):
        doc = await repo.get_by_id(sid)
        assert doc["revoked_at"] == T0 + timedelta(minutes=1)
        assert doc["revoke_reason"] == "REFRESH_TOKEN_REUSE"
    assert (await repo.get_by_id("s3"))["revoked_at"] is None
    assert (await repo.get_by_id("s4"))["revoked_at"] is None

    # Logout-all can preserve one session (not used by /logout-all) or revoke all.
    await repo.create_session(_session_doc("s5", generate_refresh_token("s5"), user_id="u1", family_id="fam-d"))
    assert await repo.revoke_all_for_user(
        "u1", "LOGOUT_OTHERS", T0 + timedelta(minutes=3), except_session_id="s3"
    ) == 1
    assert (await repo.get_by_id("s3"))["revoked_at"] is None
    assert (await repo.get_by_id("s5"))["revoked_at"] == T0 + timedelta(minutes=3)

    assert await repo.revoke_all_for_user("u1", "LOGOUT_ALL", T0 + timedelta(minutes=4)) == 1
    assert (await repo.get_by_id("s3"))["revoke_reason"] == "LOGOUT_ALL"
    assert await repo.revoke_all_for_user("u1", "LOGOUT_ALL", T0 + timedelta(minutes=5)) == 0
    assert (await repo.get_by_id("s4"))["revoked_at"] is None


async def test_session_rate_limit_fixed_window_and_reset():
    repo = InMemorySessionRepository()
    for _ in range(3):
        assert await repo.check_rate_limit("login:ip", 3, 60, T0) == (True, 0)
    allowed, retry_after = await repo.check_rate_limit("login:ip", 3, 60, T0 + timedelta(seconds=5))
    assert allowed is False
    assert 1 <= retry_after <= 60
    # A different key has an independent counter.
    assert await repo.check_rate_limit("login:other", 3, 60, T0 + timedelta(seconds=5)) == (True, 0)
    # The window resets once 60 s have passed, and limits can be tightened.
    assert await repo.check_rate_limit("login:ip", 3, 60, T0 + timedelta(seconds=61)) == (True, 0)
    assert await repo.check_rate_limit("login:ip", 1, 60, T0 + timedelta(seconds=62)) == (False, 59)

    await repo.record_auth_event({"event": "login", "success": True, "user_id": "u1"})
    assert repo.events[-1]["event"] == "login"
    assert "created_at" in repo.events[-1]
