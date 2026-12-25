"""Board representation for the Ludo game engine.

The board is a domain concept, independent of HTTP and UI frameworks. It
encodes:

* The number of cells on the main track.
* Safe cells (where tokens cannot be captured).
* Each player's starting cell, home column and home triangle.

The exact Ludo variant is not assumed here; all variant-specific values are
passed in through :class:`BoardConfiguration` so the product team can confirm
the rules before any variant is hard-coded.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Final, Set


@dataclass(frozen=True)
class BoardConfiguration:
    """Immutable configuration describing a Ludo board layout."""

    #: Total number of cells on the main (perimeter) track.
    track_length: int = 52
    #: Number of players supported by the board.
    player_count: int = 4
    #: Distance (in cells) from a player's start to their home column entry.
    home_entry_distance: int = 51
    #: Length of each player's home column (cells leading into the home triangle).
    home_column_length: int = 6
    #: Number of tokens each player controls.
    tokens_per_player: int = 4
    #: Cell indices that are safe (tokens on them cannot be captured).
    safe_cells: frozenset[int] = field(default_factory=lambda: frozenset())

    def __post_init__(self) -> None:
        if self.track_length <= 0:
            raise ValueError("track_length must be positive")
        if not (2 <= self.player_count <= 4):
            raise ValueError("player_count must be between 2 and 4")
        if self.tokens_per_player <= 0:
            raise ValueError("tokens_per_player must be positive")


class Board:
    """Immutable view of a Ludo board.

    The board does not hold game state (token positions live in
    :class:`app.game_engine.state.GameState`). It only answers geometric
    questions: where a player starts, which cells are safe, how to advance
    along the track, and where the home column begins.
    """

    def __init__(self, config: BoardConfiguration | None = None) -> None:
        self.config: Final = config or BoardConfiguration()
        self._safe_cells: Final[Set[int]] = set(self.config.safe_cells)

    @property
    def track_length(self) -> int:
        return self.config.track_length

    @property
    def player_count(self) -> int:
        return self.config.player_count

    @property
    def tokens_per_player(self) -> int:
        return self.config.tokens_per_player

    @property
    def safe_cells(self) -> frozenset[int]:
        return frozenset(self._safe_cells)

    def is_safe_cell(self, cell: int) -> bool:
        """Return True if ``cell`` is a safe cell on the main track."""
        return cell in self._safe_cells

    def start_cell(self, player_id: int) -> int:
        """Return the main-track start cell for a player.

        Players are distributed evenly around the track. The default spacing
        is ``track_length // player_count``.
        """
        if not 0 <= player_id < self.config.player_count:
            raise ValueError(f"player_id {player_id} out of range")
        spacing = self.config.track_length // self.config.player_count
        return (player_id * spacing) % self.config.track_length

    def advance(self, cell: int, steps: int) -> int:
        """Advance ``steps`` cells from ``cell`` around the main track.

        Wraps around the track length. Does not handle home-column entry;
        callers use :meth:`home_entry_cell` / :meth:`home_column_cell` for
        that.
        """
        return (cell + steps) % self.config.track_length

    def home_entry_cell(self, player_id: int) -> int:
        """Return the cell immediately before a player's home column.

        By convention this is the cell just before completing a full lap.
        """
        if not 0 <= player_id < self.config.player_count:
            raise ValueError(f"player_id {player_id} out of range")
        return (self.start_cell(player_id) + self.config.home_entry_distance) % self.config.track_length

    def home_column_cell(self, player_id: int, column_index: int) -> int:
        """Return a unique identifier for a home-column cell.

        Home-column cells are identified by negative offsets so they never
        collide with main-track cell indices. ``column_index`` is 0-based from
        the track outwards toward the home triangle.
        """
        if not 0 <= player_id < self.config.player_count:
            raise ValueError(f"player_id {player_id} out of range")
        if not 0 <= column_index < self.config.home_column_length:
            raise ValueError("column_index out of home column range")
        # Encode home column cells as negative ids: -(player_id * column_len + index + 1)
        return -(player_id * self.config.home_column_length + column_index + 1)

    def is_home_column_cell(self, cell: int) -> bool:
        return isinstance(cell, int) and cell < 0

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"Board(track_length={self.config.track_length}, players={self.config.player_count})"
