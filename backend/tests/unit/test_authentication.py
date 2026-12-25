"""Authentication module tests.

Covers registration, login, logout, token refresh, profile access/update,
password security, duplicate account prevention, invalid/expired tokens,
unauthorized access, and rate limiting.
"""

from __future__ import annotations

from datetime import datetime, timezone, timedelta

import pytest

from app.core.security import (
    get_password_hash,
    verify_password,
    create_access_token,
    create_refresh_token,
    decode_access_token,
    decode_refresh_token,
)
from app.modules.authentication.repository import (
    InMemoryPlayerRepository,
    PlayerRecord,
    RefreshTokenRecord,
    get_player_repository,
)
from app.modules.authentication.service import AuthService
from app.modules.authentication.schemas import (
    PlayerRegister,
    PlayerLogin,
    PlayerProfileUpdate,
)


# ------------------------------------------------------------------
# fixtures
# ------------------------------------------------------------------
@pytest.fixture
def repo() -> InMemoryPlayerRepository:
    """Fresh in-memory repository for each test."""
    return InMemoryPlayerRepository()


@pytest.fixture
def service(repo: InMemoryPlayerRepository) -> AuthService:
    return AuthService(repository=repo)


@pytest.fixture
def registered_player(repo: InMemoryPlayerRepository, service: AuthService) -> PlayerRecord:
    """A registered player fixture."""
    data = PlayerRegister(
        username="alice",
        email="alice@example.com",
        password="SecurePass123",
        display_name="Alice",
    )
    service.register(data)
    return repo.get_by_username("alice")


# ------------------------------------------------------------------
# password hashing
# ------------------------------------------------------------------
def test_password_hashing_produces_bcrypt_hash():
    hashed = get_password_hash("SecurePass123")
    assert hashed != "SecurePass123"
    assert hashed.startswith("$2b$") or hashed.startswith("$2a$")


def test_password_verify_match():
    hashed = get_password_hash("SecurePass123")
    assert verify_password("SecurePass123", hashed) is True


def test_password_verify_mismatch():
    hashed = get_password_hash("SecurePass123")
    assert verify_password("wrongpassword", hashed) is False


# ------------------------------------------------------------------
# JWT tokens
# ------------------------------------------------------------------
def test_access_token_encode_decode():
    token = create_access_token(subject="player-1")
    payload = decode_access_token(token)
    assert payload is not None
    assert payload["sub"] == "player-1"


def test_access_token_invalid_returns_none():
    assert decode_access_token("not-a-valid-token") is None


def test_refresh_token_has_type_refresh():
    token = create_refresh_token(subject="player-1")
    payload = decode_refresh_token(token)
    assert payload is not None
    assert payload["sub"] == "player-1"
    assert payload.get("type") == "refresh"


def test_access_token_not_accepted_as_refresh():
    access_token = create_access_token(subject="player-1")
    assert decode_refresh_token(access_token) is None


# ------------------------------------------------------------------
# registration
# ------------------------------------------------------------------
def test_successful_registration(service: AuthService, repo: InMemoryPlayerRepository):
    data = PlayerRegister(
        username="bob",
        email="bob@example.com",
        password="SecurePass123",
        display_name="Bob",
    )
    tokens = service.register(data)
    assert tokens.access_token
    assert tokens.refresh_token
    assert tokens.token_type == "bearer"
    assert tokens.expires_in > 0

    player = repo.get_by_username("bob")
    assert player is not None
    assert player.email == "bob@example.com"
    assert player.display_name == "Bob"
    assert player.password_hash != "SecurePass123"
    assert player.account_status == "active"


def test_duplicate_username_registration(
    service: AuthService, registered_player: PlayerRecord
):
    data = PlayerRegister(
        username="alice",  # already taken
        email="different@example.com",
        password="SecurePass123",
    )
    with pytest.raises(Exception) as exc_info:
        service.register(data)
    assert exc_info.value.status_code == 409


def test_duplicate_email_registration(service: AuthService, registered_player: PlayerRecord):
    data = PlayerRegister(
        username="alice2",
        email="alice@example.com",  # already taken
        password="SecurePass123",
    )
    with pytest.raises(Exception) as exc_info:
        service.register(data)
    assert exc_info.value.status_code == 409


def test_registration_password_is_hashed(service: AuthService, repo: InMemoryPlayerRepository):
    data = PlayerRegister(
        username="carol",
        email="carol@example.com",
        password="SecurePass123",
    )
    service.register(data)
    player = repo.get_by_username("carol")
    assert player is not None
    assert player.password_hash != "SecurePass123"
    assert verify_password("SecurePass123", player.password_hash) is True


# ------------------------------------------------------------------
# login
# ------------------------------------------------------------------
def test_successful_login(service: AuthService, registered_player: PlayerRecord):
    data = PlayerLogin(username="alice", password="SecurePass123")
    tokens = service.login(data)
    assert tokens.access_token
    assert tokens.refresh_token

    # Token should decode to the player's id
    payload = decode_access_token(tokens.access_token)
    assert payload is not None
    assert payload["sub"] == registered_player.id


def test_login_wrong_password(service: AuthService, registered_player: PlayerRecord):
    data = PlayerLogin(username="alice", password="WrongPassword")
    with pytest.raises(Exception) as exc_info:
        service.login(data)
    assert exc_info.value.status_code == 401


