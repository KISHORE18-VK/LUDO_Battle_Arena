"""MongoDB connection manager.

Handles the application lifecycle for MongoDB connectivity:

* :meth:`connect` — establish the AsyncIOMotorClient and verify with a ping.
* :meth:`disconnect` — gracefully close the client on shutdown.
* :meth:`health_check` — verify the server is reachable (used by /health).

All database access goes through this manager. API route handlers never
instantiate a MongoDB client directly; they receive the database via
dependency injection (:mod:`app.infrastructure.database.connection`).
"""

from __future__ import annotations

import logging
from typing import Optional

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo.errors import PyMongoError, ServerSelectionTimeoutError

from app.core.config import settings

logger = logging.getLogger(__name__)


class MongoDBClient:
    """Manages the MongoDB client lifecycle.

    A single instance is shared across the application. The client is
    created on :meth:`connect` and closed on :meth:`disconnect`.
    """

    def __init__(self) -> None:
        self._client: Optional[AsyncIOMotorClient] = None
        self._database: Optional[AsyncIOMotorDatabase] = None

    # ------------------------------------------------------------------
    # lifecycle
    # ------------------------------------------------------------------
    async def connect(self) -> None:
        """Connect to MongoDB and verify the server is reachable.

        Raises:
            ServerSelectionTimeoutError: If the server cannot be reached.
            PyMongoError: For other MongoDB errors.
        """
        if self._client is not None:
            logger.warning("MongoDB client already connected; skipping connect")
            return

        # Do not include the URI: Atlas credentials are embedded in it.
        logger.info("Connecting to MongoDB (database=%s)", settings.mongodb_database)
        self._client = AsyncIOMotorClient(
            settings.mongodb_url,
            serverSelectionTimeoutMS=5000,
            connectTimeoutMS=5000,
            socketTimeoutMS=5000,
        )
        self._database = self._client[settings.mongodb_database]

        # Verify connectivity with a ping command.
        try:
            await self._client.admin.command("ping")
        except Exception:
            self._client.close()
            self._client = None
            self._database = None
            logger.exception("MongoDB connection check failed")
            raise
        logger.info("MongoDB connected (database=%s)", settings.mongodb_database)

    async def disconnect(self) -> None:
        """Gracefully close the MongoDB client."""
        if self._client is not None:
            logger.info("Disconnecting from MongoDB")
            self._client.close()
            self._client = None
            self._database = None

    async def health_check(self) -> bool:
        """Return True if the MongoDB server responds to a ping.

        Safe to call even when not connected; returns False on any error.
        """
        if self._client is None:
            return False
        try:
            await self._client.admin.command("ping")
            return True
        except Exception as exc:  # noqa: BLE001 - any error means unhealthy
            logger.warning("MongoDB health check failed (%s)", type(exc).__name__)
            return False

    # ------------------------------------------------------------------
    # accessors
    # ------------------------------------------------------------------
    @property
    def client(self) -> Optional[AsyncIOMotorClient]:
        return self._client

    @property
    def database(self) -> Optional[AsyncIOMotorDatabase]:
        return self._database

    @property
    def is_connected(self) -> bool:
        return self._client is not None and self._database is not None


# Module-level singleton. Created at import time; connected via lifespan.
mongodb_client = MongoDBClient()
