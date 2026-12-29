"""Structured domain events emitted by accepted engine transitions."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


class EventType:
    MATCH_STARTED = "MatchStarted"
    PLAYER_SCHEDULED = "PlayerScheduled"
    TURN_STARTED = "TurnStarted"
    PHASE_CHANGED = "PhaseChanged"
    DICE_ROLLED = "DiceRolled"
    TOKEN_EXITED_BASE = "TokenExitedBase"
    TOKEN_MOVED = "TokenMoved"
    TOKEN_ENTERED_HOME_LANE = "TokenEnteredHomeLane"
    TOKEN_FINISHED = "TokenFinished"
    TOKEN_CAPTURED = "TokenCaptured"
    FRIENDLY_FIRE_CAPTURE = "FriendlyFireCapture"
    BONUS_GRANTED = "BonusGranted"
    TURN_FORFEITED = "TurnForfeited"
    OPPORTUNITY_ENDED = "OpportunityEnded"
    PLAYER_SKIPPED = "PlayerSkipped"
    PLAYER_ELIMINATED = "PlayerEliminated"
    PLAYER_ABANDONED = "PlayerAbandoned"
    TEAM_ABANDONED = "TeamAbandoned"
    TEAM_COMPLETED = "TeamCompleted"
    TEAM_PLACED = "TeamPlaced"
    MATCH_FINISHED = "MatchFinished"
    MATCH_ABANDONED = "MatchAbandoned"


@dataclass(frozen=True)
class DomainEvent:
    """One serializable event in the authoritative match stream."""

    seq: int
    type: str
    payload: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {"seq": self.seq, "type": self.type, "payload": self.payload}

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "DomainEvent":
        return cls(seq=int(data["seq"]), type=str(data["type"]), payload=dict(data.get("payload", {})))


class EventEmitter:
    """Small helper that assigns monotonically increasing event sequences."""

    def __init__(self, last_seq: int) -> None:
        self._seq = last_seq
        self.events: list[DomainEvent] = []

    def emit(self, event_type: str, **payload: Any) -> DomainEvent:
        self._seq += 1
        event = DomainEvent(seq=self._seq, type=event_type, payload=payload)
        self.events.append(event)
        return event

    @property
    def last_seq(self) -> int:
        return self._seq

    def next_seq(self) -> int:
        """Preview the sequence number of the next event without consuming it."""
        return self._seq + 1
