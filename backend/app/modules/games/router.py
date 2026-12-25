"""Read-only board catalogue endpoints (single source of truth: DEFAULT_BOARD)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter

from app.game_engine.six_house import DEFAULT_BOARD

router = APIRouter()


@router.get("/board")
async def get_board() -> dict[str, Any]:
    """Return the immutable adopted G-2 Balanced 60 board configuration."""
    return {"board": DEFAULT_BOARD.to_dict()}
