"""Security utilities.

Password hashing, JWT token creation/validation, opaque refresh-token helpers
and permission helpers.
"""

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from uuid import uuid4

import bcrypt
from jose import JWTError, jwt

from app.core.config import settings


def get_password_hash(password: str) -> str:
    """Hash a password using bcrypt.

    Returns the encoded hash string suitable for storage.
    """
    hashed = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt())
    return hashed.decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plain password against a bcrypt hash.

    Returns True if the password matches, False otherwise.
    """
    return bcrypt.checkpw(
        plain_password.encode("utf-8"), hashed_password.encode("utf-8")
    )


def create_access_token(
    subject: str | Any,
    expires_delta: timedelta | None = None,
    *,
    session_id: Optional[str] = None,
) -> str:
    """Create a signed JWT access token.

    The subject is typically a user/player identifier. The token is signed with
    the configured ``SECRET_KEY`` using the configured algorithm. When a
    persistent session exists the ``sid`` claim binds the token to that session
    so revocation can be enforced.
    """
    now = datetime.now(timezone.utc)
    expire = now + (expires_delta or timedelta(minutes=settings.access_token_expire_minutes))
    to_encode: dict[str, Any] = {
        "sub": str(subject),
        "iat": now,
        "exp": expire,
        "jti": str(uuid4()),
        "type": "access",
    }
    if session_id:
        to_encode["sid"] = str(session_id)
    return jwt.encode(to_encode, settings.secret_key, algorithm=settings.algorithm)


def create_refresh_token(
    subject: str | Any,
    expires_delta: timedelta | None = None,
) -> str:
    """Create a signed JWT refresh token.

    Retained for the legacy in-memory test service. Production sessions use
    opaque, hashed refresh tokens (:func:`generate_refresh_token`).
    """
    now = datetime.now(timezone.utc)
    expire = now + (expires_delta or timedelta(days=7))
    to_encode: dict[str, Any] = {
        "sub": str(subject),
        "iat": now,
        "exp": expire,
        "type": "refresh",
        "jti": str(uuid4()),
    }
    return jwt.encode(to_encode, settings.secret_key, algorithm=settings.algorithm)


def decode_access_token(token: str) -> dict[str, Any] | None:
    """Decode and validate a JWT access token.

    Returns the payload dict on success, or ``None`` if the token is invalid
    or expired. Refresh tokens are never accepted as access tokens.
    """
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except JWTError:
        return None
    if payload.get("type") == "refresh":
        return None
    return payload


def decode_refresh_token(token: str) -> dict[str, Any] | None:
    """Decode and validate a JWT refresh token.

    Returns the payload dict on success, or ``None`` if the token is invalid,
    expired, or not a refresh token.
    """
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
        if payload.get("type") != "refresh":
            return None
        return payload
    except JWTError:
        return None


def get_token_expiry_minutes() -> int:
    """Return the configured access token expiry in minutes."""
    return settings.access_token_expire_minutes


# ----------------------------------------------------------------------
# Opaque refresh-token / session helpers
# ----------------------------------------------------------------------
def generate_refresh_token(session_id: str) -> str:
    """Create an opaque refresh token bound to ``session_id``.

    Format: ``<session_id>.<random secret>``. The secret is never stored; only
    its SHA-256 digest is persisted. The session id prefix lets the server
    detect reuse of an already-rotated token and revoke the whole family.
    """
    return f"{session_id}.{secrets.token_urlsafe(48)}"


def split_refresh_token(token: str) -> tuple[Optional[str], Optional[str]]:
    """Split an opaque refresh token into ``(session_id, secret)``."""
    if not isinstance(token, str) or "." not in token:
        return None, None
    session_id, _, secret = token.partition(".")
    if not session_id or not secret:
        return None, None
    return session_id, secret


def hash_token(token: str) -> str:
    """Return the SHA-256 hex digest used to store refresh secrets."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def hashes_match(a: Optional[str], b: Optional[str]) -> bool:
    """Constant-time comparison for token digests."""
    if not a or not b:
        return False
    return hmac.compare_digest(str(a), str(b))
