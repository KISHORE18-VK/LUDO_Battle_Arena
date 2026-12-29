"""Phase 4 avatar validation, public profile sanitization, logging and observability."""

from __future__ import annotations

import base64
import json
import logging
import sys
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app.core.config import settings
from app.core.logging import (
    RedactingJsonFormatter,
    RedactingTextFormatter,
    redact,
    redact_text,
)
from app.core.observability import (
    ERROR_EVENTS,
    ensure_observability_indexes,
    incr,
    metrics_snapshot,
    record_error_event,
    reset_metrics,
)
from app.modules.players.router import (
    PublicPlayerProfile,
    _extract_avatar_bytes,
    _public,
    _sniff_image,
    upload_player_avatar,
)


def png_bytes(width: int = 16, height: int = 16) -> bytes:
    return (
        b"\x89PNG\r\n\x1a\n"
        + (13).to_bytes(4, "big")
        + b"IHDR"
        + width.to_bytes(4, "big")
        + height.to_bytes(4, "big")
        + b"\x08\x06\x00\x00\x00"
    )


JPEG_BYTES = b"\xff\xd8\xff\xe0" + b"\x00" * 16
WEBP_BYTES = b"RIFF" + (12).to_bytes(4, "little") + b"WEBPVP8 " + b"\x00" * 8


def make_request(body: bytes, content_type: str = "image/png") -> Request:
    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    return Request(
        {
            "type": "http",
            "method": "POST",
            "path": "/api/v1/players/me/avatar",
            "headers": [(b"content-type", content_type.encode("latin-1"))],
            "query_string": b"",
        },
        receive,
    )


# ---------------------------------------------------------------------------
# image sniffing / upload extraction
# ---------------------------------------------------------------------------
def test_sniff_image_accepts_png_jpeg_webp_and_rejects_invalid():
    assert _sniff_image(png_bytes()) == ("image/png", "png")
    assert _sniff_image(JPEG_BYTES) == ("image/jpeg", "jpg")
    assert _sniff_image(WEBP_BYTES) == ("image/webp", "webp")
    assert _sniff_image(b"") is None
    assert _sniff_image(b"<svg xmlns='http://www.w3.org/2000/svg'></svg>") is None
    assert _sniff_image(b"GIF89a") is None
    assert _sniff_image(png_bytes(0, 16)) is None
    assert _sniff_image(png_bytes(16, 0)) is None
    assert _sniff_image(png_bytes(8193, 16)) is None
    assert _sniff_image(b"RIFF\x00\x00\x00\x00NOPE") is None


async def test_extract_avatar_bytes_accepts_raw_and_json_base64():
    req = make_request(png_bytes(), "image/png")
    assert await _extract_avatar_bytes(req) == png_bytes()
    assert req.state.detected_avatar == ("image/png", "png")

    encoded = base64.b64encode(JPEG_BYTES).decode("ascii")
    req = make_request(
        json.dumps({"data_base64": f"data:image/jpeg;base64,{encoded}"}).encode("utf-8"),
        "application/json",
    )
    assert await _extract_avatar_bytes(req) == JPEG_BYTES
    assert req.state.detected_avatar == ("image/jpeg", "jpg")

    # A missing / unrecognized content type still uses magic bytes as authority.
    req = make_request(WEBP_BYTES, "application/octet-stream")
    assert await _extract_avatar_bytes(req) == WEBP_BYTES
    assert req.state.detected_avatar == ("image/webp", "webp")


@pytest.mark.parametrize(
    "body, content_type, status, code",
    [
        (b"", "image/png", 400, "EMPTY_AVATAR"),
        (b"<svg xmlns='http://www.w3.org/2000/svg'/>", "image/svg+xml", 400, "UNSUPPORTED_AVATAR_TYPE"),
        (b"not an image", "image/png", 400, "UNSUPPORTED_AVATAR_TYPE"),
        (png_bytes(), "image/jpeg", 400, "UNSUPPORTED_AVATAR_TYPE"),
        (b"{not json", "application/json", 400, "INVALID_AVATAR"),
        (json.dumps({}).encode(), "application/json", 400, "INVALID_AVATAR"),
        (json.dumps({"data_base64": "!!!not-base64!!!"}).encode(), "application/json", 400, "INVALID_AVATAR"),
    ],
)
async def test_extract_avatar_bytes_rejects_invalid_payloads(body, content_type, status, code):
    with pytest.raises(HTTPException) as exc:
        await _extract_avatar_bytes(make_request(body, content_type))
    assert exc.value.status_code == status
    assert exc.value.detail["code"] == code


