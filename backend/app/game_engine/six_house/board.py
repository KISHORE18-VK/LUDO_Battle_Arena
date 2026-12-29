"""Authoritative six-house hex-board configuration (full 13-cell sectors).

This module is the single geometry authority for the arena engine.  All
house identities, starts, home entries, private home lanes, safe cells and
route math are derived here from one continuous clockwise track:

* main track length ``N = 78`` cells indexed ``0..77`` clockwise,
* six sectors of ``13`` cells / ``60`` degrees (3 x 6 corridor U-path),
* house ``h`` start ``s_h = 13 * h`` = ``{0, 13, 26, 39, 52, 65}``,
* home-entry cell ``e_h = (s_h + 74) mod 78`` (the track cell beside lane 0),
* private home path ``H_h(0)..H_h(7)``: five corridor home-lane cells
  (``H_h(0)..H_h(4)``), two extra home-path cells (``H_h(5)=*_HOME_EXTRA_1``
  and ``H_h(6)=*_HOME_EXTRA_2``) and the finish at ``H_h(7)``,
* 12 star/start safe cells ``{s_h, s_h + 8}`` = ``{0, 8, 13, 21, ..., 73}``,
* six protected home-safe cells at the designated home entries
  ``e_h = (s_h + 74) mod 78`` = ``{74, 9, 22, 35, 48, 61}``.

Each house route follows the common outer track from its start to its own
home-entry cell, then continues directly into its private lane.  The three
outer-row cells of a house's own corridor after its entry are only skipped by
that house's token when it turns into its lane; every other token traverses
all 78 cells.

Route progress model (continuous home-entry, no extra outer loop)::

    q = 0  .. 74   MAIN_TRACK      cell = (start_h + q) mod 78
    q = 75 .. 81   HOME_LANE       H_h(0)..H_h(4), H_h(5)=HOME_EXTRA_1,
                                   H_h(6)=HOME_EXTRA_2
    q = 82         FINISHED        H_h(7)

From the start cell to the finish is 82 steps and there are 83 route
positions.  A main-track move whose destination passes the home-entry cell
continues directly into the lane (``q = 75 + lane_index``); the two extra
home-path cells are real route positions, so exact dice are required to
finish and overshooting the finish remains illegal.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Optional, Union

BOARD_VERSION = "g2-balanced-78-v2"

TRACK_LENGTH = 78
HOUSE_COUNT = 6
CELLS_PER_SECTOR = 13
#: Existing coloured middle-column home-lane cells (corridor rows 1..5).
HOME_LANE_CORRIDOR_CELLS = 5
#: Additional real home-path cells inserted between H_h(4) and the finish.
HOME_EXTRA_CELL_COUNT = 2
HOME_LANE_EXTRA_COUNT = HOME_EXTRA_CELL_COUNT
#: Total private home-path positions including the finish anchor.
HOME_LANE_LENGTH = HOME_LANE_CORRIDOR_CELLS + HOME_EXTRA_CELL_COUNT + 1  # 8
#: Lane indices occupied by the two extra home-path cells.
HOME_EXTRA_LANE_INDICES = tuple(
    range(HOME_LANE_CORRIDOR_CELLS, HOME_LANE_CORRIDOR_CELLS + HOME_EXTRA_CELL_COUNT)
)  # (5, 6)
TOKENS_PER_TEAM = 4
DEGREES_PER_SECTOR = 60
DEGREES_PER_CELL = 360 / TRACK_LENGTH

#: Outer-row cells of the token's own corridor bypassed when it turns home.
SKIPPED_HOME_STRETCH_CELLS = 3
#: Relative progress value of a house's designated home-entry track cell.
HOME_ENTRY_PROGRESS = TRACK_LENGTH - SKIPPED_HOME_STRETCH_CELLS - 1  # 74
#: Progress value of private lane cell ``H_h(0)``; main track ends at 74.
LANE_PROGRESS_OFFSET = HOME_ENTRY_PROGRESS + 1  # 75
#: Number of physical route positions from the start through the finish.
TOTAL_ROUTE_POSITIONS = LANE_PROGRESS_OFFSET + HOME_LANE_LENGTH  # 83
#: Relative progress value of the finish cell ``H_h(7)``.
FINISH_PROGRESS = TOTAL_ROUTE_POSITIONS - 1  # 82
#: Number of steps from the start cell to the finish cell (exact finish).
STEPS_START_TO_FINISH = FINISH_PROGRESS  # 82
#: Highest rounded (HOME_LANE) progress value before the finish (extra 2).
LAST_LANE_PROGRESS = FINISH_PROGRESS - 1  # 81
#: Safe star cell offset from each house start (fourth box of next col0 lane).
SAFE_STAR_OFFSET = 8


@dataclass(frozen=True)
class HouseDefinition:
    """Immutable description of one permanent house on the board."""

    index: int
    id: str
    name: str
    colour: str
    colour_hex: str
    start_cell: int
    gateway_cell: int  # designated home-entry track cell (legacy field name)
    sector_start_degrees: int
    sector_end_degrees: int

    @property
    def home_entry_cell(self) -> int:
        """Designated track cell that connects directly to the private lane."""
        return self.gateway_cell

    def to_dict(self) -> dict:
        return {
            "index": self.index,
            "id": self.id,
            "name": self.name,
            "colour": self.colour,
            "colour_hex": self.colour_hex,
            "start_cell": self.start_cell,
            "gateway_cell": self.gateway_cell,
            "home_entry_cell": self.home_entry_cell,
            "sector_start_degrees": self.sector_start_degrees,
            "sector_end_degrees": self.sector_end_degrees,
        }


#: Approved house catalogue: natural listed order with adopted P-01 pairing.
HOUSES: tuple[HouseDefinition, ...] = (
    HouseDefinition(0, "VALKYRIE", "Valkyrie", "Red", "#e63946", 0, 74, 0, 60),
    HouseDefinition(1, "DRAKONIS", "Drakonis", "Blue", "#2f6fed", 13, 9, 60, 120),
    HouseDefinition(2, "NORTHWOLF", "Northwolf", "Green", "#2e9e5b", 26, 22, 120, 180),
    HouseDefinition(3, "ELDERGROVE", "Eldergrove", "Yellow", "#e0b414", 39, 35, 180, 240),
    HouseDefinition(4, "ARCANUM", "Arcanum", "Purple", "#8e44ad", 52, 48, 240, 300),
    HouseDefinition(5, "IRONCLAD", "Ironclad", "Orange", "#ef7d1a", 65, 61, 300, 360),
)


class BoardConfigurationError(ValueError):
    """Raised when a board configuration violates the adopted G-2 vector."""


def _expected_safe_cells() -> frozenset[int]:
    safe: set[int] = set()
    for house in HOUSES:
        safe.add(house.start_cell)
        safe.add((house.start_cell + SAFE_STAR_OFFSET) % TRACK_LENGTH)
    return frozenset(safe)


EXPECTED_SAFE_CELLS = _expected_safe_cells()


def _expected_home_safe_cells() -> frozenset[int]:
    return frozenset(house.home_entry_cell for house in HOUSES)


#: Shared protected home-safe track cells, one per house home entry.
EXPECTED_HOME_SAFE_CELLS = _expected_home_safe_cells()
HOME_SAFE_CELLS = EXPECTED_HOME_SAFE_CELLS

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
    home_safe_cells: frozenset[int] = EXPECTED_HOME_SAFE_CELLS
    protected_cells: frozenset[int] = frozenset()

    def __post_init__(self) -> None:
        if self.version != BOARD_VERSION:
            raise BoardConfigurationError(f"Unsupported board version: {self.version!r}")
        if self.house_count != HOUSE_COUNT:
            raise BoardConfigurationError("G-2 requires exactly six permanent houses")
        if self.cells_per_sector != CELLS_PER_SECTOR:
            raise BoardConfigurationError(
                "The six-house board requires 13 main-track cells per sector"
            )
        if self.track_length != self.house_count * self.cells_per_sector:
            raise BoardConfigurationError("track_length must equal house_count * cells_per_sector")
        if self.track_length != TRACK_LENGTH:
            raise BoardConfigurationError("The six-house main track must have 78 cells")
        if self.home_lane_length != HOME_LANE_LENGTH:
            raise BoardConfigurationError(
                "Home paths must have eight route positions (five lane cells, two extra cells and finish)"
            )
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
            expected_gateway = (expected_start + HOME_ENTRY_PROGRESS) % self.track_length
            if house.start_cell != expected_start:
                raise BoardConfigurationError(f"House {house.id} start must be {expected_start}")
            if house.gateway_cell != expected_gateway:
                raise BoardConfigurationError(
                    f"House {house.id} home entry must be {expected_gateway}"
                )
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
                "Safe cells must be exactly each house start and start + 8"
            )
        expected_home_safe = frozenset(
            house.home_entry_cell for house in self.houses
        )
        if self.home_safe_cells != expected_home_safe:
            raise BoardConfigurationError(
                "Home-safe cells must be exactly each house's designated home entry"
            )
        for cell in self.protected_cells:
            if (
                not isinstance(cell, int)
                or isinstance(cell, bool)
                or not 0 <= cell < self.track_length
            ):
                raise BoardConfigurationError(
                    "Protected cells must be main-track cell indices in range"
                )

    # ------------------------------------------------------------------
    # scalar properties
    # ------------------------------------------------------------------
    @property
    def home_entry_progress(self) -> int:
        return self.track_length - SKIPPED_HOME_STRETCH_CELLS - 1

    @property
    def lane_progress_offset(self) -> int:
        return self.home_entry_progress + 1

    @property
    def total_route_positions(self) -> int:
        return self.lane_progress_offset + self.home_lane_length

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
    def home_extra_cell_count(self) -> int:
        return HOME_EXTRA_CELL_COUNT

    @property
    def home_lane_corridor_cells(self) -> int:
        return HOME_LANE_CORRIDOR_CELLS

    @property
    def home_extra_lane_indices(self) -> tuple[int, ...]:
        return HOME_EXTRA_LANE_INDICES

    @property
    def home_extra_lane_index_1(self) -> int:
        return HOME_LANE_CORRIDOR_CELLS

    @property
    def home_extra_lane_index_2(self) -> int:
        return HOME_LANE_CORRIDOR_CELLS + 1

    @property
    def max_players(self) -> int:
        return self.house_count * 2

    @property
    def max_tokens(self) -> int:
        return self.house_count * self.tokens_per_team

    @property
    def degrees_per_cell(self) -> float:
        return 360 / self.track_length

    @property
    def safe_cell_list(self) -> tuple[int, ...]:
        return tuple(sorted(self.safe_cells))

    @property
    def home_safe_cell_list(self) -> tuple[int, ...]:
        return tuple(sorted(self.home_safe_cells))

    @property
    def protected_cell_list(self) -> tuple[int, ...]:
        """All protected main-track cells: stars/starts, home-safe and extra."""
        return tuple(
            sorted(self.safe_cells | self.home_safe_cells | self.protected_cells)
        )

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

    def is_home_safe_cell(self, cell: int) -> bool:
        """True for a house's designated protected home-entry track cell."""
        return cell in self.home_safe_cells

    def is_safe_position(self, position: int, team_id: Optional[Union[str, int]] = None) -> bool:
        """Central protection predicate for main-track positions.

        Star/start safe cells, all six designated home-safe cells and any
        explicitly configured protected cells protect every occupant from
        capture.  ``team_id`` is accepted for ownership-aware callers; these
        shared track protections apply equally to every team.  Foreign private
        home lanes remain inaccessible and are never resolved as track
        positions here.
        """
        _ = team_id
        if not isinstance(position, int) or isinstance(position, bool):
            return False
        return (
            position in self.safe_cells
            or position in self.home_safe_cells
            or position in self.protected_cells
        )

    def is_safe_cell(self, cell: int) -> bool:
        """Compatibility alias for the centralized position safety check."""
        return self.is_safe_position(cell)

    def is_start_cell(self, cell: int) -> bool:
        """True if ``cell`` is a house's starting-position track cell.

        Starting-position cells live on the shared main track (one per house,
        at ``house.start_cell``).  They are distinct from the private starting
        yards (tokens in ``BASE`` state) and from each house's private home
        lane.  Original team ownership never restricts entry to a
        starting-position cell.
        """
        return any(house.start_cell == cell for house in self.houses)

    def is_star_cell(self, cell: int) -> bool:
        """True if ``cell`` is a shared star cell.

        Star cells are the safe cells that are not house starting positions
        (each house's ``start + 8`` cell).  Every team may enter and share a
        star cell, no opponent capture is allowed there, and existing
        occupants never block movement.
        """
        return cell in self.safe_cells and not self.is_start_cell(cell)

    def is_shared_safe_cell(self, cell: int) -> bool:
        """True if ``cell`` is a shared safe cell.

        Shared safe cells are exactly the starting-position track cells
        and the star cells.  All teams may enter and share them, no
        opponent capture is allowed, and existing occupants never block
        movement.  Private base positions, home lanes and finish
        positions are not shared safe cells.
        """
        return self.is_start_cell(cell) or self.is_star_cell(cell)

    # ------------------------------------------------------------------
    # geometry helpers
    # ------------------------------------------------------------------
    def start_cell(self, house: Union[int, str]) -> int:
        return self.house(house).start_cell

    def gateway_cell(self, house: Union[int, str]) -> int:
        return self.house(house).gateway_cell

    def home_entry_cell(self, house: Union[int, str]) -> int:
        return self.house(house).home_entry_cell

    def main_cell(self, house: Union[int, str], progress: int) -> int:
        """Absolute main-track cell for relative route progress ``q``."""
        h = self.house(house)
        if not 0 <= progress <= self.home_entry_progress:
            raise ValueError(
                f"Main-track progress must be in 0..{self.home_entry_progress}"
            )
        return (h.start_cell + progress) % self.track_length

    def main_progress(self, house: Union[int, str], cell: int) -> int:
        """Relative main-track progress that maps to absolute ``cell``."""
        h = self.house(house)
        if not 0 <= cell < self.track_length:
            raise ValueError("Cell must be in 0..track_length-1")
        progress = (cell - h.start_cell) % self.track_length
        if progress > self.home_entry_progress:
            raise ValueError("Cell lies past this house's designated home entry")
        return progress

    def lane_progress(self, lane_index: int) -> int:
        if not 0 <= lane_index < self.home_lane_length:
            raise ValueError("lane_index out of range")
        return self.lane_progress_offset + lane_index

    def lane_index(self, progress: int) -> int:
        if not self.lane_progress_offset <= progress < self.finish_progress:
            raise ValueError("Progress is not a home-lane position")
        return progress - self.lane_progress_offset

    def home_lane_cell_id(self, house: Union[int, str], lane_index: int) -> str:
        """Stable cell identifier for one ordered home-path position.

        Lane indices 0..4 are the existing coloured corridor cells, indices
        5 and 6 are the two inserted extra cells (``*_HOME_EXTRA_1`` and
        ``*_HOME_EXTRA_2``), and index 7 is the finish anchor.
        """
        if not isinstance(lane_index, int) or isinstance(lane_index, bool):
            raise ValueError("lane_index must be an integer")
        if not 0 <= lane_index < self.home_lane_length:
            raise ValueError("lane_index out of range")
        house_def = self.house(house)
        if lane_index < HOME_LANE_CORRIDOR_CELLS:
            return f"{house_def.id}_HOME_LANE_{lane_index}"
        if lane_index == self.finish_lane_index:
            return f"{house_def.id}_HOME_FINISH"
        extra_number = lane_index - HOME_LANE_CORRIDOR_CELLS + 1
        return f"{house_def.id}_HOME_EXTRA_{extra_number}"

    def home_lane_cell_ids(self, house: Union[int, str]) -> tuple[str, ...]:
        """Ordered stable ids H_h(0)..H_h(7) for a house's private path."""
        return tuple(
            self.home_lane_cell_id(house, lane_index)
            for lane_index in range(self.home_lane_length)
        )

    def home_extra_cell_ids(self, house: Union[int, str]) -> tuple[str, str]:
        """Ordered ids of the two inserted extra cells for a house."""
        return (
            self.home_lane_cell_id(house, self.home_extra_lane_index_1),
            self.home_lane_cell_id(house, self.home_extra_lane_index_2),
        )

    def home_path_cell_id_for_progress(
        self, house: Union[int, str], progress: int
    ) -> str:
        """Stable id of any private home-path position (lane, extra or finish)."""
        if not isinstance(progress, int) or isinstance(progress, bool):
            raise ValueError("progress must be an integer")
        if progress == self.finish_progress:
            lane_index = self.finish_lane_index
        else:
            lane_index = self.lane_index(progress)
        return self.home_lane_cell_id(house, lane_index)

    def home_path_cells(self, house: Union[int, str]) -> tuple[dict, ...]:
        """Ordered home-path descriptor rows for geometry/serialization."""
        house_def = self.house(house)
        rows: list[dict] = []
        for lane_index in range(self.home_lane_length):
            is_finish = lane_index == self.finish_lane_index
            is_extra = lane_index in HOME_EXTRA_LANE_INDICES
            rows.append(
                {
                    "cell_id": self.home_lane_cell_id(house_def.id, lane_index),
                    "house_id": house_def.id,
                    "lane_index": lane_index,
                    "progress": self.lane_progress(lane_index),
                    "is_extra": is_extra,
                    "extra_index": (
                        lane_index - HOME_LANE_CORRIDOR_CELLS + 1 if is_extra else None
                    ),
                    "is_finish": is_finish,
                }
            )
        return tuple(rows)

    def is_gateway(self, house: Union[int, str], progress: int) -> bool:
        """Compatibility helper: true when a main-track token is on its entry."""
        return progress == self.home_entry_progress

    def is_home_entry(self, house: Union[int, str], progress: int) -> bool:
        """True when a main-track token is on its designated home-entry cell."""
        return self.main_cell(house, progress) == self.home_entry_cell(house)

    def balanced_house_indices(self, team_count: int) -> tuple[int, ...]:
        """Return the balanced default active-house subset for 2..6 teams."""
        if team_count not in BALANCED_ACTIVE_HOUSES:
            raise ValueError("Active team count must be between 2 and 6")
        return BALANCED_ACTIVE_HOUSES[team_count]

    def all_sector_cells(self) -> tuple[int, ...]:
        """All 78 main-track cells remain present regardless of active teams."""
        return tuple(range(self.track_length))

    def to_dict(self) -> dict:
        return {
            "version": self.version,
            "track_length": self.track_length,
            "house_count": self.house_count,
            "cells_per_sector": self.cells_per_sector,
            "degrees_per_cell": self.degrees_per_cell,
            "home_lane_length": self.home_lane_length,
            "home_lane_corridor_cells": HOME_LANE_CORRIDOR_CELLS,
            "home_extra_cell_count": HOME_EXTRA_CELL_COUNT,
            "home_extra_lane_indices": list(HOME_EXTRA_LANE_INDICES),
            "tokens_per_team": self.tokens_per_team,
            "home_entry_progress": self.home_entry_progress,
            "lane_progress_offset": self.lane_progress_offset,
            "total_route_positions": self.total_route_positions,
            "finish_progress": self.finish_progress,
            "steps_start_to_finish": self.steps_start_to_finish,
            "safe_star_offset": SAFE_STAR_OFFSET,
            "houses": [h.to_dict() for h in self.houses],
            "home_lane_cell_ids": {
                h.id: list(self.home_lane_cell_ids(h.id)) for h in self.houses
            },
            "home_extra_cell_ids": {
                h.id: list(self.home_extra_cell_ids(h.id)) for h in self.houses
            },
            "home_path_cells": {
                h.id: [dict(row) for row in self.home_path_cells(h.id)]
                for h in self.houses
            },
            "safe_cells": sorted(self.safe_cells),
            "home_safe_cells": sorted(self.home_safe_cells),
            "protected_cells": sorted(self.protected_cells),
            "protected_cell_list": list(self.protected_cell_list),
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
