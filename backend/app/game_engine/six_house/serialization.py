"""Serialization of domain state to/from JSON-safe dictionaries."""

from __future__ import annotations

from typing import Any

from .board import DEFAULT_BOARD, BoardConfiguration
from .dice import LEGACY_DICE_RNG_VERSION
from .invariants import validate_state
from .models import (
    GameState,
    MatchConfiguration,
    MatchStatus,
    PlacementMethod,
    PlacementRecord,
    Player,
    Team,
    Token,
    TokenState,
    TurnPhase,
)


def config_to_dict(config: MatchConfiguration) -> dict[str, Any]:
    return config.to_dict()


def config_from_dict(data: dict[str, Any]) -> MatchConfiguration:
    return MatchConfiguration(
        match_id=str(data["match_id"]),
        seed=int(data["seed"]),
        friendly_fire=bool(data.get("friendly_fire", False)),
        time_limit_seconds=int(data.get("time_limit_seconds", 0)),
        reconnect_window_seconds=int(data.get("reconnect_window_seconds", 60)),
        board_version=str(data.get("board_version", DEFAULT_BOARD.version)),
        dice_rng_version=int(data.get("dice_rng_version", LEGACY_DICE_RNG_VERSION)),
    )


def state_to_dict(state: GameState) -> dict[str, Any]:
    """Convert state to a plain, JSON-safe dict for persistence/transport."""
    return {
        "match_id": state.match_id,
        "config": config_to_dict(state.config),
        "teams": [
            {
                "id": team.id,
                "name": team.name,
                "house_index": team.house_index,
                "abandoned": team.abandoned,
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
                        "team_id": t.team_id,
                        "index": t.index,
                        "state": t.state.value,
                        "progress": t.progress,
                    }
                    for t in team.tokens
                ],
            }
            for team in state.teams
        ],
        "active_house_indices": list(state.active_house_indices),
        "team_order": list(state.team_order),
        "tie_break_order": list(state.tie_break_order),
        "status": state.status.value,
        "phase": state.phase.value,
        "version": state.version,
        "last_event_seq": state.last_event_seq,
        "rng_state": state.rng_state,
        "roll_count": state.roll_count,
        "round_number": state.round_number,
        "current_team_id": state.current_team_id,
        "current_player_id": state.current_player_id,
        "opportunity_number": state.opportunity_number,
        "dice_value": state.dice_value,
        "consecutive_sixes": state.consecutive_sixes,
        "bonus_pending": state.bonus_pending,
        "placements": [
            {
                "place": p.place,
                "team_id": p.team_id,
                "method": p.method.value,
                "finished_tokens": p.finished_tokens,
                "progress_score": p.progress_score,
                "at_event_seq": p.at_event_seq,
            }
            for p in state.placements
        ],
        "termination_reason": state.termination_reason,
        "termination_actor": state.termination_actor,
    }


def state_from_dict(data: dict[str, Any]) -> GameState:
    """Restore state and validate all invariants."""
    teams: list[Team] = []
    for t in data["teams"]:
        players = tuple(
            Player(
                id=str(p["id"]),
                display_name=str(p.get("display_name", p["id"])),
                team_id=str(p["team_id"]),
                seat=int(p["seat"]),
                eliminated=bool(p.get("eliminated", False)),
                elimination_reason=p.get("elimination_reason"),
            )
            for p in t["players"]
        )
        tokens = tuple(
            Token(
                id=str(tok["id"]),
                team_id=str(tok["team_id"]),
                index=int(tok["index"]),
                state=TokenState(tok["state"]),
                progress=(int(tok["progress"]) if tok.get("progress") is not None else None),
            )
            for tok in t["tokens"]
        )
        teams.append(
            Team(
                id=str(t["id"]),
                name=str(t.get("name", t["id"])),
                house_index=int(t["house_index"]),
                players=players,
                tokens=tokens,
                abandoned=bool(t.get("abandoned", False)),
            )
        )
    placements = tuple(
        PlacementRecord(
            place=int(p["place"]),
            team_id=str(p["team_id"]),
            method=PlacementMethod(p["method"]),
            finished_tokens=int(p["finished_tokens"]),
            progress_score=int(p["progress_score"]),
            at_event_seq=int(p.get("at_event_seq", 0)),
        )
        for p in data.get("placements", [])
    )
    state = GameState(
        match_id=str(data["match_id"]),
        config=config_from_dict(data["config"]),
        teams=tuple(teams),
        active_house_indices=tuple(int(i) for i in data["active_house_indices"]),
        team_order=tuple(str(t) for t in data["team_order"]),
        tie_break_order=tuple(str(t) for t in data["tie_break_order"]),
        status=MatchStatus(data["status"]),
        phase=TurnPhase(data["phase"]),
        version=int(data["version"]),
        last_event_seq=int(data["last_event_seq"]),
        rng_state=int(data["rng_state"]),
        roll_count=int(data["roll_count"]),
        round_number=int(data["round_number"]),
        current_team_id=str(data["current_team_id"]),
        current_player_id=str(data["current_player_id"]),
        opportunity_number=int(data["opportunity_number"]),
        dice_value=(int(data["dice_value"]) if data.get("dice_value") is not None else None),
        consecutive_sixes=int(data["consecutive_sixes"]),
        bonus_pending=bool(data["bonus_pending"]),
        placements=placements,
        termination_reason=data.get("termination_reason"),
        termination_actor=data.get("termination_actor"),
    )
    validate_state(state)
    return state


def state_to_json_dict(state: GameState, board: BoardConfiguration = DEFAULT_BOARD) -> dict:
    """Legacy hook kept for callers that only need persisted state."""
    _ = board
    return state_to_dict(state)
