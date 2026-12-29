"""Team-aware two-round scheduler (independent from movement logic).

Schedule shape for active teams ``A, B, ...`` in team order::

    Round 1: A[seat 0], B[seat 0], ...
    Round 2: A[seat 1], B[seat 1], ...

A solo team's ``seat 1`` is the same player, so that player receives one
separate scheduled opportunity in each round.  A duo team's seat order is
seeded once at match creation and never recalculated.  Teams that complete or
are abandoned are skipped in all future slots; eliminated players are skipped
individually so a surviving duo teammate keeps playing.  The cyclic ordering
is never recomputed from scratch mid-round, which keeps advancement
deterministic.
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
    return not team.abandoned and not team.is_completed and bool(team.active_players)


def player_for_round(team: Team, round_number: int) -> Player:
    if round_number not in (1, 2):
        raise ValueError("round_number must be 1 or 2")
    if len(team.players) == 1:
        return team.players[0]
    return team.players[round_number - 1]


def slot_eligible(team: Team, round_number: int) -> bool:
    """Is this specific seat/round opportunity still playable?"""
    if not is_eligible(team):
        return False
    return not player_for_round(team, round_number).eliminated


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
    eligible_ids = {t.id for t in teams}
    for round_number in (1, 2):
        for team in state.teams:
            if team.id in eligible_ids and slot_eligible(team, round_number):
                return ScheduledSlot(
                    team.id, player_for_round(team, round_number).id, round_number
                )
    return None


def next_slot(state: GameState) -> ScheduledSlot | None:
    """Compute the next scheduled opportunity after the current one ends.

    Searches forward in the stable cyclic order (round 1 teams in team order,
    then round 2 teams in team order), skipping completed/abandoned teams and
    individually eliminated players.  When the cycle is exhausted it wraps
    deterministically.
    """
    teams = eligible_teams(state)
    if not teams:
        return None
    eligible_ids = {t.id for t in teams}
    order = list(state.teams)
    count = len(order)
    if count == 0:
        return None
    try:
        current_index = next(i for i, t in enumerate(order) if t.id == state.current_team_id)
    except StopIteration:
        current_index = -1
    current_round = state.round_number if state.round_number in (1, 2) else 1
    current_slot_index = (current_round - 1) * count + current_index

    for offset in range(1, 2 * count + 1):
        slot_index = (current_slot_index + offset) % (2 * count)
        round_number = slot_index // count + 1
        team = order[slot_index % count]
        if team.id in eligible_ids and slot_eligible(team, round_number):
            return ScheduledSlot(
                team.id, player_for_round(team, round_number).id, round_number
            )
    return None


def build_schedule(state: GameState, cycles: int = 1) -> list[ScheduledSlot]:
    """Return the full upcoming schedule for inspection/tests.

    Starts from the current opportunity and advances ``cycles`` complete
    two-round cycles without mutating the state.  Only currently eligible
    teams and non-eliminated seats are included; used for UI previews and
    schedule verification.
    """
    teams = eligible_teams(state)
    if not teams:
        return []
    order = list(teams)
    schedule: list[ScheduledSlot] = []
    for _ in range(cycles):
        for round_number in (1, 2):
            for team in order:
                if slot_eligible(team, round_number):
                    schedule.append(
                        ScheduledSlot(
                            team.id,
                            player_for_round(team, round_number).id,
                            round_number,
                        )
                    )
    return schedule


def current_slot(state: GameState) -> ScheduledSlot | None:
    if not state.current_team_id or not state.current_player_id:
        return None
    return ScheduledSlot(state.current_team_id, state.current_player_id, state.round_number)
