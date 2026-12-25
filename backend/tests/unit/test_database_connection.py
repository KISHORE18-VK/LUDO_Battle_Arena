"""Database infrastructure tests.

Tests the MongoDB connection manager and player repository using mongomock
(a fake MongoDB) and AsyncMock. These tests validate the repository business
logic (duplicate detection, index creation, error handling) without requiring
a real MongoDB instance.

Actual MongoDB connectivity must be verified separately against a running
MongoDB server (see Phase 2 acceptance criteria).
"""

from __future__ import annotations

from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.infrastructure.database.client import MongoDBClient, mongodb_client
from app.modules.players.models import PlayerRecord
from app.modules.players.repository import MongoDBPlayerRepository


# ------------------------------------------------------------------
# MongoDBClient tests
# ------------------------------------------------------------------
class TestMongoDBClient:
    """Tests for the MongoDB connection manager."""

    def test_health_check_false_when_not_connected(self):
        """health_check() returns False when no client is connected."""
        client = MongoDBClient()
        assert client.is_connected is False
        # health_check is async; run via asyncio
        import asyncio

        result = asyncio.run(client.health_check())
        assert result is False

    def test_is_connected_false_initially(self):
        """is_connected is False before connect()."""
        client = MongoDBClient()
        assert client.is_connected is False
        assert client.client is None
        assert client.database is None

    @pytest.mark.asyncio
    async def test_health_check_true_when_connected(self):
        """health_check() returns True when the client mocks a successful ping."""
        client = MongoDBClient()
        mock_db = AsyncMock(spec=AsyncIOMotorDatabase)
        mock_client = AsyncMock()
        mock_client.admin.command = AsyncMock(return_value={"ok": 1})
        client._client = mock_client
        client._database = mock_db

        result = await client.health_check()
        assert result is True
        mock_client.admin.command.assert_called_once_with("ping")

    @pytest.mark.asyncio
    async def test_health_check_false_on_ping_error(self):
        """health_check() returns False when ping raises."""
        client = MongoDBClient()
        mock_client = AsyncMock()
        mock_client.admin.command = AsyncMock(side_effect=Exception("connection failed"))
        client._client = mock_client

        result = await client.health_check()
        assert result is False


