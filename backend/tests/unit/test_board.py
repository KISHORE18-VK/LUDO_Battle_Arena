"""Unit tests for the board domain component."""

import pytest

from app.game_engine.board import Board, BoardConfiguration


def test_default_board_configuration():
    config = BoardConfiguration()
    assert config.track_length == 52
    assert config.player_count == 4
    assert config.tokens_per_player == 4


def test_board_start_cells_are_distributed():
    board = Board()
    starts = [board.start_cell(i) for i in range(4)]
    assert len(set(starts)) == 4  # distinct start cells


def test_is_safe_cell():
    config = BoardConfiguration(safe_cells=frozenset({1, 2, 3}))
    board = Board(config)
    assert board.is_safe_cell(1) is True
    assert board.is_safe_cell(10) is False


def test_advance_wraps_around_track():
    board = Board(BoardConfiguration(track_length=52))
    assert board.advance(50, 4) == 2  # wrap around


def test_invalid_player_id_raises():
    board = Board()
    with pytest.raises(ValueError):
        board.start_cell(4)
