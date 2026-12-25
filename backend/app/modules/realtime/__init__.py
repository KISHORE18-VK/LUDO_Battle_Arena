"""WebSocket realtime layer: authoritative push, presence and resync.

The realtime layer is a thin transport adapter over :class:`MatchService`.
It never decides rules, dice, captures, bonuses, scheduling or winners; every
action is routed through the same idempotent, version-guarded service pipeline
used by the REST API.
"""

from .hub import Connection, RealtimeHub, realtime_hub
from .router import router as realtime_router

__all__ = ["Connection", "RealtimeHub", "realtime_hub", "realtime_router"]
