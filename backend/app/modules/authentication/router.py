"""Authentication API routes.

Endpoints:

    POST   /api/v1/auth/register     - register a new player
    POST   /api/v1/auth/login        - authenticate, returns access + refresh tokens
    POST   /api/v1/auth/refresh      - refresh an access token
    POST   /api/v1/auth/logout       - revoke a refresh token
    GET    /api/v1/auth/me           - current player profile
    PUT    /api/v1/auth/me           - update current player profile

Rate limiting is applied to registration and login endpoints to mitigate
brute-force and enumeration attacks.
"""

from __future__ import annotations

import time
from collections import defaultdict
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from inspect import isawaitable

from app.core.security import decode_access_token
from app.modules.authentication.service import AuthService
from app.infrastructure.database.client import mongodb_client
from app.modules.authentication.schemas import (
    PlayerRegister,
    PlayerLogin,
    TokenResponse,
    PlayerProfile,
    PlayerProfileUpdate,
    TokenRefresh,
    MessageResponse,
)

router = APIRouter(tags=["authentication"])

security = HTTPBearer()


# ------------------------------------------------------------------
# rate limiting (simple in-memory sliding-window counter)
# ------------------------------------------------------------------
class _RateLimiter:
    """Per-IP request counter with a fixed window.

    Not a substitute for a distributed rate limiter (Redis), but sufficient
    for Phase 1 single-server deployment. Replaced in Phase 2 if needed.
    """

    def __init__(self, max_requests: int = 10, window_seconds: int = 60) -> None:
        self._max_requests = max_requests
        self._window_seconds = window_seconds
        self._hits: dict[str, list[float]] = defaultdict(list)

    def check(self, identifier: str) -> None:
        now = time.time()
        window_start = now - self._window_seconds
        hits = [t for t in self._hits[identifier] if t > window_start]
        if len(hits) >= self._max_requests:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests; please try again later",
            )
        hits.append(now)
        self._hits[identifier] = hits


_rate_limiter = _RateLimiter()


def client_identifier(request: Request) -> str:
    """Best-effort client identifier for rate limiting."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    client = request.client
    return client.host if client else "anon"


def rate_limit(identifier: str) -> None:
    _rate_limiter.check(identifier)


# ------------------------------------------------------------------
# dependencies
# ------------------------------------------------------------------
async def get_auth_service():
    if mongodb_client.is_connected and mongodb_client.database is not None:
        service = AuthService.persistent(mongodb_client.database)
        await service._players.ensure_indexes()
        await mongodb_client.database["refresh_tokens"].create_index("token", unique=True)
        return service
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Database not connected; authentication data cannot be saved",
    )


async def _call(service, method: str, *args):
    result = getattr(service, method)(*args)
    return await result if isawaitable(result) else result


def get_current_player(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> str:
    """Extract and validate the current player ID from a bearer token.

    Returns the player ID (subject of the access token). Raises HTTP 401 if
    the token is missing, invalid, or expired.
    """
    token = credentials.credentials
    payload = decode_access_token(token)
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
    return player_id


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
    service: AuthService = Depends(get_auth_service),
) -> TokenResponse:
    """Register a new player."""
    rate_limit(f"register:{client_identifier(request)}")
    return await _call(service, "register", data)


@router.post("/login", response_model=TokenResponse)
async def login(
    data: PlayerLogin,
    request: Request,
    service: AuthService = Depends(get_auth_service),
) -> TokenResponse:
    """Authenticate a player and return access + refresh tokens."""
    rate_limit(f"login:{client_identifier(request)}")
    return await _call(service, "login", data)


@router.post("/refresh", response_model=TokenResponse)
async def refresh(
    data: TokenRefresh,
    service: AuthService = Depends(get_auth_service),
) -> TokenResponse:
    """Refresh an access token using a valid refresh token."""
    return await _call(service, "refresh", data.refresh_token)


@router.post("/logout", response_model=MessageResponse)
async def logout(
    data: TokenRefresh,
    service: AuthService = Depends(get_auth_service),
) -> MessageResponse:
    """Revoke a refresh token (logout)."""
    return await _call(service, "logout", data.refresh_token)


@router.get("/me", response_model=PlayerProfile)
async def get_my_profile(
    player_id: str = Depends(get_current_player),
    service: AuthService = Depends(get_auth_service),
) -> PlayerProfile:
    """Return the current player's profile."""
    return await _call(service, "get_profile", player_id)


@router.put("/me", response_model=PlayerProfile)
async def update_my_profile(
    data: PlayerProfileUpdate,
    player_id: str = Depends(get_current_player),
    service: AuthService = Depends(get_auth_service),
) -> PlayerProfile:
    """Update the current player's public profile."""
    return await _call(service, "update_profile", player_id, data)
