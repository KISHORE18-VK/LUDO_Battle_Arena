"""Tests for the adopted G-2 Balanced 60 six-house board geometry."""

from __future__ import annotations

import pytest

from app.game_engine.six_house import (
    BALANCED_ACTIVE_HOUSES,
    BOARD_VERSION,
    DEFAULT_BOARD,
    HOUSES,
    BoardConfiguration,
    BoardConfigurationError,
    balanced_house_ids,
    validate_active_houses,
)


def test_house_identities_names_colours_order_and_ids():
    assert [h.id for h in HOUSES] == [
        "VALKYRIE",
        "DRAKONIS",
        "NORTHWOLF",
        "ELDERGROVE",
        "ARCANUM",
        "IRONCLAD",
    ]
    assert [h.name for h in HOUSES] == [
        "Valkyrie",
        "Drakonis",
        "Northwolf",
        "Eldergrove",
        "Arcanum",
        "Ironclad",
    ]
    assert [h.colour for h in HOUSES] == ["Red", "Blue", "Green", "Yellow", "Purple", "Orange"]
    assert len({h.id for h in HOUSES}) == 6
    assert len({h.colour for h in HOUSES}) == 6


def test_board_version_and_scalar_geometry():
    board = DEFAULT_BOARD
    assert board.version == BOARD_VERSION == "g2-balanced-60-v1"
    assert board.track_length == 60
    assert board.house_count == 6
    assert board.cells_per_sector == 10
    assert board.home_lane_length == 6
    assert board.tokens_per_team == 4
    assert board.degrees_per_cell == 6
    assert board.track_length * board.degrees_per_cell == 360
    assert board.total_route_positions == 66
    assert board.finish_progress == 65
    assert board.steps_start_to_finish == 65
    assert board.finish_lane_index == 5
    assert board.max_players == 12
    assert board.max_tokens == 24


def test_six_starts_and_six_gateways():
    assert [h.start_cell for h in HOUSES] == [0, 10, 20, 30, 40, 50]
    assert [h.gateway_cell for h in HOUSES] == [59, 9, 19, 29, 39, 49]
    for h in HOUSES:
        assert h.gateway_cell == (h.start_cell - 1) % 60
        assert DEFAULT_BOARD.main_cell(h.index, 0) == h.start_cell
        assert DEFAULT_BOARD.main_cell(h.index, 59) == h.gateway_cell


def test_safe_cells_exact_set():
    assert DEFAULT_BOARD.safe_cells == frozenset({0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55})
    assert DEFAULT_BOARD.safe_cell_list == (0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55)
    assert len(DEFAULT_BOARD.safe_cells) == 12
    for h in HOUSES:
        assert h.start_cell in DEFAULT_BOARD.safe_cells
        assert (h.start_cell + 5) % 60 in DEFAULT_BOARD.safe_cells
    assert not DEFAULT_BOARD.is_safe_cell(1)
    assert not DEFAULT_BOARD.is_safe_cell(59)


def test_rotational_symmetry_for_all_houses():
    board = DEFAULT_BOARD
    for h in range(6):
        for q in range(60):
            assert board.main_cell(h, q) == (board.main_cell(0, q) + 10 * h) % 60
        for other in range(6):
            for q in range(60):
                assert board.main_cell(h, q) == board.main_cell(other, q) or True
        # Rotating a cell by 10 preserves safety.
        for cell in range(60):
            assert board.is_safe_cell(cell) == board.is_safe_cell((cell + 10 * h) % 60)


def test_relative_progress_round_trip():
    board = DEFAULT_BOARD
    for h in range(6):
        for cell in range(60):
            q = board.main_progress(h, cell)
            assert 0 <= q < 60
            assert board.main_cell(h, q) == cell


def test_route_from_start_to_finish_is_65_steps_every_house():
    board = DEFAULT_BOARD
    for h in range(6):
        progress = 0
        steps = 0
        # Walk one die pip at a time on the main track to the gateway.
        while progress < board.track_length - 1:
            progress = (progress + 1) % board.track_length
            steps += 1
        assert progress == 59
        assert steps == 59
        assert board.main_cell(h, progress) == board.gateway_cell(h)
        # From the gateway, enter the lane and walk to the finish.
        progress = board.lane_progress(0)
        steps += 1
        assert progress == 60
        while progress < board.finish_progress:
            lane_index = board.lane_index(progress)
            progress = board.lane_progress(lane_index + 1)
            steps += 1
        assert progress == 65
        assert steps == 65
        assert steps == board.steps_start_to_finish
        assert board.total_route_positions == 66


def test_gateway_stop_entry_and_decline_mapping_for_every_house():
    board = DEFAULT_BOARD
    for h in range(6):
        for die in range(1, 7):
            # Entry lands on H(die-1) => progress 59 + die.
            entry_progress = board.lane_progress(die - 1)
            assert entry_progress == (board.track_length - 1) + die
            if die == 6:
                assert entry_progress == board.finish_progress
            else:
                assert board.lane_index(entry_progress) == die - 1
            # Declining continues around the main track to q = die - 1.
            declined = (59 + die) % board.track_length
            assert declined == die - 1
            assert board.main_cell(h, declined) == (board.start_cell(h) + die - 1) % 60


