"""Authentication API routes.

Endpoints:

    POST   /api/v1/auth/register     - register a new player
    POST   /api/v1/auth/login        - authenticate, returns access + refresh tokens
    POST   /api/v1/auth/refresh      - rotate a refresh token and issue a new access token
    POST   /api/v1/auth/logout       - revoke the current refresh-token session
    POST   /api/v1/auth/logout-all   - revoke every session for the current player
    GET    /api/v1/auth/sessions     - list the player's sanitized sessions
    DELETE /api/v1/auth/sessions/{session_id} - revoke one session
    GET    /api/v1/auth/me           - current player profile
    PUT    /api/v1/auth/me           - update current player profile

Rate limiting is applied to registration, login and refresh endpoints to
mitigate brute-force and enumeration attacks. When MongoDB is connected the
counter is shared across processes; otherwise a local in-memory fallback is
used (tests/development only).
"""

from __future__ import annotations

import time
from collections import defaultdict
from inspect import isawaitable
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from app.core.security import decode_access_token
from app.modules.authentication.service import AuthService, MongoAuthService
from app.infrastructure.database.client import mongodb_client
from app.modules.authentication.schemas import (
    PlayerRegister,
    PlayerLogin,
    TokenResponse,
    PlayerProfile,
    PlayerProfileUpdate,
    TokenRefresh,
    MessageResponse,
    SessionInfoResponse,
)

router = APIRouter(tags=["authentication"])

security = HTTPBearer()


# ------------------------------------------------------------------
# rate limiting (shared Mongo counter when available, local fallback)
# ------------------------------------------------------------------
class _LocalRateLimiter:
    def __init__(self, max_requests: int = 10, window_seconds: int = 60) -> None:
        self._max_requests = max_requests
        self._window_seconds = window_seconds
        self._hits: dict[str, list[float]] = defaultdict(list)

    def check(self, identifier: str, limit: int | None = None, window_seconds: int | None = None) -> None:
        max_requests = limit or self._max_requests
        window = window_seconds or self._window_seconds
        now = time.time()
        window_start = now - window
        hits = [t for t in self._hits[identifier] if t > window_start]
        if len(hits) >= max_requests:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests; please try again later",
                headers={"Retry-After": str(window)},
            )
        hits.append(now)
        self._hits[identifier] = hits


_local_rate_limiter = _LocalRateLimiter()


