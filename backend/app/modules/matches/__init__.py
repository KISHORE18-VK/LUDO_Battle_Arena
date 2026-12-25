"""Matches module: persistence, service and REST API for the six-house game."""

from .errors import (
    MatchConflictError,
    MatchForbiddenError,
    MatchNotFoundError,
    MatchServiceError,
    MatchValidationError,
)
from .repository import (
    InMemoryMatchRepository,
    MatchRepository,
    MongoMatchRepository,
)
from .service import MatchService

__all__ = [
    "InMemoryMatchRepository",
    "MatchConflictError",
    "MatchForbiddenError",
    "MatchNotFoundError",
    "MatchRepository",
    "MatchService",
    "MatchServiceError",
    "MatchValidationError",
    "MongoMatchRepository",
]