async def test_extract_avatar_bytes_rejects_oversized_image(monkeypatch):
    monkeypatch.setattr(settings, "avatar_max_bytes", 8)
    with pytest.raises(HTTPException) as exc:
        await _extract_avatar_bytes(make_request(png_bytes(), "image/png"))
    assert exc.value.status_code == 413
    assert exc.value.detail["code"] == "AVATAR_TOO_LARGE"


async def test_avatar_alias_is_self_only():
    with pytest.raises(HTTPException) as exc:
        await upload_player_avatar("bob", make_request(png_bytes()), "alice")
    assert exc.value.status_code == 403
    assert exc.value.detail["code"] == "FORBIDDEN"


def test_public_profile_never_exposes_credentials_or_email():
    now = datetime(2026, 12, 25, tzinfo=timezone.utc)
    record = SimpleNamespace(
        id="p1",
        username="astra",
        display_name="Astra",
        avatar_url="/api/v1/players/p1/avatar",
        account_status="active",
        created_at=now,
        match_stats={"games_played": 2, "wins": 1, "losses": 1},
        win_stats={"total_wins": 1, "win_percentage": 50.0},
        ranking=3,
        email="private@example.com",
        password_hash="$2b$secret-hash",
    )
    profile = _public(record)
    assert isinstance(profile, PublicPlayerProfile)
    data = profile.model_dump()
    assert data["player_id"] == "p1"
    assert data["username"] == "astra"
    assert data["avatar_url"] == "/api/v1/players/p1/avatar"
    assert data["ranking"] == 3
    assert "email" not in data and "password_hash" not in data
    assert "private@example.com" not in json.dumps(data, default=str)
    assert "secret-hash" not in json.dumps(data, default=str)


# ---------------------------------------------------------------------------
# logging redaction
# ---------------------------------------------------------------------------
def test_redact_text_and_nested_redaction_remove_secrets():
    jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1MSJ9.c2lnbmF0dXJl"
    text = f"login private@example.com Authorization: Bearer super-secret-token jwt={jwt}"
    redacted = redact_text(text)
    assert "private@example.com" not in redacted
    assert "super-secret-token" not in redacted
    assert jwt not in redacted
    assert redacted.count("[REDACTED]") >= 3
    assert "login" in redacted

    payload = {
        "password": "hunter2",
        "password_hash": "$2b$hash",
        "email": "private@example.com",
        "access_token": jwt,
        "refresh_token": "session.secret",
        "token_hash": "abc",
        "headers": {"Authorization": "Bearer abc", "X-Trace": "keep"},
        "players": [{"email": "nested@example.com", "wins": 3}],
        "safe": "visible",
        "count": 4,
    }
    cleaned = redact(payload)
    for key in (
        "password",
        "password_hash",
        "email",
        "access_token",
        "refresh_token",
        "token_hash",
    ):
        assert cleaned[key] == "[REDACTED]"
    assert cleaned["headers"]["Authorization"] == "[REDACTED]"
    assert cleaned["headers"]["X-Trace"] == "keep"
    assert cleaned["players"][0] == {"email": "[REDACTED]", "wins": 3}
    assert cleaned["safe"] == "visible" and cleaned["count"] == 4


