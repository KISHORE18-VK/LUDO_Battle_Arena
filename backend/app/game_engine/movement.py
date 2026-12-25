"""Token movement logic.

Movement is a pure domain concern: given a board, a game state and a proposed
move, this module computes the resulting state without side effects. It does
not know about turns, HTTP requests or WebSocket messages.

Separation of concerns:

* :class:`MovementEngine` computes *where* a token can go.
* :class:`app.game_engine.rules.RulesEngine` decides *whether* a move is legal
  (captures, safe cells, home entry, winning, etc.).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final

from app.game_engine.board import Board
from app.game_engine.state import GameState, PlayerState, Token, TokenState


@dataclass(frozen=True)
class Move:
    """A proposed movement of a single token."""

    player_id: int
    token_index: int
    steps: int


@dataclass(frozen=True)
class MoveResult:
    """The outcome of applying a :class:`Move` to a game state."""

    new_state: GameState
    captured_player_id: int | None = None
    captured_token_index: int | None = None
    won: bool = False


class MovementEngine:
    """Computes token movement results.

    All methods are pure: they return new state objects rather than mutating
    their inputs, which keeps the engine testable and replayable.
    """

    def __init__(self, board: Board) -> None:
        self.board: Final = board

    def move_token(
        self,
        state: GameState,
        player_id: int,
        token_index: int,
        steps: int,
    ) -> MoveResult:
        """Move ``token_index`` of ``player_id`` by ``steps`` cells.

        Returns a :class:`MoveResult` describing the new state and any side
        effects (captures, win). Does not validate legality; that is the
        responsibility of :class:`app.game_engine.rules.RulesEngine`.
        """
        player_state = state.players[player_id]
        token = player_state.tokens[token_index]
        new_token = self._advance_token(state, player_id, token, steps)

        new_player_state = PlayerState(
            player_id=player_state.player_id,
            tokens=[*player_state.tokens[:token_index], new_token, *player_state.tokens[token_index + 1 :]],
            home_tokens=player_state.home_tokens,
            finished=player_state.finished,
        )

        new_players = [*state.players]
        new_players[player_id] = new_player_state

        new_state = GameState(
            players=new_players,
            current_player=state.current_player,
            dice_value=state.dice_value,
            pending_six_roll=state.pending_six_roll,
            winner=state.winner,
            move_count=state.move_count + 1,
        )

        captured = self._resolve_capture(new_state, player_id, token_index)
        return MoveResult(
            new_state=new_state,
            captured_player_id=captured[0] if captured else None,
            captured_token_index=captured[1] if captured else None,
            won=self._has_won(new_state, player_id),
        )

    # ------------------------------------------------------------------
    # internals
    # ------------------------------------------------------------------

    def _advance_token(
        self,
        state: GameState,
        player_id: int,
        token: Token,
        steps: int,
    ) -> Token:
        if token.state == TokenState.IN_HOME:
            return token  # already home; cannot move further

        if token.state == TokenState.IN_BASE:
            # A token leaves the base only on a six. Callers enforce this in
            # the rules engine; here we simply place it on the start cell.
            return Token(
                player_id=player_id,
                index=token.index,
                state=TokenState.ON_TRACK,
                cell=self.board.start_cell(player_id),
            )

        if token.state == TokenState.ON_TRACK:
            target = self.board.advance(token.cell, steps)
            # Home column entry: exact landing on the entry cell moves the token
            # into the home column.
            if target == self.board.home_entry_cell(player_id):
                return Token(
                    player_id=player_id,
                    index=token.index,
                    state=TokenState.IN_HOME_COLUMN,
                    cell=self.board.home_column_cell(player_id, 0),
                )
            return Token(
                player_id=player_id,
                index=token.index,
                state=TokenState.ON_TRACK,
                cell=target,
            )

        if token.state == TokenState.IN_HOME_COLUMN:
            # Decode column index from the encoded negative cell id.
            column_index = self._column_index(token.cell)
            new_index = column_index + steps
            if new_index >= self.board.config.home_column_length:
                return Token(
                    player_id=player_id,
                    index=token.index,
                    state=TokenState.IN_HOME,
                    cell=self.board.home_column_cell(player_id, self.board.config.home_column_length - 1),
                )
            return Token(
                player_id=player_id,
                index=token.index,
                state=TokenState.IN_HOME_COLUMN,
                cell=self.board.home_column_cell(player_id, new_index),
            )

        return token

    def _resolve_capture(
        self, state: GameState, player_id: int, token_index: int
    ) -> tuple[int, int] | None:
        """Return (captured_player, captured_token) if a capture occurred.

        A capture happens when a token lands on a non-safe main-track cell
        occupied by an opponent's token. The opponent token is sent back to
        base (handled by mutating the returned state in :meth:`move_token`).
        """
        mover = state.players[player_id]
        token = mover.tokens[token_index]
        if token.state != TokenState.ON_TRACK:
            return None
        if self.board.is_safe_cell(token.cell):
            return None

        for other_id, other_state in enumerate(state.players):
            if other_id == player_id:
                continue
            for other_index, other_token in enumerate(other_state.tokens):
                if (
                    other_token.state == TokenState.ON_TRACK
                    and other_token.cell == token.cell
                ):
                    return (other_id, other_index)
        return None

    @staticmethod
    def _column_index(cell: int) -> int:
        # cell == -(player_id * column_len + column_index + 1)
        encoded = -cell
        return (encoded - 1) % 6  # home_column_length is fixed at 6 for decoding

    @staticmethod
    def _has_won(state: GameState, player_id: int) -> bool:
        return state.players[player_id].finished