# ------------------------------------------------------------------
# MongoDBPlayerRepository tests
# ------------------------------------------------------------------
class TestMongoDBPlayerRepository:
    """Tests for the MongoDB player repository using mocked collections."""

    @pytest.fixture
    def mock_collection(self):
        """Return an AsyncMock collection with configurable find_one/insert_one."""
        collection = AsyncMock()
        return collection

    @pytest.fixture
    def mock_database(self, mock_collection):
        """Return an AsyncMock database that returns the mock collection."""
        db = AsyncMock(spec=AsyncIOMotorDatabase)
        db.__getitem__ = MagicMock(return_value=mock_collection)
        return db

    @pytest.fixture
    def repo(self, mock_database):
        """Return a MongoDBPlayerRepository with a mocked database."""
        return MongoDBPlayerRepository(mock_database)

    @pytest.fixture
    def sample_record(self):
        return PlayerRecord(
            id="p1",
            username="alice",
            email="alice@example.com",
            password_hash="$2b$12$hashedpassword",
            display_name="Alice",
            account_status="active",
            created_at=datetime.now(timezone.utc),
            match_stats={"games_played": 0, "wins": 0, "losses": 0},
            win_stats={"total_wins": 0, "win_percentage": 0.0},
        )

    @pytest.mark.asyncio
    async def test_create_success(self, repo, mock_collection, sample_record):
        """create() inserts a document and returns the record."""
        mock_collection.insert_one = AsyncMock(return_value=MagicMock())

        result = await repo.create(sample_record)

        assert result == sample_record
        mock_collection.insert_one.assert_called_once()
        # Verify the document passed to insert_one has the right player_id
        call_args = mock_collection.insert_one.call_args[0][0]
        assert call_args["player_id"] == "p1"
        assert call_args["username"] == "alice"

    @pytest.mark.asyncio
    async def test_create_duplicate_raises_valueerror(
        self, repo, mock_collection, sample_record
    ):
        """create() raises ValueError on duplicate key error."""
        from pymongo.errors import DuplicateKeyError

        mock_collection.insert_one = AsyncMock(
            side_effect=DuplicateKeyError("E11000 duplicate key", 11000)
        )

        with pytest.raises(ValueError) as exc_info:
            await repo.create(sample_record)
        assert "already" in str(exc_info.value).lower() or "taken" in str(
            exc_info.value
        ).lower()

    @pytest.mark.asyncio
    async def test_get_by_id_found(self, repo, mock_collection, sample_record):
        """get_by_id() returns the record when found."""
        mock_doc = {
            "_id": ObjectId(),
            "player_id": "p1",
            "username": "alice",
            "email": "alice@example.com",
            "password_hash": "$2b$12$hashed",
            "account_status": "active",
            "created_at": datetime.now(timezone.utc),
        }
        mock_collection.find_one = AsyncMock(return_value=mock_doc)

        result = await repo.get_by_id("p1")

        assert result is not None
        assert result.id == "p1"
        assert result.username == "alice"
        mock_collection.find_one.assert_called_once_with({"player_id": "p1"})

    @pytest.mark.asyncio
    async def test_get_by_id_not_found(self, repo, mock_collection):
        """get_by_id() returns None when not found."""
        mock_collection.find_one = AsyncMock(return_value=None)

        result = await repo.get_by_id("nonexistent")

        assert result is None

    @pytest.mark.asyncio
    async def test_get_by_username_found(self, repo, mock_collection):
        """get_by_username() returns the record when found."""
        mock_doc = {
            "_id": ObjectId(),
            "player_id": "p1",
            "username": "alice",
            "email": "alice@example.com",
            "password_hash": "$2b$12$hashed",
            "account_status": "active",
            "created_at": datetime.now(timezone.utc),
        }
        mock_collection.find_one = AsyncMock(return_value=mock_doc)

        result = await repo.get_by_username("alice")

        assert result is not None
        assert result.username == "alice"

    @pytest.mark.asyncio
    async def test_get_by_email_found(self, repo, mock_collection):
        """get_by_email() returns the record when found."""
        mock_doc = {
            "_id": ObjectId(),
            "player_id": "p1",
            "username": "alice",
            "email": "alice@example.com",
            "password_hash": "$2b$12$hashed",
            "account_status": "active",
            "created_at": datetime.now(timezone.utc),
        }
        mock_collection.find_one = AsyncMock(return_value=mock_doc)

        result = await repo.get_by_email("alice@example.com")

        assert result is not None
        assert result.email == "alice@example.com"

    @pytest.mark.asyncio
    async def test_update_found(self, repo, mock_collection, sample_record):
        """update() returns the updated record when found."""
        mock_doc = {
            "_id": ObjectId(),
            "player_id": "p1",
            "username": "alice",
            "email": "alice@example.com",
            "password_hash": "$2b$12$hashed",
            "display_name": "Alice Updated",
            "account_status": "active",
            "created_at": datetime.now(timezone.utc),
        }
        mock_collection.find_one_and_update = AsyncMock(return_value=mock_doc)

        result = await repo.update("p1", {"display_name": "Alice Updated"})

        assert result is not None
        assert result.display_name == "Alice Updated"
        mock_collection.find_one_and_update.assert_called_once()

    @pytest.mark.asyncio
    async def test_update_not_found(self, repo, mock_collection):
        """update() returns None when player not found."""
        mock_collection.find_one_and_update = AsyncMock(return_value=None)

        result = await repo.update("nonexistent", {"display_name": "X"})

        assert result is None

    @pytest.mark.asyncio
    async def test_delete_found(self, repo, mock_collection):
        """delete() returns True when player found and soft-deleted."""
        mock_collection.update_one = AsyncMock(
            return_value=MagicMock(matched_count=1)
        )

        result = await repo.delete("p1")

        assert result is True
        mock_collection.update_one.assert_called_once_with(
            {"player_id": "p1"}, {"$set": {"account_status": "deleted"}}
        )

    @pytest.mark.asyncio
    async def test_delete_not_found(self, repo, mock_collection):
        """delete() returns False when player not found."""
        mock_collection.update_one = AsyncMock(
            return_value=MagicMock(matched_count=0)
        )

        result = await repo.delete("nonexistent")

        assert result is False

    @pytest.mark.asyncio
    async def test_mark_active(self, repo, mock_collection):
        """mark_active() updates last_active_at."""
        mock_collection.update_one = AsyncMock(
            return_value=MagicMock(matched_count=1)
        )

        await repo.mark_active("p1")

        call_args = mock_collection.update_one.call_args
        assert call_args[0][0] == {"player_id": "p1"}
        assert "$set" in call_args[0][1]
        assert "last_active_at" in call_args[0][1]["$set"]

    @pytest.mark.asyncio
    async def test_increment_match_stats(self, repo, mock_collection):
        """increment_match_stats() increments counters."""
        mock_collection.update_one = AsyncMock(
            return_value=MagicMock(matched_count=1)
        )

        await repo.increment_match_stats("p1", games_played=1, wins=1)

        call_args = mock_collection.update_one.call_args
        assert "$inc" in call_args[0][1]
        assert call_args[0][1]["$inc"]["match_stats.games_played"] == 1
        assert call_args[0][1]["$inc"]["match_stats.wins"] == 1

    @pytest.mark.asyncio
    async def test_ensure_indexes(self, repo, mock_collection):
        """ensure_indexes() creates the expected indexes."""
        mock_collection.create_index = AsyncMock()

        await repo.ensure_indexes()

        # Verify indexes were created (at least player_id, username, email, account_status)
        assert mock_collection.create_index.call_count >= 4
        index_calls = [call[0][0] for call in mock_collection.create_index.call_args_list]
        assert "player_id" in index_calls
        assert "username" in index_calls
        assert "email" in index_calls
        assert "account_status" in index_calls


# ------------------------------------------------------------------
# Singleton tests
# ------------------------------------------------------------------
class TestMongoDBSingleton:
    """Tests for the module-level mongodb_client singleton."""

    def test_singleton_is_mongodb_client(self):
        """mongodb_client is an instance of MongoDBClient."""
        assert isinstance(mongodb_client, MongoDBClient)

    def test_singleton_not_connected_initially(self):
        """The singleton is not connected before connect() is called."""
        assert mongodb_client.is_connected is False