def client_identifier(request: Request) -> str:
    """Best-effort client identifier for rate limiting."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    client = request.client
    return client.host if client else "anon"


async def rate_limit(identifier: str, *, limit: int = 10, window_seconds: int = 60) -> None:
    database = mongodb_client.database if mongodb_client.is_connected else None
    if database is not None:
        from app.modules.authentication.session_repository import MongoSessionRepository
        from datetime import datetime, timezone

        repo = MongoSessionRepository(database)
        allowed, retry_after = await repo.check_rate_limit(
            identifier, limit, window_seconds, datetime.now(timezone.utc)
        )
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests; please try again later",
                headers={"Retry-After": str(retry_after)},
            )
        return
    _local_rate_limiter.check(identifier, limit=limit, window_seconds=window_seconds)


# ------------------------------------------------------------------
# dependencies
# ------------------------------------------------------------------
_auth_service: Optional[MongoAuthService] = None
_auth_service_database_id: Optional[int] = None


def reset_auth_service_cache() -> None:
    """Test helper: drop the cached MongoAuthService (not the data)."""
    global _auth_service, _auth_service_database_id
    _auth_service = None
    _auth_service_database_id = None


async def get_auth_service():
    global _auth_service, _auth_service_database_id
    database = mongodb_client.database if mongodb_client.is_connected else None
    if database is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database not connected; authentication data cannot be saved",
        )
    if _auth_service is None or _auth_service_database_id != id(database):
        service = AuthService.persistent(database)
        await service.ensure_indexes()
        _auth_service = service
        _auth_service_database_id = id(database)
    return _auth_service


async def _call(service, method: str, *args):
    result = getattr(service, method)(*args)
    return await result if isawaitable(result) else result


async def resolve_access_token(token: Optional[str]) -> str:
    """Validate a bearer token and return the player id.

    Access tokens issued by the persistent session model carry a ``sid`` claim
    that is checked against the ``sessions`` collection and the player's
    account status. Legacy tokens without ``sid`` (pre-upgrade or unit tests)
    are still accepted until they expire.
    """
    payload = decode_access_token(token) if token else None
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    player_id = payload.get("sub")
    if not player_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if payload.get("sid"):
        database = mongodb_client.database if mongodb_client.is_connected else None
        if database is None:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database unavailable for session validation",
            )
        service = MongoAuthService(database)
        await service.validate_access_token(payload)
    return str(player_id)


async def get_current_player(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> str:
    """Extract and validate the current player ID from a bearer token."""
    return await resolve_access_token(credentials.credentials)


# ------------------------------------------------------------------
# endpoints
# ------------------------------------------------------------------
@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register(
    data: PlayerRegister,
    request: Request,
    service: MongoAuthService = Depends(get_auth_service),
) -> TokenResponse:
    """Register a new player."""
    await rate_limit(f"register:{client_identifier(request)}")
    return await _call(service, "register", data)


@router.post("/login", response_model=TokenResponse)
async def login(
    data: PlayerLogin,
    request: Request,
    service: MongoAuthService = Depends(get_auth_service),
) -> TokenResponse:
    """Authenticate a player and return access + refresh tokens."""
    await rate_limit(f"login:{client_identifier(request)}")
    await rate_limit(f"login-user:{data.username.lower()}", limit=20, window_seconds=60)
    return await _call(service, "login", data)


@router.post("/refresh", response_model=TokenResponse)
async def refresh(
    data: TokenRefresh,
    request: Request,
    service: MongoAuthService = Depends(get_auth_service),
) -> TokenResponse:
    """Rotate a valid refresh token and issue new tokens."""
    await rate_limit(f"refresh:{client_identifier(request)}", limit=60, window_seconds=60)
    return await _call(service, "refresh", data.refresh_token)


@router.post("/logout", response_model=MessageResponse)
async def logout(
    data: TokenRefresh,
    service: MongoAuthService = Depends(get_auth_service),
) -> MessageResponse:
    """Revoke a refresh token (logout)."""
    return await _call(service, "logout", data.refresh_token)


@router.post("/logout-all", response_model=MessageResponse)
async def logout_all(
    player_id: str = Depends(get_current_player),
    service: MongoAuthService = Depends(get_auth_service),
) -> MessageResponse:
    """Revoke every active session for the current player."""
    return await _call(service, "logout_all", player_id)


@router.get("/sessions", response_model=list[SessionInfoResponse])
async def list_sessions(
    player_id: str = Depends(get_current_player),
    service: MongoAuthService = Depends(get_auth_service),
) -> list[SessionInfoResponse]:
    """List sanitized sessions for the current player."""
    return await _call(service, "list_sessions", player_id)


@router.delete("/sessions/{session_id}", response_model=MessageResponse)
async def revoke_session(
    session_id: str,
    player_id: str = Depends(get_current_player),
    service: MongoAuthService = Depends(get_auth_service),
) -> MessageResponse:
    """Revoke one of the current player's sessions."""
    return await _call(service, "revoke_session", player_id, session_id)


@router.get("/me", response_model=PlayerProfile)
async def get_my_profile(
    player_id: str = Depends(get_current_player),
    service: MongoAuthService = Depends(get_auth_service),
) -> PlayerProfile:
    """Return the current player's profile."""
    return await _call(service, "get_profile", player_id)


@router.put("/me", response_model=PlayerProfile)
async def update_my_profile(
    data: PlayerProfileUpdate,
    player_id: str = Depends(get_current_player),
    service: MongoAuthService = Depends(get_auth_service),
) -> PlayerProfile:
    """Update the current player's public profile."""
    return await _call(service, "update_profile", player_id, data)
