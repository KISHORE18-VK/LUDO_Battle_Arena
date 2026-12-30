"""Deterministic heuristic AI for bot-controlled players.

The bot never calls an LLM and never invents rules: it only selects among the
authoritative legal moves produced by the engine.  Its heuristics mirror a
reasonable human player:

* finish a token (and especially complete the team) first;
* capture opponent tokens, weighted by how far those tokens had progressed;
* never friendly-fire a teammate's token (shared team tokens) unless forced;
* leave base to activate more tokens;
* advance tokens into the private home lane and towards the finish;
* prefer safe cells and avoid landing within striking range of opponents.

All scoring is pure and deterministic so bot turns are reproducible in tests.
"""

from __future__ import annotations

from typing import Optional

from .board import BoardConfiguration, DEFAULT_BOARD
from .models import CaptureKind, GameState, TokenState, TurnPhase
from .movement import MoveOption, legal_move_options


def _opponent_positions(
    board: BoardConfiguration, state: GameState, team_id: str
) -> list[tuple[int, int]]:
    """Return ``(cell, progress)`` for every active opponent token on the track."""
    positions: list[tuple[int, int]] = []
    for team in state.teams:
        if team.id == team_id or team.abandoned:
            continue
        for token in team.tokens:
            if token.state == TokenState.MAIN_TRACK and token.progress is not None:
                positions.append((board.main_cell(team.house_index, token.progress), token.progress))
    return positions


def score_move(
    board: BoardConfiguration,
    state: GameState,
    option: MoveOption,
    *,
    opponent_positions: Optional[list[tuple[int, int]]] = None,
) -> float:
    """Heuristic value of one legal move (higher is better)."""
    team = state.team_or_none(option.team_id)
    if team is None:
        return float("-inf")
    if opponent_positions is None:
        opponent_positions = _opponent_positions(board, state, team.id)

    score = 0.0

    # 1. Finishing / completing the team is the strongest objective.
    if option.finishes:
        score += 1100.0
        if team.finished_count >= len(team.tokens) - 1:
            score += 650.0

    # 2. Captures swing momentum and earn a bonus roll.
    for capture in option.captures:
        if capture.kind == CaptureKind.FRIENDLY_FIRE:
            score -= 700.0 + capture.from_progress * 2.5
        else:
            score += 280.0 + capture.from_progress * 2.5

    # 3. Activating tokens from base is worth more when few tokens are out.
    if option.exits_base:
        active_tokens = sum(
            1
            for token in team.tokens
            if token.state not in (TokenState.BASE, TokenState.FINISHED)
        )
        score += 180.0 + max(0, 2 - active_tokens) * 45.0

    # 4. Entering the private lane / advancing through it is safer progress.
    if option.enters_lane:
        score += 105.0
    elif option.from_state == TokenState.HOME_LANE:
        score += 40.0

    # 5. General progress (prefer moving tokens closer to home).
    if option.to_progress is not None:
        if option.from_progress is not None:
            score += max(0, option.to_progress - option.from_progress) * 0.9
        score += option.to_progress * 0.05

    # 6. Positional safety on the main track.
    if option.to_cell is not None:
        landing_safe = board.is_shared_safe_cell(option.to_cell) or board.is_safe_position(
            option.to_cell
        )
        if landing_safe:
            score += 65.0
        else:
            from_safe = option.from_cell is not None and (
                board.is_shared_safe_cell(option.from_cell)
                or board.is_safe_position(option.from_cell)
            )
            if from_safe:
                score -= 30.0
            threats = 0.0
            for cell, _progress in opponent_positions:
                distance = (option.to_cell - cell) % board.track_length
                if 1 <= distance <= 6:
                    threats += (7 - distance) / 6.0
            if threats:
                # Losing a deeply progressed token hurts more than a fresh one.
                value = (option.to_progress or 0) + 15.0
                score -= threats * value * 1.5

    return score


def choose_move(
    state: GameState,
    board: BoardConfiguration = DEFAULT_BOARD,
    options: Optional[tuple[MoveOption, ...]] = None,
) -> Optional[MoveOption]:
    """Pick the best legal move for the scheduled team, or ``None``."""
    if state.is_complete or state.dice_value is None:
        return None
    if options is None:
        options = legal_move_options(board, state)
    if not options:
        return None
    scored: list[tuple[float, int, int, MoveOption]] = []
    for option in options:
        value = score_move(board, state, option)
        scored.append((value, option.to_progress if option.to_progress is not None else -1, -option.token_index, option))
    scored.sort(key=lambda item: (item[0], item[1], item[2]), reverse=True)
    return scored[0][3]


def choose_bot_action(
    state: GameState, board: BoardConfiguration = DEFAULT_BOARD
) -> Optional[tuple[str, Optional[MoveOption]]]:
    """Return ``('roll_dice', None)`` or ``('move_token', option)`` for a bot turn."""
    if state.is_complete:
        return None
    if state.phase == TurnPhase.AWAITING_ROLL:
        return ("roll_dice", None)
    if state.phase == TurnPhase.AWAITING_MOVE:
        option = choose_move(state, board)
        if option is None:
            return ("skip_turn", None)
        return ("move_token", option)
    return None
