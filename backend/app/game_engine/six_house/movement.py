"""Movement calculation, occupancy, safe cells, stacking and capture targets.

All legality checks for movement live here as pure functions of
``(BoardConfiguration, GameState, Team, Token, dice, route)``.  The legal-move
generator and the validator call the same :func:`evaluate_move` predicate so
they can never diverge.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional, Union

from .board import BoardConfiguration, DEFAULT_BOARD
from .models import (
    CaptureKind,
    GameState,
    MoveRoute,
    Team,
    Token,
    TokenState,
)

# Deterministic route order for a given token state.
_ROUTE_ORDER: dict[TokenState, tuple[MoveRoute, ...]] = {
    TokenState.BASE: (MoveRoute.BASE_EXIT,),
    TokenState.MAIN_TRACK: (MoveRoute.MAIN_TRACK, MoveRoute.ENTER_LANE),
    TokenState.HOME_LANE: (MoveRoute.HOME_LANE,),
    TokenState.FINISHED: (),
}


def coerce_route(route: Union[str, MoveRoute]) -> MoveRoute:
    if isinstance(route, MoveRoute):
        return route
    try:
        return MoveRoute(str(route).upper())
    except ValueError as exc:
        raise ValueError(f"Unknown move route: {route!r}") from exc


@dataclass(frozen=True)
class CapturePrediction:
    kind: CaptureKind
    team_id: str
    token_id: str
    token_index: int
    cell: int
    from_progress: int

    def to_dict(self) -> dict:
        return {
            "kind": self.kind.value,
            "team_id": self.team_id,
            "token_id": self.token_id,
            "token_index": self.token_index,
            "cell": self.cell,
            "from_progress": self.from_progress,
        }


@dataclass(frozen=True)
class MoveOption:
    """One complete, executable move candidate."""

    token_index: int
    token_id: str
    team_id: str
    route: MoveRoute
    from_state: TokenState
    from_progress: Optional[int]
    from_cell: Optional[int]
    to_state: TokenState
    to_progress: Optional[int]
    to_cell: Optional[int]
    to_lane_index: Optional[int]
    dice_value: int
    finishes: bool
    exits_base: bool
    enters_lane: bool
    captures: tuple[CapturePrediction, ...] = ()

    def to_dict(self) -> dict:
        return {
            "token_index": self.token_index,
            "token_id": self.token_id,
            "team_id": self.team_id,
            "route": self.route.value,
            "from_state": self.from_state.value,
            "from_progress": self.from_progress,
            "from_cell": self.from_cell,
            "to_state": self.to_state.value,
            "to_progress": self.to_progress,
            "to_cell": self.to_cell,
            "to_lane_index": self.to_lane_index,
            "dice_value": self.dice_value,
            "finishes": self.finishes,
            "exits_base": self.exits_base,
            "enters_lane": self.enters_lane,
            "captures": [c.to_dict() for c in self.captures],
        }


@dataclass(frozen=True)
class MoveEvaluation:
    legal: bool
    reason: str = ""
    option: Optional[MoveOption] = None


def main_track_occupants(
    board: BoardConfiguration, state: GameState, cell: int
) -> list[tuple[Team, Token]]:
    """All tokens currently on a main-track cell, in deterministic order."""
    occupants: list[tuple[Team, Token]] = []
    for team in state.teams:
        for token in team.tokens:
            if token.state == TokenState.MAIN_TRACK and token.progress is not None:
                if board.main_cell(team.house_index, token.progress) == cell:
                    occupants.append((team, token))
    return occupants


def lane_occupants(board: BoardConfiguration, state: GameState, team_id: str, progress: int) -> list[Token]:
    team = state.team_or_none(team_id)
    if team is None:
        return []
    return [
        token
        for token in team.tokens
        if token.state == TokenState.HOME_LANE and token.progress == progress
    ]


def _base_exit_option(
    board: BoardConfiguration,
    state: GameState,
    team: Team,
    token: Token,
    dice: int,
) -> MoveEvaluation:
    if token.state != TokenState.BASE:
        return MoveEvaluation(False, "Token is not in base")
    if dice not in (1, 6):
        return MoveEvaluation(False, "A token may leave base only on a roll of 1 or 6")
    start_cell = board.start_cell(team.house_index)
    # Starting-position track cells are shared track cells: every team may
    # enter, original team ownership never restricts entry, and capture follows
    # the cell-safety rules (start cells are protected, so no capture).
    # Occupancy by another team never blocks the exit.
    option = MoveOption(
        token_index=token.index,
        token_id=token.id,
        team_id=team.id,
        route=MoveRoute.BASE_EXIT,
        from_state=TokenState.BASE,
        from_progress=None,
        from_cell=None,
        to_state=TokenState.MAIN_TRACK,
        to_progress=0,
        to_cell=start_cell,
        to_lane_index=None,
        dice_value=dice,
        finishes=False,
        exits_base=True,
        enters_lane=False,
        captures=(),
    )
    return MoveEvaluation(True, "", option)


def _main_track_landing(
    board: BoardConfiguration,
    state: GameState,
    team: Team,
    mover: Token,
    destination_progress: int,
    dice: int,
    route: MoveRoute,
) -> MoveEvaluation:
    cell = board.main_cell(team.house_index, destination_progress)
    occupants = main_track_occupants(board, state, cell)
    captures: list[CapturePrediction] = []

    if board.is_shared_safe_cell(cell):
        # Shared safe cell (start or star): every team may enter and share
        # occupancy, no opponent capture is allowed, and existing occupants
        # never block movement.  Original house ownership does not restrict
        # entry and opponents are not rejected merely because another team's
        # coin is present.
        return _landing_option(
            board, state, team, mover, destination_progress, dice, route, cell, captures
        )
    if board.is_safe_position(cell, team.id):
        # Home-safe / otherwise protected track cells: no capture, but
        # opponents cannot share an occupied protected cell.
        if any(occ_team.id != team.id for occ_team, _ in occupants):
            return MoveEvaluation(False, "Safe cell is occupied by an opponent")
        return _landing_option(
            board, state, team, mover, destination_progress, dice, route, cell, captures
        )
    # Normal cell: same-team stacking is allowed, opposing occupants are
    # captured, and same-team coins are never captured.
    for occ_team, occ_token in occupants:
        if occ_token.id == mover.id:
            continue
        if occ_team.id != team.id:
            captures.append(
                CapturePrediction(
                    kind=CaptureKind.OPPONENT,
                    team_id=occ_team.id,
                    token_id=occ_token.id,
                    token_index=occ_token.index,
                    cell=cell,
                    from_progress=occ_token.progress or 0,
                )
            )
        elif state.config.friendly_fire:
            # Friendly Fire enabled: all other teammate tokens on this
            # non-safe destination are captured together with the mover
            # excluded (the mover can never capture itself).
            captures.append(
                CapturePrediction(
                    kind=CaptureKind.FRIENDLY_FIRE,
                    team_id=occ_team.id,
                    token_id=occ_token.id,
                    token_index=occ_token.index,
                    cell=cell,
                    from_progress=occ_token.progress or 0,
                )
            )

    return _landing_option(
        board, state, team, mover, destination_progress, dice, route, cell, captures
    )


def _landing_option(
    board: BoardConfiguration,
    state: GameState,
    team: Team,
    mover: Token,
    destination_progress: int,
    dice: int,
    route: MoveRoute,
    cell: int,
    captures: list[CapturePrediction],
) -> MoveEvaluation:
    """Build the shared :class:`MoveEvaluation` for a main-track landing."""
    option = MoveOption(
        token_index=mover.index,
        token_id=mover.id,
        team_id=team.id,
        route=route,
        from_state=TokenState.MAIN_TRACK,
        from_progress=mover.progress,
        from_cell=(
            board.main_cell(team.house_index, mover.progress)
            if mover.progress is not None
            else None
        ),
        to_state=TokenState.MAIN_TRACK,
        to_progress=destination_progress,
        to_cell=cell,
        to_lane_index=None,
        dice_value=dice,
        finishes=False,
        exits_base=False,
        enters_lane=False,
        captures=tuple(captures),
    )
    return MoveEvaluation(True, "", option)


def _track_option(
    board: BoardConfiguration,
    state: GameState,
    team: Team,
    token: Token,
    dice: int,
) -> MoveEvaluation:
    if token.state != TokenState.MAIN_TRACK or token.progress is None:
        return MoveEvaluation(False, "Token is not on the main track")
    destination = token.progress + dice
    if destination > board.home_entry_progress:
        # The route continues directly from the designated home-entry cell
        # into the private lane; it never wraps for another outer-track loop.
        return MoveEvaluation(False, "Move continues into the private home lane")
    return _main_track_landing(board, state, team, token, destination, dice, MoveRoute.MAIN_TRACK)


def _enter_lane_option(
    board: BoardConfiguration,
    state: GameState,
    team: Team,
    token: Token,
    dice: int,
) -> MoveEvaluation:
    if token.state != TokenState.MAIN_TRACK or token.progress is None:
        return MoveEvaluation(False, "Token is not on the main track")
    destination = token.progress + dice
    if destination <= board.home_entry_progress:
        return MoveEvaluation(False, "Token has not reached its home-entry route position")
    if destination > board.finish_progress:
        return MoveEvaluation(False, "Move would overshoot the finish")
    # One continuous route: the step after the home-entry cell is H(0), so
    # reaching the entry with die d and continuing forward lands on H(d-1).
    lane_index = destination - board.lane_progress_offset
    finishes = destination == board.finish_progress
    to_state = TokenState.FINISHED if finishes else TokenState.HOME_LANE
    option = MoveOption(
        token_index=token.index,
        token_id=token.id,
        team_id=team.id,
        route=MoveRoute.ENTER_LANE,
        from_state=TokenState.MAIN_TRACK,
        from_progress=token.progress,
        from_cell=board.main_cell(team.house_index, token.progress),
        to_state=to_state,
        to_progress=destination,
        to_cell=None,
        to_lane_index=lane_index,
        dice_value=dice,
        finishes=finishes,
        exits_base=False,
        enters_lane=True,
        captures=(),
    )
    return MoveEvaluation(True, "", option)


def _home_lane_option(
    board: BoardConfiguration,
    state: GameState,
    team: Team,
    token: Token,
    dice: int,
) -> MoveEvaluation:
    if token.state != TokenState.HOME_LANE or token.progress is None:
        return MoveEvaluation(False, "Token is not in the home lane")
    lane_index = token.progress - board.lane_progress_offset
    destination_index = lane_index + dice
    if destination_index > board.finish_lane_index:
        return MoveEvaluation(False, "Move would overshoot the finish")
    destination = board.lane_progress_offset + destination_index
    finishes = destination == board.finish_progress
    to_state = TokenState.FINISHED if finishes else TokenState.HOME_LANE
    option = MoveOption(
        token_index=token.index,
        token_id=token.id,
        team_id=team.id,
        route=MoveRoute.HOME_LANE,
        from_state=TokenState.HOME_LANE,
        from_progress=token.progress,
        from_cell=None,
        to_state=to_state,
        to_progress=destination,
        to_cell=None,
        to_lane_index=destination_index,
        dice_value=dice,
        finishes=finishes,
        exits_base=False,
        enters_lane=False,
        captures=(),
    )
    return MoveEvaluation(True, "", option)


def evaluate_move(
    board: BoardConfiguration,
    state: GameState,
    team: Team,
    token: Token,
    dice: int,
    route: Union[str, MoveRoute],
) -> MoveEvaluation:
    """Single legality predicate shared by validator and legal-move generator."""
    if not isinstance(dice, int) or isinstance(dice, bool) or not 1 <= dice <= 6:
        return MoveEvaluation(False, "Dice value must be between 1 and 6")
    try:
        move_route = coerce_route(route)
    except ValueError as exc:
        return MoveEvaluation(False, str(exc))
    if token.team_id != team.id:
        return MoveEvaluation(False, "Token does not belong to this team")
    if token.state == TokenState.FINISHED:
        return MoveEvaluation(False, "Finished token cannot move")
    if move_route not in _ROUTE_ORDER[token.state]:
        return MoveEvaluation(False, f"Route {move_route.value} is not valid for token state {token.state.value}")
    if move_route == MoveRoute.BASE_EXIT:
        return _base_exit_option(board, state, team, token, dice)
    if move_route == MoveRoute.MAIN_TRACK:
        return _track_option(board, state, team, token, dice)
    if move_route == MoveRoute.ENTER_LANE:
        return _enter_lane_option(board, state, team, token, dice)
    if move_route == MoveRoute.HOME_LANE:
        return _home_lane_option(board, state, team, token, dice)
    return MoveEvaluation(False, "Unsupported route")  # pragma: no cover


def _step_cell_id(
    board: BoardConfiguration, house_index: int, progress: int
) -> str:
    """Stable cell identifier for one authoritative route position."""
    house_id = board.house(house_index).id
    if progress <= board.home_entry_progress:
        return f"{house_id}_TRACK_{board.main_cell(house_index, progress)}"
    return board.home_path_cell_id_for_progress(house_index, progress)


def move_steps(
    board: BoardConfiguration,
    house_index: int,
    option: MoveOption,
) -> list[dict]:
    """Authoritative ordered cells/progress positions visited by a resolved move.

    The visual layer animates exactly this sequence (one transition per entry);
    it never recalculates movement from the dice value.  A base exit is one
    release transition onto the start cell, matching the engine rule that the
    exit consumes the roll.  Every other route advances ``progress`` by one per
    cell, switching from main track to the private lane after the home entry.
    The two inserted extra cells are ordinary route positions in this list and
    each entry exposes its stable ``cell_id`` (for example
    ``VALKYRIE_HOME_EXTRA_1`` and ``VALKYRIE_HOME_EXTRA_2``).
    """
    if option.exits_base:
        return [
            {
                "state": TokenState.MAIN_TRACK.value,
                "progress": 0,
                "cell": board.main_cell(house_index, 0),
                "lane_index": None,
                "cell_id": _step_cell_id(board, house_index, 0),
            }
        ]
    if option.from_progress is None or option.to_progress is None:
        return []
    steps: list[dict] = []
    for progress in range(option.from_progress + 1, option.to_progress + 1):
        if progress <= board.home_entry_progress:
            steps.append(
                {
                    "state": TokenState.MAIN_TRACK.value,
                    "progress": progress,
                    "cell": board.main_cell(house_index, progress),
                    "lane_index": None,
                    "cell_id": _step_cell_id(board, house_index, progress),
                }
            )
        else:
            lane_index = progress - board.lane_progress_offset
            state = (
                TokenState.FINISHED
                if progress == board.finish_progress
                else TokenState.HOME_LANE
            )
            steps.append(
                {
                    "state": state.value,
                    "progress": progress,
                    "cell": None,
                    "lane_index": lane_index,
                    "cell_id": board.home_lane_cell_id(house_index, lane_index),
                }
            )
    return steps


def legal_move_options(
    board: BoardConfiguration = DEFAULT_BOARD,
    state: Optional[GameState] = None,
    team: Optional[Team] = None,
) -> tuple[MoveOption, ...]:
    """Every legal move for the scheduled team with the pending dice value.

    Order is deterministic: token index ascending, and only the route that
    matches the token's next position (``MAIN_TRACK`` before the entry,
    ``ENTER_LANE`` once the move crosses the entry) is legal.  Returns an empty
    tuple unless the match is in progress, awaiting a move, with a valid die.
    """
    if state is None:
        return ()
    if state.is_complete or state.dice_value is None:
        return ()
    if state.phase.value != "AWAITING_MOVE":
        return ()
    if team is None:
        team = state.current_team
    if team is None or team.abandoned or team.is_completed:
        return ()
    options: list[MoveOption] = []
    dice = state.dice_value
    for token in team.tokens:
        for route in _ROUTE_ORDER[token.state]:
            evaluation = evaluate_move(board, state, team, token, dice, route)
            if evaluation.legal and evaluation.option is not None:
                options.append(evaluation.option)
    return tuple(options)
