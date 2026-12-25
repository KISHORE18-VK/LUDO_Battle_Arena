"""API router assembly.

Version-1 API routes are mounted here. Individual module routers are included
as their implementations are completed.
"""

from fastapi import APIRouter

from app.modules.authentication.router import router as auth_router
from app.modules.players.router import router as players_router
from app.modules.matches.router import router as matches_router
from app.modules.matchmaking.router import router as matchmaking_router
from app.modules.games.router import router as games_router
from app.modules.realtime.router import router as realtime_router

api_router = APIRouter()

# Module routers:
api_router.include_router(auth_router, prefix="/auth", tags=["authentication"])
api_router.include_router(players_router, tags=["players"])
api_router.include_router(matches_router, prefix="/matches", tags=["matches"])
api_router.include_router(matchmaking_router, prefix="/matchmaking", tags=["matchmaking"])
api_router.include_router(games_router, prefix="/game", tags=["game"])
api_router.include_router(realtime_router, prefix="/ws", tags=["realtime"])
