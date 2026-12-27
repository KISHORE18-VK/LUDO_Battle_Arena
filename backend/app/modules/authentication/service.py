"""Authentication service.

Implements player registration, login, logout, token refresh and profile
management. Delegates data access to the injected ``PlayerRepository`` and
cryptographic operations to ``app.core.security``.
"""

from __future__ import annotations

from datetime import datetime, timezone, timedelta
from typing import Optional
from uuid import uuid4

from fastapi import HTTPException, status

from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_access_token,
    decode_refresh_token,
    get_password_hash,
    verify_password,
    get_token_expiry_minutes,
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
)
from app.modules.players.repository import MongoDBPlayerRepository
from app.modules.players.models import PlayerRecord as MongoPlayerRecord


class MongoAuthService:
    """Async auth operations backed by the application's MongoDB database."""

    def __init__(self, database) -> None:
        self._players = MongoDBPlayerRepository(database)
        self._tokens = database["refresh_tokens"]

    async def register(self, data: PlayerRegister) -> TokenResponse:
        if await self._players.get_by_username(data.username):
            raise HTTPException(status_code=409, detail=f"Username '{data.username}' is already taken")
        if await self._players.get_by_email(data.email):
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
        return await self._issue_tokens(record.id)

    async def login(self, data: PlayerLogin) -> TokenResponse:
        player = await self._players.get_by_username(data.username)
        if player is None or not verify_password(data.password, player.password_hash):
            raise HTTPException(status_code=401, detail="Invalid username or password")
        if player.account_status != "active":
            raise HTTPException(status_code=403, detail=f"Account is {player.account_status}")
        await self._players.mark_active(player.id)
        return await self._issue_tokens(player.id)

    async def get_profile(self, player_id: str) -> PlayerProfile:
        player = await self._players.get_by_id(player_id)
        if player is None:
            raise HTTPException(status_code=404, detail="Player not found")
        return PlayerProfile(**player.model_dump())

    async def update_profile(self, player_id: str, data: PlayerProfileUpdate) -> PlayerProfile:
        updates = {k: v for k, v in {"display_name": data.display_name, "avatar_url": data.avatar_url}.items() if v is not None}
        player = await self._players.update(player_id, updates) if updates else await self._players.get_by_id(player_id)
        if player is None:
            raise HTTPException(status_code=404, detail="Player not found")
        return PlayerProfile(**player.model_dump())

    async def refresh(self, refresh_token: str) -> TokenResponse:
        payload = decode_refresh_token(refresh_token)
        stored = await self._tokens.find_one({"token": refresh_token})
        if payload is None or stored is None or stored.get("player_id") != payload.get("sub"):
            raise HTTPException(status_code=401, detail="Invalid or expired refresh token")
        player = await self._players.get_by_id(payload["sub"])
        if player is None or player.account_status != "active":
            raise HTTPException(status_code=401, detail="Player not found")
        await self._tokens.delete_one({"token": refresh_token})
        return await self._issue_tokens(player.id)

    async def logout(self, refresh_token: Optional[str]) -> MessageResponse:
        if refresh_token:
            await self._tokens.delete_one({"token": refresh_token})
        return MessageResponse(message="Logged out successfully")

    async def _issue_tokens(self, player_id: str) -> TokenResponse:
        access_token = create_access_token(subject=player_id)
        refresh_token = create_refresh_token(subject=player_id)
        payload = decode_refresh_token(refresh_token)
        expires_at = datetime.fromtimestamp(payload["exp"], tz=timezone.utc)
        await self._tokens.insert_one({"token": refresh_token, "player_id": player_id, "expires_at": expires_at})
        return TokenResponse(access_token=access_token, refresh_token=refresh_token, token_type="bearer", expires_in=get_token_expiry_minutes() * 60)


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
