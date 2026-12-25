"""FastAPI dependencies for the realtime module."""

from __future__ import annotations

from .hub import RealtimeHub, realtime_hub


def get_realtime_hub() -> RealtimeHub:
    """Return the process-wide realtime hub (overridable in tests)."""
    return realtime_hub
