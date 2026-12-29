"""Central state invariant validation.

``validate_state`` is called after every accepted transition and whenever a
state is restored from persistence.  Any violation raises
:class:`StateInvariantError`, which always indicates a bug or corrupted state
rather than a user error.
"""

from __future__ import annotations

from .board import BoardConfiguration, DEFAULT_BOARD
from .dice import CURRENT_DICE_RNG_VERSION, LEGACY_DICE_RNG_VERSION
from .errors import StateInvariantError
from .models import (
    GameState,
    MatchStatus,
    MoveRoute,
    PlacementMethod,
    Team,
    Token,
    TokenState,
    TurnPhase,
)
from .scheduler import player_for_round

_ALLOWED_ROUTES = {
    TokenState.BASE: {MoveRoute.BASE_EXIT},
    TokenState.MAIN_TRACK: {MoveRoute.MAIN_TRACK, MoveRoute.ENTER_LANE},
    TokenState.HOME_LANE: {MoveRoute.HOME_LANE},
    TokenState.FINISHED: set(),
}


def _fail(message: str) -> None:
    raise StateInvariantError(f"State invariant violated: {message}")


def validate_token(board: BoardConfiguration, team: Team, token: Token) -> None:
    if token.team_id != team.id:
        _fail(f"token {token.id} has team_id {token.team_id}, expected {team.id}")
    if token.state == TokenState.BASE:
        if token.progress is not None:
            _fail(f"BASE token {token.id} must not have progress")
    elif token.state == TokenState.MAIN_TRACK:
        if token.progress is None or not 0 <= token.progress <= board.home_entry_progress:
            _fail(f"MAIN_TRACK token {token.id} has invalid progress {token.progress}")
    elif token.state == TokenState.HOME_LANE:
        if (
            token.progress is None
            or not board.lane_progress_offset <= token.progress <= board.last_lane_progress
        ):
            _fail(f"HOME_LANE token {token.id} has invalid progress {token.progress}")
    elif token.state == TokenState.FINISHED:
        if token.progress != board.finish_progress:
            _fail(f"FINISHED token {token.id} must have progress {board.finish_progress}")
    else:  # pragma: no cover - enum exhaustiveness
        _fail(f"token {token.id} has unknown state {token.state!r}")


