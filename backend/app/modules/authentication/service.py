"""Authentication service.

Implements player registration, login, logout, token refresh and profile
management. Delegates data access to the injected ``PlayerRepository`` and
cryptographic operations to ``app.core.security``.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone, timedelta
from typing import Optional
from uuid import uuid4

from fastapi import HTTPException, status

from app.core.config import settings
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_access_token,
    decode_refresh_token,
    generate_refresh_token,
    get_password_hash,
    get_token_expiry_minutes,
    hashes_match,
    hash_token,
    split_refresh_token,
    verify_password,
)
from app.modules.authentication.repository import (
    PlayerRepository,
    PlayerRecord,
    RefreshTokenRecord,
    get_player_repository,
)
from app.modules.authentication.schemas import (
    PlayerRegister,
    PlayerLogin,
    TokenResponse,
    PlayerProfile,
    PlayerProfileUpdate,
    MessageResponse,
    SessionInfoResponse,
)
from app.modules.authentication.session_repository import (
    MongoSessionRepository,
    _as_utc,
)
from app.modules.players.repository import MongoDBPlayerRepository
from app.modules.players.models import PlayerRecord as MongoPlayerRecord

logger = logging.getLogger(__name__)


def _validate_avatar_url(value: Optional[str]) -> Optional[str]:
    """Allow only http(s) URLs or server-managed avatar media paths."""
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) > 500:
        raise HTTPException(status_code=400, detail="Avatar URL is too long")
    lower = cleaned.lower()
    if lower.startswith("https://") or lower.startswith("http://"):
        return cleaned
    if cleaned.startswith("/api/v1/media/avatars/") and ".." not in cleaned:
        return cleaned
    raise HTTPException(
        status_code=400,
        detail="Avatar URL must be an http(s) URL or an uploaded avatar path",
    )


class MongoAuthService:
    """Async auth operations backed by the application's MongoDB database.

    Refresh tokens are opaque, stored only as SHA-256 digests, grouped into
    rotation families and rotated atomically. Presenting a rotated-out token
    revokes the entire family (reuse detection). Access tokens carry a session
    id so logout/revocation takes effect immediately.
    """

    def __init__(self, database) -> None:
        self._players = MongoDBPlayerRepository(database)
        self._sessions = MongoSessionRepository(database)
        # Legacy plaintext collection is intentionally left untouched for the
        # additive transition; new sessions never use it.
        self._legacy_tokens = database["refresh_tokens"]

    async def ensure_indexes(self) -> None:
        await self._players.ensure_indexes()
        await self._sessions.ensure_indexes()

    async def _event(self, event: str, *, success: bool, user_id: Optional[str] = None,
                      username: Optional[str] = None, reason: Optional[str] = None) -> None:
        try:
            await self._sessions.record_auth_event(
                {
                    "event": event,
                    "success": success,
                    "user_id": user_id,
                    "username": username,
                    "reason": reason,
                    "created_at": datetime.now(timezone.utc),
                }
            )
        except Exception:  # noqa: BLE001 - observability must never block auth
            logger.warning("Failed to record auth event %s", event)

    async def register(self, data: PlayerRegister) -> TokenResponse:
        if await self._players.get_by_username(data.username):
            await self._event("register", success=False, username=data.username, reason="DUPLICATE_USERNAME")
            raise HTTPException(status_code=409, detail=f"Username '{data.username}' is already taken")
        if await self._players.get_by_email(data.email):
            await self._event("register", success=False, username=data.username, reason="DUPLICATE_EMAIL")
            raise HTTPException(status_code=409, detail=f"Email '{data.email}' is already registered")
        record = MongoPlayerRecord(
            id=str(uuid4()), username=data.username, email=data.email,
            password_hash=get_password_hash(data.password), display_name=data.display_name,
            created_at=datetime.now(timezone.utc),
            match_stats={"games_played": 0, "wins": 0, "losses": 0},
            win_stats={"total_wins": 0, "win_percentage": 0.0},
        )
        try:
            await self._players.create(record)
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        await self._event("register", success=True, user_id=record.id, username=record.username)
        return await self._issue_tokens(record.id)

    async def login(self, data: PlayerLogin) -> TokenResponse:
        player = await self._players.get_by_username(data.username)
        if player is None or not verify_password(data.password, player.password_hash):
            await self._event("login", success=False, username=data.username, reason="INVALID_CREDENTIALS")
            raise HTTPException(status_code=401, detail="Invalid username or password")
        if player.account_status != "active":
            await self._event("login", success=False, user_id=player.id, username=player.username, reason="ACCOUNT_INACTIVE")
            raise HTTPException(status_code=403, detail=f"Account is {player.account_status}")
        await self._players.mark_active(player.id)
        await self._event("login", success=True, user_id=player.id, username=player.username)
        return await self._issue_tokens(player.id)

    async def get_profile(self, player_id: str) -> PlayerProfile:
        player = await self._players.get_by_id(player_id)
        if player is None:
            raise HTTPException(status_code=404, detail="Player not found")
        return PlayerProfile(**player.model_dump())

    async def update_profile(self, player_id: str, data: PlayerProfileUpdate) -> PlayerProfile:
        updates = {
            "display_name": data.display_name,
            "avatar_url": _validate_avatar_url(data.avatar_url) if data.avatar_url is not None else None,
        }
        updates = {k: v for k, v in updates.items() if v is not None}
        player = await self._players.update(player_id, updates) if updates else await self._players.get_by_id(player_id)
        if player is None:
            raise HTTPException(status_code=404, detail="Player not found")
        return PlayerProfile(**player.model_dump())

    async def refresh(self, refresh_token: str) -> TokenResponse:
        now = datetime.now(timezone.utc)
        session_id, secret = split_refresh_token(refresh_token or "")
        if not session_id or not secret:
            await self._event("refresh", success=False, reason="MALFORMED_TOKEN")
            raise HTTPException(status_code=401, detail="Invalid or expired refresh token")
        stored = await self._sessions.get_by_id(session_id)
        if stored is None:
            await self._event("refresh", success=False, reason="SESSION_NOT_FOUND")
            raise HTTPException(status_code=401, detail="Invalid or expired refresh token")
        if stored.get("revoked_at") is not None:
            await self._event("refresh", success=False, user_id=stored.get("user_id"), reason="SESSION_REVOKED")
            raise HTTPException(status_code=401, detail="Session has been revoked")
        if _as_utc(stored["expires_at"]) <= now:
            await self._event("refresh", success=False, user_id=stored.get("user_id"), reason="SESSION_EXPIRED")
            raise HTTPException(status_code=401, detail="Invalid or expired refresh token")
        presented_hash = hash_token(refresh_token)
        if not hashes_match(stored.get("refresh_token_hash"), presented_hash):
            # Reuse of a rotated-out token (or forged secret): revoke the whole
            # session family so the stolen/rotated token chain is dead.
            await self._sessions.revoke_family(
                stored.get("family_id", ""), "REFRESH_TOKEN_REUSE", now
            )
            await self._event(
                "refresh_reuse_detected", success=False,
                user_id=stored.get("user_id"), reason="REFRESH_TOKEN_REUSE",
            )
            raise HTTPException(status_code=401, detail="Refresh token reuse detected; session revoked")
        player = await self._players.get_by_id(stored["user_id"])
        if player is None or player.account_status != "active":
            await self._sessions.revoke(session_id, "ACCOUNT_INACTIVE", now)
            await self._event("refresh", success=False, user_id=stored.get("user_id"), reason="ACCOUNT_INACTIVE")
            raise HTTPException(status_code=401, detail="Player not found")
        new_refresh = generate_refresh_token(session_id)
        new_expires = now + timedelta(days=int(settings.session_refresh_days))
        rotated = await self._sessions.rotate(
            session_id, presented_hash, hash_token(new_refresh), new_expires, now
        )
        if not rotated:
            await self._event("refresh", success=False, user_id=player.id, reason="ROTATION_CONFLICT")
            raise HTTPException(status_code=401, detail="Invalid or expired refresh token")
        access_token = create_access_token(subject=player.id, session_id=session_id)
        await self._event("refresh", success=True, user_id=player.id)
        return TokenResponse(
            access_token=access_token,
            refresh_token=new_refresh,
            token_type="bearer",
            expires_in=get_token_expiry_minutes() * 60,
            session_id=session_id,
        )

    async def logout(self, refresh_token: Optional[str]) -> MessageResponse:
        if refresh_token:
            session_id, _ = split_refresh_token(refresh_token)
            now = datetime.now(timezone.utc)
            if session_id:
                stored = await self._sessions.get_by_id(session_id)
                if stored is not None and stored.get("revoked_at") is None:
                    await self._sessions.revoke(session_id, "LOGOUT", now)
                    await self._event("logout", success=True, user_id=stored.get("user_id"))
        return MessageResponse(message="Logged out successfully")

    async def logout_all(self, player_id: str) -> MessageResponse:
        now = datetime.now(timezone.utc)
        revoked = await self._sessions.revoke_all_for_user(player_id, "LOGOUT_ALL", now)
        await self._event("logout_all", success=True, user_id=player_id, reason=str(revoked))
        return MessageResponse(message="All sessions revoked")

    async def list_sessions(self, player_id: str) -> list[SessionInfoResponse]:
        docs = await self._sessions.list_for_user(player_id)
        now = datetime.now(timezone.utc)
        return [
            SessionInfoResponse(
                session_id=doc["session_id"],
                created_at=doc["created_at"],
                last_used_at=doc.get("last_used_at"),
                expires_at=doc["expires_at"],
                revoked_at=doc.get("revoked_at"),
                revoke_reason=doc.get("revoke_reason"),
                active=doc.get("revoked_at") is None and _as_utc(doc["expires_at"]) > now,
                current=False,
            )
            for doc in docs
        ]

    async def revoke_session(self, player_id: str, session_id: str) -> MessageResponse:
        stored = await self._sessions.get_by_id(session_id)
        if stored is None or stored.get("user_id") != player_id:
            raise HTTPException(status_code=404, detail="Session not found")
        await self._sessions.revoke(session_id, "USER_REVOKED", datetime.now(timezone.utc))
        await self._event("session_revoked", success=True, user_id=player_id)
        return MessageResponse(message="Session revoked")

    async def validate_access_token(self, payload: dict) -> None:
        """Enforce account/session status for tokens carrying a session id."""
        session_id = payload.get("sid")
        if not session_id:
            return
        now = datetime.now(timezone.utc)
        session = await self._sessions.get_active(str(session_id), now)
        if session is None or session.get("user_id") != str(payload.get("sub")):
            raise HTTPException(status_code=401, detail="Session is no longer active")
        player = await self._players.get_by_id(session["user_id"])
        if player is None or player.account_status != "active":
            raise HTTPException(status_code=401, detail="Account is not active")

    async def _issue_tokens(self, player_id: str) -> TokenResponse:
        now = datetime.now(timezone.utc)
        session_id = uuid4().hex
        family_id = uuid4().hex
        refresh_token = generate_refresh_token(session_id)
        expires_at = now + timedelta(days=int(settings.session_refresh_days))
        purge_at = expires_at + timedelta(days=int(settings.session_purge_grace_days))
        await self._sessions.create_session(
            {
                "session_id": session_id,
                "family_id": family_id,
                "user_id": player_id,
                "refresh_token_hash": hash_token(refresh_token),
                "created_at": now,
                "updated_at": now,
                "rotated_at": None,
                "last_used_at": now,
                "expires_at": expires_at,
                "purge_at": purge_at,
                "revoked_at": None,
                "revoke_reason": None,
            }
        )
        access_token = create_access_token(subject=player_id, session_id=session_id)
        return TokenResponse(
            access_token=access_token,
            refresh_token=refresh_token,
            token_type="bearer",
            expires_in=get_token_expiry_minutes() * 60,
            session_id=session_id,
        )


class AuthService:
    """Synchronous in-memory service retained for unit tests and isolated use."""

    def __init__(self, repository: PlayerRepository | None = None) -> None:
        self._repo = repository or get_player_repository()

    @classmethod
    def persistent(cls, database):
        return MongoAuthService(database)

    # ------------------------------------------------------------------
    # registration
    # ------------------------------------------------------------------
    def register(self, data: PlayerRegister) -> TokenResponse:
        """Register a new player and return access + refresh tokens.

        Raises HTTP 409 if the username or email already exists.
        """
        existing = self._repo.get_by_username(data.username)
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Username '{data.username}' is already taken",
            )
        existing_email = self._repo.get_by_email(data.email)
        if existing_email is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Email '{data.email}' is already registered",
            )

        player_id = str(uuid4())
        record = PlayerRecord(
            id=player_id,
            username=data.username,
            email=data.email,
            password_hash=get_password_hash(data.password),
            display_name=data.display_name,
            match_stats={"games_played": 0, "wins": 0, "losses": 0},
            win_stats={"total_wins": 0, "win_percentage": 0.0},
        )
        self._repo.create(record)

        tokens = self._issue_tokens(player_id)
        return tokens

    # ------------------------------------------------------------------
    # login
    # ------------------------------------------------------------------
    def login(self, data: PlayerLogin) -> TokenResponse:
        """Authenticate a player by username and password.

        Raises HTTP 401 on invalid credentials.
        """
        player = self._repo.get_by_username(data.username)
        if player is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid username or password",
            )
        if not verify_password(data.password, player.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid username or password",
            )
        if player.account_status != "active":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Account is {player.account_status}",
            )

        self._mark_active(player.id)
        tokens = self._issue_tokens(player.id)
        return tokens

    # ------------------------------------------------------------------
    # refresh
    # ------------------------------------------------------------------
    def refresh(self, refresh_token: str) -> TokenResponse:
        """Issue a new access token from a valid refresh token.

        Raises HTTP 401 if the refresh token is invalid, expired, or revoked.
        """
        payload = decode_refresh_token(refresh_token)
        if payload is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired refresh token",
            )

        player_id = payload.get("sub")
        stored = self._repo.get_refresh_token(refresh_token)
        if stored is None or stored.player_id != player_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Refresh token has been revoked",
            )

        # Verify the player still exists and is active.
        player = self._repo.get_by_id(player_id)
        if player is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Player not found",
            )
        if player.account_status != "active":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Account is {player.account_status}",
            )

        # Rotate: revoke old, issue new.
        self._repo.delete_refresh_token(refresh_token)
        return self._issue_tokens(player_id)

    # ------------------------------------------------------------------
    # logout
    # ------------------------------------------------------------------
    def logout(self, refresh_token: Optional[str]) -> MessageResponse:
        """Revoke a refresh token (logout). No-op if token is invalid/absent."""
        if refresh_token is not None:
            self._repo.delete_refresh_token(refresh_token)
        return MessageResponse(message="Logged out successfully")

    # ------------------------------------------------------------------
    # profile
    # ------------------------------------------------------------------
    def get_profile(self, player_id: str) -> PlayerProfile:
        """Return the public profile for a player."""
        player = self._repo.get_by_id(player_id)
        if player is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Player not found",
            )
        return self._to_profile(player)

    def update_profile(self, player_id: str, data: PlayerProfileUpdate) -> PlayerProfile:
        """Update a player's public profile fields."""
        player = self._repo.get_by_id(player_id)
        if player is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Player not found",
            )
        updates: dict = {}
        if data.display_name is not None:
            updates["display_name"] = data.display_name
        if data.avatar_url is not None:
            updates["avatar_url"] = data.avatar_url
        if updates:
            self._repo.update(player_id, updates)
            player = self._repo.get_by_id(player_id)
            if player is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Player not found",
                )
        return self._to_profile(player)

    # ------------------------------------------------------------------
    # internals
    # ------------------------------------------------------------------
    def _issue_tokens(self, player_id: str) -> TokenResponse:
        """Create and persist access + refresh tokens for a player."""
        access_token = create_access_token(subject=player_id)
        refresh_token = create_refresh_token(subject=player_id)

        # Decode the refresh token to get its expiry for storage.
        payload = decode_refresh_token(refresh_token)
        expires_at = datetime.fromtimestamp(payload["exp"], tz=timezone.utc) if payload else datetime.now(timezone.utc) + timedelta(days=7)

        self._repo.store_refresh_token(
            RefreshTokenRecord(
                token=refresh_token,
                player_id=player_id,
                expires_at=expires_at,
            )
        )

        return TokenResponse(
            access_token=access_token,
            refresh_token=refresh_token,
            token_type="bearer",
            expires_in=get_token_expiry_minutes() * 60,
        )

    def _mark_active(self, player_id: str) -> None:
        """Update last_active_at for a player."""
        now = datetime.now(timezone.utc)
        self._repo.update(player_id, {"last_active_at": now})

    @staticmethod
    def _to_profile(player: PlayerRecord) -> PlayerProfile:
        return PlayerProfile(
            id=player.id,
            username=player.username,
            display_name=player.display_name,
            email=player.email,
            avatar_url=player.avatar_url,
            account_status=player.account_status,
            created_at=player.created_at,
            last_active_at=player.last_active_at,
            match_stats=player.match_stats,
            win_stats=player.win_stats,
            ranking=player.ranking,
        )
