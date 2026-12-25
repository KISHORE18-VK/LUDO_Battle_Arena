"""Service-layer errors for the matches API.

Engine errors stay pure (``app.game_engine.six_house.errors``); the service maps
them onto these HTTP-aware errors so routers can translate consistently.
"""

from __future__ import annotations

from typing import Any


class MatchServiceError(Exception):
    status_code = 400
    code = "MATCH_ERROR"

    def __init__(self, message: str, *, code: str | None = None, status_code: int | None = None, details: dict[str, Any] | None = None) -> None:
        super().__init__(message)
        self.message = message
        if code is not None:
            self.code = code
        if status_code is not None:
            self.status_code = status_code
        self.details = details or {}


class MatchValidationError(MatchServiceError):
    status_code = 400
    code = "VALIDATION_ERROR"


class MatchForbiddenError(MatchServiceError):
    status_code = 403
    code = "FORBIDDEN"


class MatchNotFoundError(MatchServiceError):
    status_code = 404
    code = "MATCH_NOT_FOUND"


class MatchConflictError(MatchServiceError):
    status_code = 409
    code = "CONFLICT"
