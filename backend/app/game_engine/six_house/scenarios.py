"""Deterministic state-building helpers for tests and local tooling.

These helpers construct valid roster specs and let tests place tokens at
specific route positions.  They never bypass the engine during gameplay:
transitions are always executed through ``ArenaEngine`` public operations.
"""

from __future__ import annotations

from dataclasses import replace
from typing import Iterable, Sequence

from .board import DEFAULT_BOARD
from .dice import ScriptedDice
from .engine import ArenaEngine, PlayerSpec, TeamSpec
from .models import GameState, Token, TokenState, TurnPhase
from .scheduler import player_for_round


def make_teams(
    *,
    composition: Sequence[int],
    houses: Sequence[int] | None = None,
    team_prefix: str = "t",
    player_prefix: str = "p",
) -> list[TeamSpec]:
    """Build TeamSpecs from a per-team player count (1=solo, 2=duo)."""
    count = len(composition)
    if houses is None:
        houses = DEFAULT_BOARD.balanced_house_indices(count)
    specs: list[TeamSpec] = []
    player_counter = 0
    for idx, players_in_team in enumerate(composition):
        players = []
        for _ in range(players_in_team):
            player_counter += 1
            players.append(PlayerSpec(f"{player_prefix}{player_counter}", f"Player {player_counter}"))
        specs.append(
            TeamSpec(
                id=f"{team_prefix}{idx + 1}",
                name=f"Team {idx + 1}",
                house=houses[idx],
                players=tuple(players),
            )
        )
    return specs


def new_match(
    composition: Sequence[int] = (1, 1),
    *,
    seed: int = 7,
    friendly_fire: bool = False,
    houses: Sequence[int] | None = None,
    match_id: str = "test-match",
    time_limit_seconds: int = 5400,
    reconnect_window_seconds: int = 60,
    dice: Iterable[int] | None = None,
) -> tuple[ArenaEngine, GameState, ScriptedDice | None]:
    """Create a match with a scripted dice source when values are provided."""
    scripted: ScriptedDice | None = None
    if dice is not None:
        scripted = ScriptedDice(dice)
    engine = ArenaEngine(dice=scripted)
    created = engine.create_match(
        match_id=match_id,
        seed=seed,
        teams=make_teams(composition=composition, houses=houses),
        friendly_fire=friendly_fire,
        time_limit_seconds=time_limit_seconds,
        reconnect_window_seconds=reconnect_window_seconds,
    )
    return engine, created.state, scripted


def set_turn(state: GameState, team_id: str, round_number: int = 1) -> GameState:
    """Point the current opportunity at a chosen eligible team (test setup)."""
    team = state.team(team_id)
    player = player_for_round(team, round_number)
    return replace(
        state,
        current_team_id=team_id,
        current_player_id=player.id,
        round_number=round_number,
        phase=TurnPhase.AWAITING_ROLL,
        dice_value=None,
        consecutive_sixes=0,
        bonus_pending=False,
    )


def place_tokens(
    state: GameState,
    team_id: str,
    placements: Sequence[tuple[TokenState, int | None]],
) -> GameState:
    """Return a state with the chosen team's token states/progress replaced.

    ``placements`` maps token index -> (state, progress); unspecified tokens
    keep their current position.
    """
    team = state.team(team_id)
    new_tokens: list[Token] = list(team.tokens)
    for index, (token_state, progress) in enumerate(placements):
        if token_state == TokenState.BASE:
            progress = None
        elif token_state == TokenState.FINISHED:
            progress = DEFAULT_BOARD.finish_progress
        new_tokens[index] = replace(team.tokens[index], state=token_state, progress=progress)
    new_team = replace(team, tokens=tuple(new_tokens))
    teams = [new_team if t.id == team_id else t for t in state.teams]
    return replace(state, teams=tuple(teams))


def at_cell(house: int, cell: int) -> tuple[TokenState, int]:
    """Main-track relative progress that places a house's token on absolute cell."""
    start = DEFAULT_BOARD.start_cell(house)
    return (TokenState.MAIN_TRACK, (cell - start) % DEFAULT_BOARD.track_length)


def on_track(progress: int) -> tuple[TokenState, int]:
    return (TokenState.MAIN_TRACK, progress)


def in_lane(index: int) -> tuple[TokenState, int]:
    return (TokenState.HOME_LANE, DEFAULT_BOARD.lane_progress_offset + index)


def finished() -> tuple[TokenState, int]:
    return (TokenState.FINISHED, DEFAULT_BOARD.finish_progress)


def base() -> tuple[TokenState, None]:
    return (TokenState.BASE, None)


def roll_and_move(engine: ArenaEngine, state: GameState, actor: str):
    """Roll for ``actor`` (must be scheduled) and take the first legal move."""
    rolled = engine.roll_dice(state, actor)
    if rolled.state.phase != TurnPhase.AWAITING_MOVE:
        return rolled, None
    option = rolled.legal_moves[0]
    moved = engine.move_token(rolled.state, actor, option.token_index, option.route)
    return rolled, moved


def current_actor(state: GameState) -> str:
    return state.current_player_id
