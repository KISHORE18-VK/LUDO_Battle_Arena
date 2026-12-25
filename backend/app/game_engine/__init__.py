"""Game engine package.

The engine is domain-only: board, dice, movement, rules, turn management and
state. It has no dependencies on HTTP, databases or UI frameworks, making it
fully unit-testable and replayable.
"""

from app.game_engine.board import Board, BoardConfiguration
from app.game_engine.dice import Dice, DiceRoll
from app.game_engine.movement import Move, MoveResult, MovementEngine
from app.game_engine.rules import MoveValidation, RulesEngine
from app.game_engine.state import GameState, PlayerState, Token, TokenState
from app.game_engine.turn_manager import TurnManager, TurnOutcome

__all__ = [
    "Board",
    "BoardConfiguration",
    "Dice",
    "DiceRoll",
    "GameState",
    "Move",
    "MoveResult",
    "MoveValidation",
    "MovementEngine",
    "PlayerState",
    "RulesEngine",
    "Token",
    "TokenState",
    "TurnManager",
    "TurnOutcome",
]
