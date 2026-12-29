"""Lightweight process metrics and durable error-event recording.

Metrics are intentionally dependency-free counters used by health/observability
endpoints. Error events are stored in MongoDB with a TTL index for disposable
diagnostics; they never contain credentials or tokens (logging redaction is
applied before persistence).
"""

from __future__ import annotations

import threading
from datetime import datetime, timezone
from typing import Any, Optional

from app.core.logging import redact

ERROR_EVENTS = "error_events"

_lock = threading.Lock()
_counters: dict[str, int] = {}
_started_at = datetime.now(timezone.utc)


def incr(metric: str, amount: int = 1) -> None:
    with _lock:
        _counters[metric] = _counters.get(metric, 0) + int(amount)


def metrics_snapshot() -> dict[str, Any]:
    with _lock:
        counters = dict(_counters)
    return {
        "started_at": _started_at.isoformat(),
        "uptime_seconds": max(
            0.0, (datetime.now(timezone.utc) - _started_at).total_seconds()
        ),
        "counters": counters,
    }


def reset_metrics() -> None:
    with _lock:
        _counters.clear()


async def ensure_observability_indexes(database: Any) -> None:
    """Create additive TTL index for disposable error diagnostics."""
    from app.core.config import settings

    ttl = max(1, int(settings.error_event_ttl_days)) * 86400
    await database[ERROR_EVENTS].create_index(
        "created_at", name="ttl_error_events", expireAfterSeconds=ttl
    )
    await database[ERROR_EVENTS].create_index(
        [("source", 1), ("created_at", -1)], name="ix_error_source_time"
    )


async def record_error_event(
    database: Any,
    *,
    source: str,
    message: str,
    code: Optional[str] = None,
    player_id: Optional[str] = None,
    match_id: Optional[str] = None,
    details: Optional[dict[str, Any]] = None,
) -> None:
    """Persist a sanitized diagnostic event; never raises."""
    incr(f"error_events.{source}")
    if database is None:
        return
    try:
        await database[ERROR_EVENTS].insert_one(
            {
                "source": source,
                "message": redact(message),
                "code": code,
                "player_id": player_id,
                "match_id": match_id,
                "details": redact(details or {}),
                "created_at": datetime.now(timezone.utc),
            }
        )
    except Exception:  # noqa: BLE001 - diagnostics must never break requests
        pass
