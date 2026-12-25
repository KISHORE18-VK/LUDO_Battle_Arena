"""Authoritative G-2 "Balanced 60" six-house board configuration.

This module is the single geometry authority for the arena engine.  All
house identities, starts, gateways, private home lanes, safe cells and route
math are derived here from the adopted G-2 vector:

* main track length ``N = 60`` cells indexed ``0..59`` clockwise,
* six sectors of ``10`` cells / ``60`` degrees, each cell ``6`` degrees,
* house ``h`` start ``s_h = 10 * h``, gateway ``g_h = (s_h - 1) mod 60``,
* private home lane ``H_h(0)..H_h(5)`` with ``H_h(5)`` the finish cell,
* 12 safe cells ``{s_h, s_h + 5}`` = ``{0, 5, 10, ..., 55}``.

Route progress model (gateway-stop semantics)::

    q = 0 .. 59    MAIN_TRACK      cell = (start_h + q) mod 60
    q = 60 .. 64   HOME_LANE       H_h(0) .. H_h(4)
    q = 65         FINISHED        H_h(5)

From the start cell to the finish is 65 steps and there are 66 route
positions.  A token standing on its own gateway (``q = 59``) at the start of
a move may either enter the lane (``q = 60 + dice - 1``) or continue on the
main track (``q = dice - 1``).  Entry is therefore optional and decided by
the player, and exact dice are required to finish.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Union

BOARD_VERSION = "g2-balanced-60-v1"

TRACK_LENGTH = 60
HOUSE_COUNT = 6
CELLS_PER_SECTOR = 10
HOME_LANE_LENGTH = 6
TOKENS_PER_TEAM = 4
DEGREES_PER_SECTOR = 60
DEGREES_PER_CELL = 6

#: Number of physical route positions from the start through the finish.
TOTAL_ROUTE_POSITIONS = TRACK_LENGTH + HOME_LANE_LENGTH  # 66
#: Relative progress value of the finish cell ``H_h(5)``.
FINISH_PROGRESS = TOTAL_ROUTE_POSITIONS - 1  # 65
#: Number of steps from the start cell to the finish cell (exact finish).
STEPS_START_TO_FINISH = FINISH_PROGRESS  # 65
#: Highest rounded (HOME_LANE) progress value before the finish.
LAST_LANE_PROGRESS = FINISH_PROGRESS - 1  # 64


@dataclass(frozen=True)
class HouseDefinition:
    """Immutable description of one permanent house on the board."""

    index: int
    id: str
    name: str
    colour: str
    colour_hex: str
    start_cell: int
    gateway_cell: int
    sector_start_degrees: int
    sector_end_degrees: int

    def to_dict(self) -> dict:
        return {
            "index": self.index,
            "id": self.id,
            "name": self.name,
            "colour": self.colour,
            "colour_hex": self.colour_hex,
            "start_cell": self.start_cell,
            "gateway_cell": self.gateway_cell,
            "sector_start_degrees": self.sector_start_degrees,
            "sector_end_degrees": self.sector_end_degrees,
        }


#: Approved house catalogue: natural listed order with adopted P-01 pairing.
HOUSES: tuple[HouseDefinition, ...] = (
    HouseDefinition(0, "VALKYRIE", "Valkyrie", "Red", "#e63946", 0, 59, 0, 60),
    HouseDefinition(1, "DRAKONIS", "Drakonis", "Blue", "#2f6fed", 10, 9, 60, 120),
    HouseDefinition(2, "NORTHWOLF", "Northwolf", "Green", "#2e9e5b", 20, 19, 120, 180),
    HouseDefinition(3, "ELDERGROVE", "Eldergrove", "Yellow", "#e0b414", 30, 29, 180, 240),
    HouseDefinition(4, "ARCANUM", "Arcanum", "Purple", "#8e44ad", 40, 39, 240, 300),
    HouseDefinition(5, "IRONCLAD", "Ironclad", "Orange", "#ef7d1a", 50, 49, 300, 360),
)


class BoardConfigurationError(ValueError):
    """Raised when a board configuration violates the adopted G-2 vector."""


def _expected_safe_cells() -> frozenset[int]:
    safe: set[int] = set()
    for house in HOUSES:
        safe.add(house.start_cell)
        safe.add((house.start_cell + 5) % TRACK_LENGTH)
    return frozenset(safe)


EXPECTED_SAFE_CELLS = _expected_safe_cells()

#: Balanced default active-house subsets for 2..6 active teams (H-1).
BALANCED_ACTIVE_HOUSES: dict[int, tuple[int, ...]] = {
    2: (0, 3),
    3: (0, 2, 4),
    4: (0, 1, 3, 4),
    5: (0, 1, 2, 3, 4),
    6: (0, 1, 2, 3, 4, 5),
}


@dataclass(frozen=True)
class BoardConfiguration:
    """Immutable, versioned G-2 board geometry.

    Every field is validated in :meth:`__post_init__`, so an instance can
    never describe an inconsistent board.  The configuration never depends
    on the number of active teams: the board is always the permanent
    six-house board.
    """

    version: str = BOARD_VERSION
    track_length: int = TRACK_LENGTH
    house_count: int = HOUSE_COUNT
    cells_per_sector: int = CELLS_PER_SECTOR
    home_lane_length: int = HOME_LANE_LENGTH
    tokens_per_team: int = TOKENS_PER_TEAM
    houses: tuple[HouseDefinition, ...] = HOUSES
    safe_cells: frozenset[int] = EXPECTED_SAFE_CELLS

    def __post_init__(self) -> None:
        if self.version != BOARD_VERSION:
            raise BoardConfigurationError(f"Unsupported board version: {self.version!r}")
        if self.house_count != HOUSE_COUNT:
            raise BoardConfigurationError("G-2 requires exactly six permanent houses")
        if self.cells_per_sector != CELLS_PER_SECTOR:
            raise BoardConfigurationError("G-2 requires ten main-track cells per sector")
        if self.track_length != self.house_count * self.cells_per_sector:
            raise BoardConfigurationError("track_length must equal house_count * cells_per_sector")
        if self.track_length != TRACK_LENGTH:
            raise BoardConfigurationError("G-2 main track must have 60 cells")
        if self.home_lane_length != HOME_LANE_LENGTH:
            raise BoardConfigurationError("G-2 home lanes must have six cells")
        if self.tokens_per_team != TOKENS_PER_TEAM:
            raise BoardConfigurationError("Each team must own exactly four shared tokens")
        if len(self.houses) != HOUSE_COUNT:
            raise BoardConfigurationError("houses must contain six definitions")

        seen_ids: set[str] = set()
        for position, house in enumerate(self.houses):
            if house.index != position:
                raise BoardConfigurationError("House indices must be contiguous 0..5")
            if house.id in seen_ids:
                raise BoardConfigurationError(f"Duplicate house id: {house.id}")
            seen_ids.add(house.id)
            expected_start = (position * self.cells_per_sector) % self.track_length
            expected_gateway = (expected_start - 1) % self.track_length
            if house.start_cell != expected_start:
                raise BoardConfigurationError(f"House {house.id} start must be {expected_start}")
            if house.gateway_cell != expected_gateway:
                raise BoardConfigurationError(f"House {house.id} gateway must be {expected_gateway}")
            sector_start = position * DEGREES_PER_SECTOR
            if (house.sector_start_degrees, house.sector_end_degrees) != (
                sector_start,
                sector_start + DEGREES_PER_SECTOR,
            ):
                raise BoardConfigurationError(f"House {house.id} sector angles are invalid")
            if not house.id or not house.name or not house.colour:
                raise BoardConfigurationError("House id, name and colour are required")
        if len(seen_ids) != HOUSE_COUNT:
            raise BoardConfigurationError("House ids must be unique")
        if self.safe_cells != EXPECTED_SAFE_CELLS:
            raise BoardConfigurationError(
                "G-2 safe cells must be exactly {0, 5, 10, 15, ..., 55}"
            )

    # ------------------------------------------------------------------
    # scalar properties
    # ------------------------------------------------------------------
    @property
    def total_route_positions(self) -> int:
        return self.track_length + self.home_lane_length

    @property
    def finish_progress(self) -> int:
        return self.total_route_positions - 1

    @property
    def steps_start_to_finish(self) -> int:
        return self.finish_progress

    @property
    def last_lane_progress(self) -> int:
        return self.finish_progress - 1

    @property
    def finish_lane_index(self) -> int:
        return self.home_lane_length - 1

    @property
    def max_players(self) -> int:
        return self.house_count * 2

    @property
    def max_tokens(self) -> int:
        return self.house_count * self.tokens_per_team

    @property
    def degrees_per_cell(self) -> int:
        return 360 // self.track_length

    @property
    def safe_cell_list(self) -> tuple[int, ...]:
        return tuple(sorted(self.safe_cells))

    @property
    def house_ids(self) -> tuple[str, ...]:
        return tuple(h.id for h in self.houses)

    # ------------------------------------------------------------------
    # lookups
    # ------------------------------------------------------------------
    def house(self, ref: Union[int, str]) -> HouseDefinition:
        """Resolve a house by index, stable id or display name."""
        if isinstance(ref, bool):
            raise BoardConfigurationError(f"Invalid house reference: {ref!r}")
        if isinstance(ref, int):
            if 0 <= ref < len(self.houses):
                return self.houses[ref]
            raise BoardConfigurationError(f"House index out of range: {ref}")
        if isinstance(ref, str):
            needle = ref.strip().lower()
            for house in self.houses:
                if house.id.lower() == needle or house.name.lower() == needle:
                    return house
            raise BoardConfigurationError(f"Unknown house: {ref!r}")
        raise BoardConfigurationError(f"Invalid house reference: {ref!r}")

    def house_index(self, ref: Union[int, str]) -> int:
        return self.house(ref).index

    def is_safe_cell(self, cell: int) -> bool:
        return cell in self.safe_cells

    # ------------------------------------------------------------------
    # geometry helpers
    # ------------------------------------------------------------------
    def start_cell(self, house: Union[int, str]) -> int:
        return self.house(house).start_cell

    def gateway_cell(self, house: Union[int, str]) -> int:
        return self.house(house).gateway_cell

    def main_cell(self, house: Union[int, str], progress: int) -> int:
        """Absolute main-track cell for relative main-track progress ``q``."""
        h = self.house(house)
        if not 0 <= progress < self.track_length:
            raise ValueError("Main-track progress must be in 0..track_length-1")
        return (h.start_cell + progress) % self.track_length

    def main_progress(self, house: Union[int, str], cell: int) -> int:
        """Relative main-track progress that maps to absolute ``cell``."""
        h = self.house(house)
        if not 0 <= cell < self.track_length:
            raise ValueError("Cell must be in 0..track_length-1")
        return (cell - h.start_cell) % self.track_length

    def lane_progress(self, lane_index: int) -> int:
        if not 0 <= lane_index < self.home_lane_length:
            raise ValueError("lane_index out of range")
        return self.track_length + lane_index

    def lane_index(self, progress: int) -> int:
        if not self.track_length <= progress < self.finish_progress:
            raise ValueError("Progress is not a home-lane position")
        return progress - self.track_length

    def is_gateway(self, house: Union[int, str], progress: int) -> bool:
        return progress == self.track_length - 1

    def balanced_house_indices(self, team_count: int) -> tuple[int, ...]:
        """Return the balanced default active-house subset for 2..6 teams."""
        if team_count not in BALANCED_ACTIVE_HOUSES:
            raise ValueError("Active team count must be between 2 and 6")
        return BALANCED_ACTIVE_HOUSES[team_count]

    def all_sector_cells(self) -> tuple[int, ...]:
        """All 60 main-track cells remain present regardless of active teams."""
        return tuple(range(self.track_length))

    def to_dict(self) -> dict:
        return {
            "version": self.version,
            "track_length": self.track_length,
            "house_count": self.house_count,
            "cells_per_sector": self.cells_per_sector,
            "degrees_per_cell": self.degrees_per_cell,
            "home_lane_length": self.home_lane_length,
            "tokens_per_team": self.tokens_per_team,
            "total_route_positions": self.total_route_positions,
            "finish_progress": self.finish_progress,
            "steps_start_to_finish": self.steps_start_to_finish,
            "houses": [h.to_dict() for h in self.houses],
            "safe_cells": sorted(self.safe_cells),
            "balanced_active_houses": {
                str(k): list(v) for k, v in BALANCED_ACTIVE_HOUSES.items()
            },
        }


#: Process-wide immutable board instance.
DEFAULT_BOARD = BoardConfiguration()


def balanced_house_ids(team_count: int, board: BoardConfiguration = DEFAULT_BOARD) -> list[str]:
    """Convenience helper returning stable house ids for a balanced subset."""
    return [board.houses[i].id for i in board.balanced_house_indices(team_count)]


def validate_active_houses(house_indices: Iterable[int]) -> tuple[int, ...]:
    """Validate an explicit active-house selection (order preserved)."""
    indices = tuple(house_indices)
    if not 2 <= len(indices) <= 6:
        raise BoardConfigurationError("Between 2 and 6 active houses are required")
    if len(set(indices)) != len(indices):
        raise BoardConfigurationError("Active houses must be distinct")
    if any(not isinstance(i, int) or isinstance(i, bool) or not 0 <= i < 6 for i in indices):
        raise BoardConfigurationError("Active house indices must be in 0..5")
    return indices
