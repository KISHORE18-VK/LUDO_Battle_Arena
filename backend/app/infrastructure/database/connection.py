"""Database dependency injection.

Provides FastAPI dependencies that inject the MongoDB database instance
into route handlers. Route handlers never instantiate a MongoDB client
directly; they use :func:`get_database` instead.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.infrastructure.database.client import mongodb_client


async def get_database() -> AsyncIOMotorDatabase:
    """Return the connected MongoDB database.

    Raises HTTP 503 if the database is not connected (e.g. before startup
    completes or after shutdown).
    """
    if mongodb_client.database is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database not connected",
        )
    return mongodb_client.database


# Typed dependency for use in route signatures:
# def my_route(db: Annotated[AsyncIOMotorDatabase, Depends(get_database)]):
DatabaseDep = Annotated[AsyncIOMotorDatabase, Depends(get_database)]


def is_database_connected() -> bool:
    """Return True if the MongoDB client is connected."""
    return mongodb_client.is_connected
