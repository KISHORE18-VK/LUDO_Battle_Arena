"""Team-aware two-round scheduler (independent from movement logic).

Schedule shape for active teams ``A, B, ...`` in team order::

    Round 1: A[seat 0], B[seat 0], ...
    Round 2: A[seat 1], B[seat 1], ...

A solo team's ``seat 1`` is the same player, so that player receives one
separate scheduled opportunity in each round.  A duo team's seat order is
seeded once at match creation and never recalculated.  Teams that complete or
are abandoned are skipped in all future slots; the cyclic team order is never
recomputed from scratch mid-round, which keeps advancement deterministic.
"""

from __future__ import annotations

from dataclasses import dataclass

from .models import GameState, Player, Team


@dataclass(frozen=True)
class ScheduledSlot:
    team_id: str
    player_id: str
    round_number: int


def is_eligible(team: Team) -> bool:
    """May this team receive future scheduled opportunities?"""
    return not team.abandoned and not team.is_completed


def player_for_round(team: Team, round_number: int) -> Player:
    if round_number not in (1, 2):
        raise ValueError("round_number must be 1 or 2")
    if len(team.players) == 1:
        return team.players[0]
    return team.players[round_number - 1]


def eligible_teams(state: GameState) -> list[Team]:
    """Eligible teams in stable team order (including placed-but-unfinished teams absent)."""
    placed_ids = {p.team_id for p in state.placements}
    return [
        team
        for team in state.teams
        if is_eligible(team) and team.id not in placed_ids
    ]


def initial_slot(state: GameState) -> ScheduledSlot | None:
    teams = eligible_teams(state)
    if not teams:
        return None
    first = teams[0]
    return ScheduledSlot(first.id, player_for_round(first, 1).id, 1)


def next_slot(state: GameState) -> ScheduledSlot | None:
    """Compute the next scheduled opportunity after the current one ends.

    Searches forward in stable team order for the next eligible team.  When
    the current round is exhausted, the next round begins from the first
    eligible team (or wraps back to round 1 after round 2).
    """
    teams = eligible_teams(state)
    if not teams:
        return None
    eligible_ids = {t.id for t in teams}

    order = list(state.teams)
    try:
        current_index = next(i for i, t in enumerate(order) if t.id == state.current_team_id)
    except StopIteration:
        current_index = -1

    if state.round_number == 1:
        for team in order[current_index + 1 :]:
            if team.id in eligible_ids:
                return ScheduledSlot(team.id, player_for_round(team, 1).id, 1)
        first = teams[0]
        return ScheduledSlot(first.id, player_for_round(first, 2).id, 2)

    # Current round is round 2.
    for team in order[current_index + 1 :]:
        if team.id in eligible_ids:
            return ScheduledSlot(team.id, player_for_round(team, 2).id, 2)
    first = teams[0]
    return ScheduledSlot(first.id, player_for_round(first, 1).id, 1)


def build_schedule(state: GameState, cycles: int = 1) -> list[ScheduledSlot]:
    """Return the full upcoming schedule for inspection/tests.

    Starts from the current opportunity and advances ``cycles`` complete
    two-round cycles without mutating the state.  Only currently eligible
    teams are included; used for UI previews and schedule verification.
    """
    teams = eligible_teams(state)
    if not teams:
        return []
    order = list(teams)
    schedule: list[ScheduledSlot] = []
    for _ in range(cycles):
        for team in order:
            schedule.append(ScheduledSlot(team.id, player_for_round(team, 1).id, 1))
        for team in order:
            schedule.append(ScheduledSlot(team.id, player_for_round(team, 2).id, 2))
    return schedule


def current_slot(state: GameState) -> ScheduledSlot | None:
    if not state.current_team_id or not state.current_player_id:
        return None
    return ScheduledSlot(state.current_team_id, state.current_player_id, state.round_number)