def test_json_and_text_formatters_redact_messages_and_exceptions():
    record = logging.LogRecord(
        "phase4.test",
        logging.ERROR,
        __file__,
        1,
        "auth failed for private@example.com Bearer tok-123",
        (),
        None,
    )
    record.event = "auth_failed"
    record.player_id = "p1"
    record.email = "private@example.com"
    record.match_id = "m1"
    try:
        raise ValueError("boom for private@example.com")
    except ValueError:
        record.exc_info = sys.exc_info()

    payload = json.loads(RedactingJsonFormatter().format(record))
    assert payload["level"] == "ERROR"
    assert "private@example.com" not in payload["message"]
    assert "tok-123" not in payload["message"]
    assert payload["event"] == "auth_failed"
    assert payload["player_id"] == "p1"
    assert "private@example.com" not in payload["exception"]
    assert "email" not in payload
    dumped = json.dumps(payload)
    assert "private@example.com" not in dumped and "tok-123" not in dumped

    text = RedactingTextFormatter("%(message)s").format(record)
    assert "private@example.com" not in text
    assert "tok-123" not in text
    assert "[REDACTED]" in text


# ---------------------------------------------------------------------------
# metrics and error diagnostics
# ---------------------------------------------------------------------------
class _FakeCollection:
    def __init__(self, *, fail: bool = False):
        self.docs = []
        self.indexes = []
        self.fail = fail

    async def insert_one(self, doc):
        if self.fail:
            raise RuntimeError("mongo down")
        self.docs.append(doc)

    async def create_index(self, keys, **kwargs):
        self.indexes.append((keys, kwargs))


class _FakeDatabase:
    def __init__(self, *, fail: bool = False):
        self.collections = {}
        self.fail = fail

    def __getitem__(self, name):
        return self.collections.setdefault(name, _FakeCollection(fail=self.fail))


async def test_metrics_counters_and_error_events_are_sanitized():
    reset_metrics()
    incr("http.requests", 2)
    incr("http.errors")
    snapshot = metrics_snapshot()
    assert snapshot["counters"]["http.requests"] == 2
    assert snapshot["counters"]["http.errors"] == 1
    assert "uptime_seconds" in snapshot and "started_at" in snapshot

    jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1MSJ9.c2lnbmF0dXJl"
    db = _FakeDatabase()
    await record_error_event(
        db,
        source="request",
        message=f"failed for private@example.com Bearer tok-999 {jwt}",
        code="INTERNAL_ERROR",
        player_id="p1",
        match_id="m1",
        details={
            "password": "hunter2",
            "refresh_token": "session.secret",
            "email": "private@example.com",
            "safe": "keep",
        },
    )
    docs = db[ERROR_EVENTS].docs
    assert len(docs) == 1
    stored = docs[0]
    assert stored["source"] == "request"
    assert stored["code"] == "INTERNAL_ERROR"
    assert "private@example.com" not in stored["message"]
    assert "tok-999" not in stored["message"] and jwt not in stored["message"]
    assert stored["details"]["password"] == "[REDACTED]"
    assert stored["details"]["refresh_token"] == "[REDACTED]"
    assert stored["details"]["email"] == "[REDACTED]"
    assert stored["details"]["safe"] == "keep"
    assert metrics_snapshot()["counters"]["error_events.request"] == 1

    # Diagnostics never raise: missing database and failing insert are safe.
    reset_metrics()
    await record_error_event(None, source="worker", message="no db")
    assert metrics_snapshot()["counters"]["error_events.worker"] == 1
    failing = _FakeDatabase(fail=True)
    await record_error_event(failing, source="worker", message="insert fails")
    assert failing[ERROR_EVENTS].docs == []
    assert metrics_snapshot()["counters"]["error_events.worker"] == 2


async def test_observability_indexes_are_additive_ttl_indexes():
    db = _FakeDatabase()
    await ensure_observability_indexes(db)
    indexes = db[ERROR_EVENTS].indexes
    assert len(indexes) == 2
    assert indexes[0][0] == "created_at"
    assert indexes[0][1]["name"] == "ttl_error_events"
    assert indexes[0][1]["expireAfterSeconds"] == int(settings.error_event_ttl_days) * 86400
    assert indexes[1][0] == [("source", 1), ("created_at", -1)]
