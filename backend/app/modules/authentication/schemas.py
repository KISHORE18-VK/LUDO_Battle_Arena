"""Authentication API schemas.

Pydantic models for request/response validation at the API boundary.
"""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, EmailStr, Field


class PlayerRegister(BaseModel):
    """Request body for player registration."""

    username: str = Field(min_length=3, max_length=30, example="player1")
    email: EmailStr = Field(example="player1@example.com")
    password: str = Field(min_length=8, max_length=128)
    display_name: Optional[str] = Field(default=None, max_length=50, example="Player One")


class PlayerLogin(BaseModel):
    """Request body for player login."""

    username: str = Field(example="player1")
    password: str


class TokenResponse(BaseModel):
    """Response body for login / refresh."""

    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int = Field(example=1800)
    session_id: Optional[str] = None


class SessionInfoResponse(BaseModel):
    """Sanitized session record (never includes token digests)."""

    session_id: str
    created_at: datetime
    last_used_at: Optional[datetime] = None
    expires_at: datetime
    revoked_at: Optional[datetime] = None
    revoke_reason: Optional[str] = None
    active: bool = True
    current: bool = False


class PlayerProfile(BaseModel):
    """Public player profile returned by /me."""

    id: str
    username: str
    display_name: Optional[str]
    email: EmailStr
    avatar_url: Optional[str]
    account_status: str
    created_at: datetime
    last_active_at: Optional[datetime]
    match_stats: dict
    win_stats: dict
    ranking: Optional[int]


class PlayerProfileUpdate(BaseModel):
    """Request body for profile update."""

    display_name: Optional[str] = Field(default=None, max_length=50)
    avatar_url: Optional[str] = None


class TokenRefresh(BaseModel):
    """Request body for token refresh."""

    refresh_token: str


class MessageResponse(BaseModel):
    """Generic message response."""

    message: str
