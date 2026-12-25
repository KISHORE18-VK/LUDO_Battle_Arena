"""Game state domain model.

The game state is a plain, immutable data structure. It is deliberately free of
any HTTP, database or UI framework so it can be serialized, persisted, replayed
and unit-tested in isolation.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional


class TokenState:
    """Lifecycle states of a single token."""

    IN_BASE = "in_base"
    ON_TRACK = "on_track"
    IN_HOME_COLUMN = "in_home_column"
    IN_HOME = "in_home"


class Token:
    """A single player token."""

    def __init__(
        self,
        player_id: int,
        index: int,
        state: str = TokenState.IN_BASE,
        cell: Optional[int] = None,
    ) -> None:
        self.player_id = player_id
        self.index = index
        self.state = state
        self.cell = cell

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Token):
            return NotImplemented
        return (
            self.player_id == other.player_id
            and self.index == other.index
            and self.state == other.state
            and self.cell == other.cell
        )

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"Token(p={self.player_id} i={self.index} s={self.state} c={self.cell})"


@dataclass
class PlayerState:
    """The aggregated state of a single player."""

    player_id: int
    tokens: list[Token] = field(default_factory=list)
    home_tokens: int = 0
    finished: bool = False


@dataclass
class GameState:
    """The complete, server-authoritative state of a Ludo game."""

    players: list[PlayerState]
    current_player: int = 0
    dice_value: Optional[int] = None
    pending_six_roll: bool = False
    winner: Optional[int] = None
    move_count: int = 0

    def player(self, player_id: int) -> PlayerState:
        return self.players[player_id]
