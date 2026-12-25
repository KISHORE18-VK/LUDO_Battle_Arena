"""Engine error types (pure domain, no HTTP concepts)."""

from __future__ import annotations


class ArenaEngineError(Exception):
    """Base error for rejected engine operations."""

    code = "ENGINE_ERROR"

    def __init__(self, message: str, code: str | None = None, details: dict | None = None) -> None:
        super().__init__(message)
        self.message = message
        if code is not None:
            self.code = code
        self.details = details or {}


class InvalidActionError(ArenaEngineError):
    """The action is not legal in the current authoritative state."""

    code = "INVALID_ACTION"


class UnauthorizedActionError(ArenaEngineError):
    """The actor is not allowed to perform the action."""

    code = "UNAUTHORIZED"


class MatchCompleteError(ArenaEngineError):
    """The match is already complete and frozen."""

    code = "MATCH_COMPLETE"


class StateInvariantError(ArenaEngineError):
    """Internal invariant violation (indicates a bug or corrupted state)."""

    code = "INVARIANT_VIOLATION"


class DiceSourceError(ArenaEngineError):
    """Dice source failed to provide a valid die."""

    code = "DICE_SOURCE_ERROR"
