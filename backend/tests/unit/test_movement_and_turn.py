"""Unit tests for movement and turn management."""

from app.game_engine.board import Board, BoardConfiguration
from app.game_engine.dice import Dice
from app.game_engine.movement import Move, MovementEngine
from app.game_engine.state import GameState, PlayerState, Token, TokenState
from app.game_engine.turn_manager import TurnManager


def _default_state() -> GameState:
    board = Board(BoardConfiguration(tokens_per_player=1))
    players = [
        PlayerState(
            player_id=i,
            tokens=[Token(player_id=i, index=0, state=TokenState.IN_BASE)],
        )
        for i in range(2)
    ]
    return GameState(players=players, current_player=0)


def test_turn_manager_roll_dice():
    state = _default_state()
    tm = TurnManager(Dice(seed=7))
    outcome = tm.roll_dice(state, 0)
    assert outcome.roll is not None
    assert 1 <= outcome.roll.value <= 6
    assert outcome.new_state.dice_value == outcome.roll.value


def test_turn_manager_rejects_wrong_player():
    state = _default_state()
    tm = TurnManager(Dice(seed=7))
    outcome = tm.roll_dice(state, 1)
    assert outcome.roll is None
    assert outcome.new_state.dice_value is None


def test_movement_engine_leaves_base_on_six():
    state = _default_state()
    board = Board()
    engine = MovementEngine(board)
    move = Move(player_id=0, token_index=0, steps=6)
    result = engine.move_token(state, 0, 0, 6)
    token = result.new_state.players[0].tokens[0]
    assert token.state == TokenState.ON_TRACK
    assert token.cell == board.start_cell(0)


def test_turn_passes_after_non_six_roll():
    state = _default_state()
    tm = TurnManager(Dice(seed=1))  # seed 1 -> first roll deterministic
    # Force a non-six by checking; we just verify next_turn advances player.
    next_state = tm.next_turn(state)
    assert next_state.current_player == 1
    assert next_state.dice_value is None
