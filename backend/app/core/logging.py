"""Application logging configuration with JSON output and secret redaction.

Sensitive data (passwords, password hashes, access/refresh tokens, session
secrets, authorization headers and private email addresses) must never reach
logs. Both structured JSON and plain-text formatters pass every record through
a redaction layer as a defence in depth.
"""

from __future__ import annotations

import json
import logging
import os
import re
import sys
from datetime import datetime, timezone
from typing import Any

_SENSITIVE_KEYS = {
    "password",
    "password_hash",
    "passwd",
    "secret",
    "secret_key",
    "token",
    "access_token",
    "refresh_token",
    "id_token",
    "authorization",
    "cookie",
    "set-cookie",
    "api_key",
    "apikey",
    "otp",
    "email",
    "session_secret",
    "token_hash",
    "refresh_token_hash",
}

_REDACTED = "[REDACTED]"

_BEARER_RE = re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._\-~+/=]+")
_JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\b")
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b")


def redact_text(value: str) -> str:
    text = _BEARER_RE.sub(r"\1" + _REDACTED, value)
    text = _JWT_RE.sub(_REDACTED, text)
    text = _EMAIL_RE.sub(_REDACTED, text)
    return text


def redact(value: Any, *, key: str | None = None) -> Any:
    """Recursively remove secrets and private identifiers from log data."""
    if key is not None and key.lower() in _SENSITIVE_KEYS:
        return _REDACTED
    if isinstance(value, dict):
        return {
            str(k): redact(v, key=str(k))
            for k, v in value.items()
        }
    if isinstance(value, (list, tuple, set)):
        return [redact(item) for item in value]
    if isinstance(value, str):
        return redact_text(value)
    if isinstance(value, (int, float, bool)) or value is None:
        return value
    return redact_text(str(value))


class RedactingJsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": redact_text(record.getMessage()),
        }
        for extra_key in (
            "event",
            "request_id",
            "match_id",
            "player_id",
            "error_code",
            "duration_ms",
        ):
            if hasattr(record, extra_key):
                payload[extra_key] = redact(getattr(record, extra_key), key=extra_key)
        if record.exc_info:
            payload["exception"] = redact_text(self.formatException(record.exc_info))
        return json.dumps(payload, ensure_ascii=False, default=str)


class RedactingTextFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        return redact_text(super().format(record))


def configure_logging(json_logs: bool | None = None) -> None:
    """Configure root logging once at application startup."""
    level_name = os.environ.get("LOG_LEVEL", "INFO").upper()
    level = getattr(logging, level_name, logging.INFO)
    if json_logs is None:
        json_logs = os.environ.get("LOG_JSON", "false").lower() in ("1", "true", "yes", "on")

    handler = logging.StreamHandler(sys.stdout)
    if json_logs:
        handler.setFormatter(RedactingJsonFormatter())
    else:
        handler.setFormatter(
            RedactingTextFormatter("%(asctime)s %(levelname)s %(name)s %(message)s")
        )

    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(level)
    # Keep noisy infrastructure loggers from leaking request-level internals.
    logging.getLogger("httpx").setLevel(max(level, logging.WARNING))
    logging.getLogger("httpcore").setLevel(max(level, logging.WARNING))


def get_logger(name: str) -> logging.Logger:
    """Return a logger for the given module name."""
    return logging.getLogger(name)