def validate_state(state: GameState, board: BoardConfiguration = DEFAULT_BOARD) -> None:
    from .movement import legal_move_options  # local import avoids import cycle

    # ------------------------------------------------------------------
    # configuration
    # ------------------------------------------------------------------
    cfg = state.config
    if not isinstance(state.match_id, str) or not state.match_id:
        _fail("match_id is required")
    if cfg.match_id != state.match_id:
        _fail("config.match_id must equal state.match_id")
    if cfg.board_version != board.version:
        _fail("config.board_version does not match the board")
    if not isinstance(cfg.seed, int) or isinstance(cfg.seed, bool):
        _fail("config.seed must be an integer")
    if (
        not isinstance(cfg.dice_rng_version, int)
        or isinstance(cfg.dice_rng_version, bool)
        or cfg.dice_rng_version
        not in (LEGACY_DICE_RNG_VERSION, CURRENT_DICE_RNG_VERSION)
    ):
        _fail(f"unsupported dice RNG version {cfg.dice_rng_version!r}")
    if not isinstance(cfg.time_limit_seconds, int) or cfg.time_limit_seconds < 0:
        _fail("config.time_limit_seconds must be non-negative")
    if not isinstance(cfg.reconnect_window_seconds, int) or cfg.reconnect_window_seconds <= 0:
        _fail("config.reconnect_window_seconds must be positive")
    if not isinstance(cfg.friendly_fire, bool):
        _fail("config.friendly_fire must be boolean")

    # ------------------------------------------------------------------
    # teams / players / tokens
    # ------------------------------------------------------------------
    if not 2 <= len(state.teams) <= board.house_count:
        _fail("between 2 and 6 active teams are required")
    team_ids = [t.id for t in state.teams]
    if len(set(team_ids)) != len(team_ids):
        _fail("team ids must be unique")
    if any(not tid for tid in team_ids):
        _fail("team id must not be empty")

    houses = [t.house_index for t in state.teams]
    if len(set(houses)) != len(houses):
        _fail("active teams must occupy distinct houses")
    for h in houses:
        if not isinstance(h, int) or isinstance(h, bool) or not 0 <= h < board.house_count:
            _fail(f"invalid house index {h!r}")
    if state.active_house_indices != tuple(houses):
        _fail("active_house_indices must equal the team house order")
    if state.team_order != tuple(team_ids):
        _fail("team_order must equal the team order")
    if len(state.tie_break_order) != len(team_ids) or set(state.tie_break_order) != set(team_ids):
        _fail("tie_break_order must be a permutation of team ids")

    seen_players: set[str] = set()
    seen_tokens: set[str] = set()
    total_players = 0
    for team in state.teams:
        if not 1 <= len(team.players) <= 2:
            _fail(f"team {team.id} must have 1 or 2 players")
        total_players += len(team.players)
        for seat, player in enumerate(team.players):
            if player.team_id != team.id:
                _fail(f"player {player.id} team mismatch")
            if player.seat != seat:
                _fail(f"player {player.id} seat must equal tuple position")
            if not player.id or player.id in seen_players:
                _fail(f"duplicate or empty player id {player.id!r}")
            seen_players.add(player.id)
        if team.is_eliminated and not team.abandoned:
            _fail(f"team {team.id} with all players eliminated must be abandoned")
        if len(team.tokens) != board.tokens_per_team:
            _fail(f"team {team.id} must own exactly {board.tokens_per_team} tokens")
        for position, token in enumerate(team.tokens):
            if token.index != position:
                _fail(f"team {team.id} tokens must be indexed 0..3 in order")
            if token.id in seen_tokens or not token.id:
                _fail(f"duplicate or empty token id {token.id!r}")
            seen_tokens.add(token.id)
            validate_token(board, team, token)
    if total_players > board.max_players:
        _fail("total players exceeds maximum of 12")
    if len(seen_tokens) != len(state.teams) * board.tokens_per_team:
        _fail("token count mismatch")

    # ------------------------------------------------------------------
    # status / phase / placements
    # ------------------------------------------------------------------
    if state.version < 1:
        _fail("version must be >= 1")
    if state.last_event_seq < 0:
        _fail("last_event_seq must be >= 0")
    if state.roll_count < 0:
        _fail("roll_count must be >= 0")

    placed_ids: set[str] = set()
    for expected_place, record in enumerate(state.placements, start=1):
        if record.place != expected_place:
            _fail("placements must be numbered consecutively from 1")
        if record.team_id not in team_ids:
            _fail(f"placement references unknown team {record.team_id}")
        if record.team_id in placed_ids:
            _fail(f"team {record.team_id} placed twice")
        placed_ids.add(record.team_id)
        if not 0 <= record.finished_tokens <= board.tokens_per_team:
            _fail("placement finished_tokens out of range")
        if record.progress_score < 0:
            _fail("placement progress_score must be non-negative")

    if state.status == MatchStatus.ABANDONED:
        if state.phase != TurnPhase.MATCH_COMPLETE:
            _fail("abandoned match must be in MATCH_COMPLETE phase")
        if state.termination_reason is None:
            _fail("abandoned match must record a termination reason")
        if state.placements:
            _fail("abandoned no-contest match must not record placements")
        if state.dice_value is not None:
            _fail("abandoned match must not have a pending die")
        if state.bonus_pending:
            _fail("abandoned match must not have a pending bonus")
        return

    if state.status == MatchStatus.COMPLETED:
        if state.phase != TurnPhase.MATCH_COMPLETE:
            _fail("completed match must be in MATCH_COMPLETE phase")
        if state.termination_reason is None:
            _fail("completed match must record a termination reason")
        if len(state.placements) != len(state.teams):
            _fail("completed match must place every team")
        if {p.team_id for p in state.placements} != set(team_ids):
            _fail("completed match placements must cover every team")
        if state.dice_value is not None:
            _fail("completed match must not have a pending die")
        if state.bonus_pending:
            _fail("completed match must not have a pending bonus")
        return

    if state.status != MatchStatus.IN_PROGRESS:
        _fail(f"unknown match status {state.status!r}")
    if state.phase not in (TurnPhase.AWAITING_ROLL, TurnPhase.AWAITING_MOVE):
        _fail(f"in-progress match has invalid pending phase {state.phase.value}")
    if state.termination_reason is not None:
        _fail("in-progress match must not have a termination reason")

    # Placements during a live match are only completed (4 finished tokens) teams.
    for record in state.placements:
        if record.method != PlacementMethod.FINISHED:
            _fail("only FINISHED placements may exist while the match is in progress")
        team = state.team(record.team_id)
        if team.finished_count != board.tokens_per_team:
            _fail(f"placed team {team.id} must have four finished tokens")
        if record.finished_tokens != board.tokens_per_team:
            _fail("finished placement must record four finished tokens")
    for team in state.teams:
        if team.finished_count == board.tokens_per_team and team.id not in placed_ids:
            _fail(f"completed team {team.id} must be placed")

    # Natural termination: at most one non-abandoned unplaced team may remain.
    playing_unplaced = [
        t
        for t in state.teams
        if t.id not in placed_ids and not t.abandoned and bool(t.active_players)
    ]
    if len(playing_unplaced) < 2:
        _fail("in-progress match must have at least two non-abandoned unplaced teams")

    # ------------------------------------------------------------------
    # scheduler / pending state
    # ------------------------------------------------------------------
    if state.round_number not in (1, 2):
        _fail("round_number must be 1 or 2")
    if state.opportunity_number < 1:
        _fail("opportunity_number must be >= 1")
    current_team = state.team_or_none(state.current_team_id)
    if current_team is None:
        _fail(f"current team {state.current_team_id!r} does not exist")
    if current_team.id in placed_ids or current_team.abandoned or current_team.is_completed:
        _fail("current team must be eligible to play")
    expected_player = player_for_round(current_team, state.round_number)
    if expected_player.eliminated:
        _fail("round participant for the current team is eliminated")
    if state.current_player_id != expected_player.id:
        _fail(
            f"current player {state.current_player_id!r} is not the round "
            f"{state.round_number} participant {expected_player.id!r}"
        )

    if state.phase == TurnPhase.AWAITING_ROLL:
        if state.dice_value is not None:
            _fail("AWAITING_ROLL must not have a pending dice value")
        if not 0 <= state.consecutive_sixes <= 2:
            _fail("consecutive_sixes must be 0..2 while awaiting a roll")
    else:  # AWAITING_MOVE
        if state.bonus_pending:
            _fail("bonus_pending must be False while a move is pending")
        if state.dice_value is None or not 1 <= state.dice_value <= 6:
            _fail("AWAITING_MOVE requires a dice value in 1..6")
        if state.dice_value == 6:
            if not 1 <= state.consecutive_sixes <= 2:
                _fail("a pending six requires consecutive_sixes in 1..2")
        elif state.consecutive_sixes != 0:
            _fail("a pending non-six must reset consecutive_sixes to 0")
        if not legal_move_options(board, state):
            _fail("AWAITING_MOVE requires at least one legal move")
