"""Move validation rules.

The rules engine decides whether a proposed move is legal given the current
game state. It is the single place where variant-specific rules (captures,
safe cells, six-to-leave-base, exact-entry, etc.) are enforced.

Rules that require product confirmation are documented in
``docs/game-design/rules-pending-confirmation.md``.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final

from app.game_engine.board import Board
from app.game_engine.movement import Move
from app.game_engine.state import (
    GameState,
    TokenState,
)


@dataclass(frozen=True)
class MoveValidation:
    """Result of validating a move."""

    legal: bool
    reason: str = ""


class RulesEngine:
    """Validates moves against the Ludo ruleset."""

    def __init__(self, board: Board) -> None:
        self.board: Final = board

    def validate(self, state: GameState, move: Move) -> MoveValidation:
        """Return whether ``move`` is legal in ``state`` and why not."""
        if state.winner is not None:
            return MoveValidation(False, "Game already won")

        if not 0 <= move.player_id < len(state.players):
            return MoveValidation(False, "Invalid player")

        if move.player_id != state.current_player:
            return MoveValidation(False, "Not this player's turn")

        if state.dice_value is None:
            return MoveValidation(False, "Dice not rolled this turn")

        player_state = state.players[move.player_id]
        if not 0 <= move.token_index < len(player_state.tokens):
            return MoveValidation(False, "Invalid token")

        token = player_state.tokens[move.token_index]

        if move.steps != state.dice_value:
            return MoveValidation(False, "Steps must equal dice value")

        if token.state == TokenState.IN_HOME:
            return MoveValidation(False, "Token already home")

        if token.state == TokenState.IN_BASE:
            if not state.dice_value == 6:
                return MoveValidation(False, "A six is required to leave base")
            # Six-to-leave-base is legal regardless of other tokens.
            return MoveValidation(True, "")

        if token.state == TokenState.ON_TRACK:
            target = self.board.advance(token.cell, move.steps)
            # Home column entry requires an exact landing.
            if target == self.board.home_entry_cell(move.player_id):
                return MoveValidation(True, "")
            # Landing on an occupied safe cell is illegal.
            if self.board.is_safe_cell(target):
                for other_id, other_state in enumerate(state.players):
                    if other_id == move.player_id:
                        continue
                    for other_token in other_state.tokens:
                        if (
                            other_token.state == TokenState.ON_TRACK
                            and other_token.cell == target
                        ):
                            return MoveValidation(
                                False, "Cannot land on occupied safe cell"
                            )
            return MoveValidation(True, "")

        if token.state == TokenState.IN_HOME_COLUMN:
            column_index = self._column_index(token.cell)
            if column_index + move.steps > self.board.config.home_column_length:
                return MoveValidation(False, "Cannot overshoot home column")
            return MoveValidation(True, "")

        return MoveValidation(False, "Token state not movable")

    @staticmethod
    def _column_index(cell: int) -> int:
        encoded = -cell
        return (encoded - 1) % 6
