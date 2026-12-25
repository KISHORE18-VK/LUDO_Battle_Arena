"""Unit tests for the rules engine."""

from app.game_engine.board import Board, BoardConfiguration
from app.game_engine.movement import Move
from app.game_engine.rules import RulesEngine
from app.game_engine.state import GameState, PlayerState, Token, TokenState


def _state_with_token_on_track(player_id: int, cell: int) -> GameState:
    players = [
        PlayerState(
            player_id=i,
            tokens=[
                Token(
                    player_id=i,
                    index=0,
                    state=TokenState.ON_TRACK,
                    cell=cell if i == player_id else None,
                )
            ],
        )
        for i in range(2)
    ]
    return GameState(players=players, current_player=player_id, dice_value=6)


def test_roll_required_before_move():
    engine = RulesEngine(Board())
    state = GameState(
        players=[
            PlayerState(player_id=0, tokens=[Token(player_id=0, index=0, state=TokenState.IN_BASE)]),
            PlayerState(player_id=1, tokens=[Token(player_id=1, index=0, state=TokenState.IN_BASE)]),
        ],
        current_player=0,
        dice_value=None,
    )
    result = engine.validate(state, Move(player_id=0, token_index=0, steps=6))
    assert result.legal is False
    assert "Dice not rolled" in result.reason


def test_six_required_to_leave_base():
    engine = RulesEngine(Board())
    state = _state_with_token_on_track(0, 0)
    state.players[0].tokens[0].state = TokenState.IN_BASE
    state.dice_value = 5
    result = engine.validate(state, Move(player_id=0, token_index=0, steps=5))
    assert result.legal is False
    assert "six" in result.reason.lower()

    state.dice_value = 6
    result = engine.validate(state, Move(player_id=0, token_index=0, steps=6))
    assert result.legal is True


def test_steps_must_equal_dice_value():
    engine = RulesEngine(Board())
    state = _state_with_token_on_track(0, 1)
    state.players[0].tokens[0].state = TokenState.ON_TRACK
    state.dice_value = 6
    result = engine.validate(state, Move(player_id=0, token_index=0, steps=3))
    assert result.legal is False
