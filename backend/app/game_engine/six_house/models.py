"""Immutable domain models for the six-house arena engine.

Teams own four shared tokens each; players belong to exactly one team and
operate their team's tokens during their scheduled opportunities.  Inactive
houses simply have no team/player/token objects in the state while the board
itself stays permanently six-house.
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from enum import Enum
from typing import Optional

from .board import BOARD_VERSION, BoardConfiguration, DEFAULT_BOARD
from .dice import LEGACY_DICE_RNG_VERSION

SYSTEM_ACTOR = "system"


class TokenState(str, Enum):
    BASE = "BASE"
    MAIN_TRACK = "MAIN_TRACK"
    HOME_LANE = "HOME_LANE"
    FINISHED = "FINISHED"


class MoveRoute(str, Enum):
    BASE_EXIT = "BASE_EXIT"
    MAIN_TRACK = "MAIN_TRACK"
    ENTER_LANE = "ENTER_LANE"
    HOME_LANE = "HOME_LANE"


class TurnPhase(str, Enum):
    AWAITING_ROLL = "AWAITING_ROLL"
    AWAITING_MOVE = "AWAITING_MOVE"
    RESOLVING_ACTION = "RESOLVING_ACTION"
    RESOLVING_CAPTURE = "RESOLVING_CAPTURE"
    CHECKING_FINISH = "CHECKING_FINISH"
    CHECKING_PLACEMENTS = "CHECKING_PLACEMENTS"
    EVALUATING_BONUS = "EVALUATING_BONUS"
    OPPORTUNITY_COMPLETE = "OPPORTUNITY_COMPLETE"
    MATCH_COMPLETE = "MATCH_COMPLETE"


class MatchStatus(str, Enum):
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    ABANDONED = "ABANDONED"


class TerminationReason(str, Enum):
    PLACEMENTS_DETERMINED = "PLACEMENTS_DETERMINED"
    TIME_LIMIT = "TIME_LIMIT"
    ADMIN = "ADMIN"
    NO_ACTIVE_TEAMS = "NO_ACTIVE_TEAMS"
    ABANDONED = "ABANDONED"
    ALL_OFFLINE = "ALL_OFFLINE"
    NO_PROGRESS = "NO_PROGRESS"
    WAITING_EXPIRED = "WAITING_EXPIRED"


class BonusSource(str, Enum):
    SIX = "SIX"
    OPPONENT_CAPTURE = "OPPONENT_CAPTURE"
    FRIENDLY_FIRE_CAPTURE = "FRIENDLY_FIRE_CAPTURE"
    FINISH = "FINISH"


class BonusPrimary(str, Enum):
    SIX = "SIX"
    CAPTURE = "CAPTURE"
    FINISH = "FINISH"


class CaptureKind(str, Enum):
    OPPONENT = "OPPONENT"
    FRIENDLY_FIRE = "FRIENDLY_FIRE"


class PlacementMethod(str, Enum):
    FINISHED = "FINISHED"
    REMAINING = "REMAINING"
    PROGRESS = "PROGRESS"
    ABANDONED = "ABANDONED"


@dataclass(frozen=True)
class Player:
    """A participant who controls their team's shared tokens on their turn.

    Elimination/abandonment is tracked per player so a duo teammate keeps
    playing when the other member is eliminated offline or abandons.
    """

    id: str
    display_name: str
    team_id: str
    seat: int  # 0 = first participant of the team (round 1), 1 = second (round 2)
    eliminated: bool = False
    elimination_reason: Optional[str] = None


@dataclass(frozen=True)
class Token:
    """A shared team token. Ownership is always the team, never a player."""

    id: str
    team_id: str
    index: int
    state: TokenState = TokenState.BASE
    progress: Optional[int] = None

    def is_finished(self) -> bool:
        return self.state == TokenState.FINISHED


@dataclass(frozen=True)
class Team:
    """An active team occupying one distinct house and owning four tokens."""

    id: str
    name: str
    house_index: int
    players: tuple[Player, ...]
    tokens: tuple[Token, ...]
    abandoned: bool = False

    @property
    def finished_count(self) -> int:
        return sum(1 for t in self.tokens if t.state == TokenState.FINISHED)

    @property
    def is_completed(self) -> bool:
        return all(t.state == TokenState.FINISHED for t in self.tokens) and len(self.tokens) > 0

    @property
    def active_players(self) -> tuple[Player, ...]:
        return tuple(p for p in self.players if not p.eliminated)

    @property
    def is_eliminated(self) -> bool:
        return bool(self.players) and not self.active_players

    @property
    def house_id(self) -> str:
        return DEFAULT_BOARD.houses[self.house_index].id

    def token(self, index: int) -> Token:
        return self.tokens[index]

    def with_tokens(self, tokens: tuple[Token, ...]) -> "Team":
        return replace(self, tokens=tokens)

    def replace_token(self, index: int, token: Token) -> "Team":
        updated = list(self.tokens)
        updated[index] = token
        return replace(self, tokens=tuple(updated))

    def mark_abandoned(self) -> "Team":
        return replace(self, abandoned=True)


@dataclass(frozen=True)
class PlacementRecord:
    place: int
    team_id: str
    method: PlacementMethod
    finished_tokens: int
    progress_score: int
    at_event_seq: int = 0

    def to_dict(self) -> dict:
        return {
            "place": self.place,
            "team_id": self.team_id,
            "method": self.method.value,
            "finished_tokens": self.finished_tokens,
            "progress_score": self.progress_score,
            "at_event_seq": self.at_event_seq,
        }


@dataclass(frozen=True)
class MatchConfiguration:
    """Match-level configuration that is fixed at match creation."""

    match_id: str
    seed: int
    friendly_fire: bool = False
    time_limit_seconds: int = 0
    reconnect_window_seconds: int = 60
    board_version: str = BOARD_VERSION
    # Missing values in pre-versioned persisted documents are legacy v1.
    dice_rng_version: int = LEGACY_DICE_RNG_VERSION

    def to_dict(self) -> dict:
        return {
            "match_id": self.match_id,
            "seed": self.seed,
            "friendly_fire": self.friendly_fire,
            "time_limit_seconds": self.time_limit_seconds,
            "reconnect_window_seconds": self.reconnect_window_seconds,
            "board_version": self.board_version,
            "dice_rng_version": self.dice_rng_version,
        }


@dataclass(frozen=True)
class GameState:
    """Complete, immutable authoritative state of one match."""

    match_id: str
    config: MatchConfiguration
    teams: tuple[Team, ...]
    active_house_indices: tuple[int, ...]
    team_order: tuple[str, ...]
    tie_break_order: tuple[str, ...]
    status: MatchStatus = MatchStatus.IN_PROGRESS
    phase: TurnPhase = TurnPhase.AWAITING_ROLL
    version: int = 1
    last_event_seq: int = 0
    rng_state: int = 0
    roll_count: int = 0
    round_number: int = 1
    current_team_id: str = ""
    current_player_id: str = ""
    opportunity_number: int = 1
    dice_value: Optional[int] = None
    consecutive_sixes: int = 0
    bonus_pending: bool = False
    placements: tuple[PlacementRecord, ...] = field(default_factory=tuple)
    termination_reason: Optional[str] = None
    termination_actor: Optional[str] = None

    # ------------------------------------------------------------------
    # lookups
    # ------------------------------------------------------------------
    def team(self, team_id: str) -> Team:
        for team in self.teams:
            if team.id == team_id:
                return team
        raise KeyError(f"Unknown team: {team_id}")

    def team_or_none(self, team_id: str) -> Optional[Team]:
        for team in self.teams:
            if team.id == team_id:
                return team
        return None

    def team_index(self, team_id: str) -> int:
        for idx, team in enumerate(self.teams):
            if team.id == team_id:
                return idx
        raise KeyError(f"Unknown team: {team_id}")

    def team_by_house(self, house_index: int) -> Optional[Team]:
        for team in self.teams:
            if team.house_index == house_index:
                return team
        return None

    @property
    def current_team(self) -> Optional[Team]:
        return self.team_or_none(self.current_team_id)

    @property
    def current_player(self) -> Optional[Player]:
        for team in self.teams:
            for player in team.players:
                if player.id == self.current_player_id:
                    return player
        return None

    def player(self, player_id: str) -> Optional[Player]:
        for team in self.teams:
            for player in team.players:
                if player.id == player_id:
                    return player
        return None

    def team_of_player(self, player_id: str) -> Optional[Team]:
        for team in self.teams:
            if any(p.id == player_id for p in team.players):
                return team
        return None

    def placement_for(self, team_id: str) -> Optional[PlacementRecord]:
        for record in self.placements:
            if record.team_id == team_id:
                return record
        return None

    def unplaced_teams(self) -> tuple[Team, ...]:
        placed_ids = {record.team_id for record in self.placements}
        return tuple(t for t in self.teams if t.id not in placed_ids)

    @property
    def is_complete(self) -> bool:
        return self.status in (MatchStatus.COMPLETED, MatchStatus.ABANDONED)

    @property
    def is_abandoned(self) -> bool:
        return self.status == MatchStatus.ABANDONED

    @property
    def eliminated_player_ids(self) -> tuple[str, ...]:
        return tuple(
            p.id for team in self.teams for p in team.players if p.eliminated
        )

    def with_teams(self, teams: list[Team] | tuple[Team, ...]) -> "GameState":
        return replace(self, teams=tuple(teams))


# ----------------------------------------------------------------------
# Progress scoring (used for deterministic placement ranking)
# ----------------------------------------------------------------------
def token_progress_score(token: Token, board: BoardConfiguration = DEFAULT_BOARD) -> int:
    """Normalized per-token progress score (monotonic, deterministic).

    * ``BASE`` -> ``0``
    * ``MAIN_TRACK`` at progress ``q`` -> ``q + 1`` (1..75)
    * ``HOME_LANE`` at progress ``q`` -> ``q + 1`` (76..82), i.e. ``N + 1 + j``
      including the two inserted extra home-path cells at progress 80 and 81
    * ``FINISHED`` -> ``finish_progress + 2`` (84)

    A finished token is intentionally worth more than the last home-path
    position (82) to reward completion, matching the documented D.5 formula.
    """
    if token.state == TokenState.BASE:
        return 0
    if token.state == TokenState.FINISHED:
        return board.finish_progress + 2
    if token.progress is None:
        return 0
    return token.progress + 1


def team_progress_score(team: Team, board: BoardConfiguration = DEFAULT_BOARD) -> int:
    return sum(token_progress_score(t, board) for t in team.tokens)


def team_to_dict(team: Team, board: BoardConfiguration = DEFAULT_BOARD) -> dict:
    house = board.houses[team.house_index]
    return {
        "id": team.id,
        "name": team.name,
        "house_index": team.house_index,
        "house_id": house.id,
        "house_name": house.name,
        "colour": house.colour,
        "colour_hex": house.colour_hex,
        "abandoned": team.abandoned,
        "completed": team.is_completed,
        "finished_count": team.finished_count,
        "progress_score": team_progress_score(team, board),
        "players": [
            {
                "id": p.id,
                "display_name": p.display_name,
                "team_id": p.team_id,
                "seat": p.seat,
                "eliminated": p.eliminated,
                "elimination_reason": p.elimination_reason,
            }
            for p in team.players
        ],
        "tokens": [
            {
                "id": t.id,
                "index": t.index,
                "team_id": t.team_id,
                "state": t.state.value,
                "progress": t.progress,
                "cell": (
                    board.main_cell(team.house_index, t.progress)
                    if t.state == TokenState.MAIN_TRACK and t.progress is not None
                    else None
                ),
            }
            for t in team.tokens
        ],
    }


def state_to_public_dict(state: GameState, board: BoardConfiguration = DEFAULT_BOARD) -> dict:
    """Plain-dict view of the state used by the API and frontend."""
    return {
        "match_id": state.match_id,
        "status": state.status.value,
        "phase": state.phase.value,
        "version": state.version,
        "last_event_seq": state.last_event_seq,
        "friendly_fire": state.config.friendly_fire,
        "time_limit_seconds": state.config.time_limit_seconds,
        "reconnect_window_seconds": state.config.reconnect_window_seconds,
        "board_version": state.config.board_version,
        "round_number": state.round_number,
        "opportunity_number": state.opportunity_number,
        "current_team_id": state.current_team_id,
        "current_player_id": state.current_player_id,
        "dice_value": state.dice_value,
        "consecutive_sixes": state.consecutive_sixes,
        "bonus_pending": state.bonus_pending,
        "placements": [p.to_dict() for p in state.placements],
        "termination_reason": state.termination_reason,
        "termination_actor": state.termination_actor,
        "eliminated_player_ids": list(state.eliminated_player_ids),
        "teams": [team_to_dict(team, board) for team in state.teams],
        "active_house_indices": list(state.active_house_indices),
        "team_order": list(state.team_order),
        "roll_count": state.roll_count,
    }
