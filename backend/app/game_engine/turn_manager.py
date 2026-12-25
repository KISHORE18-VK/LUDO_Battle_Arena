"""Turn management.

Controls *whose* turn it is and *what* actions are legal at a given moment.
Turn management is server-authoritative: the server decides turn order, whether
a roll is allowed, whether a move may be applied, and when a turn ends.

This module knows nothing about HTTP or WebSockets.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final

from app.game_engine.dice import Dice, DiceRoll
from app.game_engine.state import GameState


@dataclass(frozen=True)
class TurnOutcome:
    """The result of processing a turn action."""

    new_state: GameState
    roll: Optional[DiceRoll] = None
    turn_continues: bool = False  # True when a six grants another roll
    message: str = ""


class TurnManager:
    """Manages turn sequencing and dice rolling."""

    def __init__(self, dice: Dice) -> None:
        self.dice: Final = dice

    def roll_dice(self, state: GameState, player_id: int) -> TurnOutcome:
        """Roll the dice for ``player_id``.

        A roll is only legal if it is ``player_id``'s turn and no roll is
        already pending. Rolling a six grants an additional roll (turn
        continues); otherwise the turn passes to the next player.
        """
        if state.winner is not None:
            return TurnOutcome(
                new_state=state,
                message="Game already won",
            )
        if player_id != state.current_player:
            return TurnOutcome(
                new_state=state,
                message="Not this player's turn",
            )
        if state.dice_value is not None:
            return TurnOutcome(
                new_state=state,
                message="Dice already rolled this turn",
            )

        roll = self.dice.roll()
        turn_continues = roll.is_six

        new_state = GameState(
            players=state.players,
            current_player=state.current_player,
            dice_value=roll.value,
            pending_six_roll=roll.is_six,
            winner=state.winner,
            move_count=state.move_count,
        )

        return TurnOutcome(
            new_state=new_state,
            roll=roll,
            turn_continues=turn_continues,
            message=f"Rolled {roll.value}",
        )

    def next_turn(self, state: GameState) -> GameState:
        """Advance to the next player, clearing any pending roll."""
        if state.winner is not None:
            return state
        next_player = (state.current_player + 1) % len(state.players)
        return GameState(
            players=state.players,
            current_player=next_player,
            dice_value=None,
            pending_six_roll=False,
            winner=state.winner,
            move_count=state.move_count,
        )