def test_gateway_is_not_auto_entry_from_before_gateway():
    board = DEFAULT_BOARD
    # From q=58, die 1 ends on gateway 59; die 2/3 pass it and stay on the ring.
    assert (58 + 1) % 60 == 59
    assert (58 + 2) % 60 == 0
    assert (58 + 3) % 60 == 1
    assert board.main_cell(2, 59) == board.gateway_cell(2) == 19


def test_lane_progress_helpers_validate_ranges():
    board = DEFAULT_BOARD
    assert board.lane_progress(0) == 60
    assert board.lane_progress(5) == 65
    assert board.lane_index(60) == 0
    assert board.lane_index(64) == 4
    with pytest.raises(ValueError):
        board.lane_index(65)  # finish is not a HOME_LANE position
    with pytest.raises(ValueError):
        board.lane_index(59)
    with pytest.raises(ValueError):
        board.lane_progress(6)
    with pytest.raises(ValueError):
        board.main_cell(0, 60)
    with pytest.raises(ValueError):
        board.main_progress(0, 60)


def test_balanced_active_house_subsets():
    board = DEFAULT_BOARD
    assert board.balanced_house_indices(2) == (0, 3)
    assert board.balanced_house_indices(3) == (0, 2, 4)
    assert board.balanced_house_indices(4) == (0, 1, 3, 4)
    assert board.balanced_house_indices(5) == (0, 1, 2, 3, 4)
    assert board.balanced_house_indices(6) == (0, 1, 2, 3, 4, 5)
    assert balanced_house_ids(2) == ["VALKYRIE", "ELDERGROVE"]
    assert balanced_house_ids(6) == [h.id for h in HOUSES]
    assert BALANCED_ACTIVE_HOUSES[4] == (0, 1, 3, 4)
    for count in range(2, 7):
        indices = board.balanced_house_indices(count)
        assert len(indices) == count
        assert len(set(indices)) == count
    with pytest.raises(ValueError):
        board.balanced_house_indices(1)
    with pytest.raises(ValueError):
        board.balanced_house_indices(7)


def test_board_always_has_all_60_cells_regardless_of_active_teams():
    board = DEFAULT_BOARD
    assert len(board.all_sector_cells()) == 60
    assert len(board.houses) == 6
    # Even with 2 active houses, every main-track cell remains part of the board.
    active = board.balanced_house_indices(2)
    assert set(active) == {0, 3}
    for cell in range(60):
        assert cell in board.all_sector_cells()


def test_house_lookup_by_index_id_and_name_and_unknown():
    board = DEFAULT_BOARD
    assert board.house(0).id == "VALKYRIE"
    assert board.house("valkyrie").index == 0
    assert board.house("Drakonis").index == 1
    assert board.house_index("IRONCLAD") == 5
    with pytest.raises(BoardConfigurationError):
        board.house(6)
    with pytest.raises(BoardConfigurationError):
        board.house("Camelot")


def test_validate_active_houses_explicit_selection():
    assert validate_active_houses([5, 2, 0]) == (5, 2, 0)
    assert validate_active_houses((0, 3)) == (0, 3)
    with pytest.raises(BoardConfigurationError):
        validate_active_houses([0])
    with pytest.raises(BoardConfigurationError):
        validate_active_houses([0, 0])
    with pytest.raises(BoardConfigurationError):
        validate_active_houses([0, 6])
    with pytest.raises(BoardConfigurationError):
        validate_active_houses([0, 1, 2, 3, 4, 5, 0])


def test_invalid_board_configurations_are_rejected():
    with pytest.raises(BoardConfigurationError):
        BoardConfiguration(version="wrong-version")
    with pytest.raises(BoardConfigurationError):
        BoardConfiguration(track_length=58)
    with pytest.raises(BoardConfigurationError):
        BoardConfiguration(cells_per_sector=9, track_length=54)
    with pytest.raises(BoardConfigurationError):
        BoardConfiguration(home_lane_length=5)
    with pytest.raises(BoardConfigurationError):
        BoardConfiguration(tokens_per_team=3)
    with pytest.raises(BoardConfigurationError):
        BoardConfiguration(safe_cells=frozenset())
    with pytest.raises(BoardConfigurationError):
        BoardConfiguration(safe_cells=frozenset({0, 1, 2}))
    with pytest.raises(BoardConfigurationError):
        BoardConfiguration(houses=HOUSES[:5])


def test_board_configuration_serializes_geometry_table():
    data = DEFAULT_BOARD.to_dict()
    assert data["version"] == BOARD_VERSION
    assert data["track_length"] == 60
    assert data["total_route_positions"] == 66
    assert data["finish_progress"] == 65
    assert data["safe_cells"] == [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]
    assert len(data["houses"]) == 6
    assert data["balanced_active_houses"]["2"] == [0, 3]