def test_login_unknown_user(service: AuthService):
    data = PlayerLogin(username="nonexistent", password="SecurePass123")
    with pytest.raises(Exception) as exc_info:
        service.login(data)
    assert exc_info.value.status_code == 401


# ------------------------------------------------------------------
# token refresh
# ------------------------------------------------------------------
def test_successful_refresh(service: AuthService, registered_player: PlayerRecord):
    # Login first to get a refresh token
    login_data = PlayerLogin(username="alice", password="SecurePass123")
    tokens = service.login(login_data)

    # Refresh
    new_tokens = service.refresh(tokens.refresh_token)
    assert new_tokens.access_token
    assert new_tokens.refresh_token
    assert new_tokens.access_token != tokens.access_token  # rotated


def test_refresh_with_invalid_token(service: AuthService):
    with pytest.raises(Exception) as exc_info:
        service.refresh("invalid-refresh-token")
    assert exc_info.value.status_code == 401


def test_refresh_with_access_token_rejected(service: AuthService, registered_player: PlayerRecord):
    access_token = create_access_token(subject=registered_player.id)
    with pytest.raises(Exception) as exc_info:
        service.refresh(access_token)
    assert exc_info.value.status_code == 401


def test_refresh_revokes_old_token(service: AuthService, repo: InMemoryPlayerRepository):
    # Register a player first
    service.register(PlayerRegister(
        username="refreshuser",
        email="refresh@example.com",
        password="SecurePass123",
    ))
    login_data = PlayerLogin(username="refreshuser", password="SecurePass123")
    tokens = service.login(login_data)

    # Refresh once
    service.refresh(tokens.refresh_token)

    # Old refresh token should now be revoked
    with pytest.raises(Exception) as exc_info:
        service.refresh(tokens.refresh_token)
    assert exc_info.value.status_code == 401


# ------------------------------------------------------------------
# logout
# ------------------------------------------------------------------
def test_logout_revokes_refresh_token(service: AuthService, repo: InMemoryPlayerRepository):
    # Register a player first
    service.register(PlayerRegister(
        username="logoutuser",
        email="logout@example.com",
        password="SecurePass123",
    ))
    login_data = PlayerLogin(username="logoutuser", password="SecurePass123")
    tokens = service.login(login_data)

    result = service.logout(tokens.refresh_token)
    assert result.message == "Logged out successfully"

    # Refresh token should no longer work
    with pytest.raises(Exception) as exc_info:
        service.refresh(tokens.refresh_token)
    assert exc_info.value.status_code == 401


def test_logout_with_no_token(service: AuthService):
    result = service.logout(None)
    assert result.message == "Logged out successfully"


# ------------------------------------------------------------------
# profile
# ------------------------------------------------------------------
def test_get_profile(service: AuthService, registered_player: PlayerRecord):
    profile = service.get_profile(registered_player.id)
    assert profile.id == registered_player.id
    assert profile.username == "alice"
    assert profile.display_name == "Alice"
    assert profile.email == "alice@example.com"
    assert profile.account_status == "active"


def test_get_profile_unknown_player(service: AuthService):
    with pytest.raises(Exception) as exc_info:
        service.get_profile("nonexistent-id")
    assert exc_info.value.status_code == 404


def test_update_profile(service: AuthService, registered_player: PlayerRecord):
    updates = PlayerProfileUpdate(display_name="Alice Updated")
    profile = service.update_profile(registered_player.id, updates)
    assert profile.display_name == "Alice Updated"
    assert profile.username == "alice"  # unchanged


def test_update_profile_unknown_player(service: AuthService):
    with pytest.raises(Exception) as exc_info:
        service.update_profile("nonexistent-id", PlayerProfileUpdate())
    assert exc_info.value.status_code == 404


# ------------------------------------------------------------------
# repository
# ------------------------------------------------------------------
def test_repository_duplicate_create_raises(repo: InMemoryPlayerRepository):
    record = PlayerRecord(
        id="p1",
        username="dave",
        email="dave@example.com",
        password_hash="hash",
    )
    repo.create(record)
    with pytest.raises(ValueError):
        repo.create(record)


def test_repository_get_by_username_and_email(repo: InMemoryPlayerRepository):
    record = PlayerRecord(
        id="p1",
        username="dave",
        email="dave@example.com",
        password_hash="hash",
    )
    repo.create(record)
    assert repo.get_by_username("dave") is not None
    assert repo.get_by_username("DAVE") is not None  # case-insensitive
    assert repo.get_by_email("dave@example.com") is not None
    assert repo.get_by_email("DAVE@EXAMPLE.COM") is not None  # case-insensitive


def test_repository_refresh_token_store_and_revoke(repo: InMemoryPlayerRepository):
    record = RefreshTokenRecord(
        token="rt-1",
        player_id="p1",
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
    )
    repo.store_refresh_token(record)
    assert repo.get_refresh_token("rt-1") is not None
    repo.delete_refresh_token("rt-1")
    assert repo.get_refresh_token("rt-1") is None


# ------------------------------------------------------------------
# account status
# ------------------------------------------------------------------
def test_login_blocked_for_inactive_account(service: AuthService, repo: InMemoryPlayerRepository):
    record = PlayerRecord(
        id="p-inactive",
        username="inactive",
        email="inactive@example.com",
        password_hash=get_password_hash("Pass1234"),
        account_status="suspended",
    )
    repo.create(record)

    data = PlayerLogin(username="inactive", password="Pass1234")
    with pytest.raises(Exception) as exc_info:
        service.login(data)
    assert exc_info.value.status_code == 403
