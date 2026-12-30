"""Pydantic request schemas and simple response helpers for matches API."""

from __future__ import annotations

from typing import Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class SeatSpec(BaseModel):
    """A planned seat in a private room. ``player_id`` None means an open seat.

    ``is_bot`` reserves the seat for an AI-controlled player (single-player
    team or one half of a duo team); the server generates its player id.
    """

    player_id: Optional[str] = Field(default=None, max_length=64)
    display_name: Optional[str] = Field(default=None, max_length=40)
    is_bot: bool = False

    @model_validator(mode="after")
    def validate_bot_seat(self) -> "SeatSpec":
        if self.is_bot and self.player_id:
            raise ValueError("Bot seats cannot specify a player_id")
        return self


class TeamConfigRequest(BaseModel):
    name: Optional[str] = Field(default=None, max_length=40)
    house: Optional[Union[str, int]] = None
    players: list[SeatSpec] = Field(min_length=1, max_length=2)


class CreateMatchRequest(BaseModel):
    """Create a private room (invite-code lobby)."""

    name: Optional[str] = Field(default=None, max_length=60)
    mode: Literal["private"] = "private"
    friendly_fire: bool = False
    time_limit_seconds: int = Field(default=0, ge=0, le=86400)
    assignment_mode: Literal["MANUAL", "RANDOM"] = "MANUAL"
    host_display_name: Optional[str] = Field(default=None, max_length=40)
    teams: list[TeamConfigRequest] = Field(min_length=2, max_length=6)

    @model_validator(mode="after")
    def validate_manual_houses(self) -> "CreateMatchRequest":
        if self.assignment_mode == "MANUAL" and any(team.house is None for team in self.teams):
            raise ValueError("Every team must select a house in MANUAL assignment mode")
        return self


class JoinMatchRequest(BaseModel):
    invite_code: str = Field(min_length=1, max_length=16)
    team_id: Optional[str] = None
    seat: Optional[int] = Field(default=None, ge=0, le=1)
    display_name: Optional[str] = Field(default=None, max_length=40)

    @field_validator("invite_code")
    @classmethod
    def _normalize_code(cls, value: str) -> str:
        return value.strip().upper()


class ActionRequest(BaseModel):
    """Base for idempotent, optionally version-guarded player actions."""

    model_config = ConfigDict(extra="forbid")

    client_action_id: str = Field(min_length=1, max_length=128)
    expected_version: Optional[int] = Field(default=None, ge=1)


class RollRequest(ActionRequest):
    pass


class MoveRequest(ActionRequest):
    token_index: int = Field(ge=0, le=3)
    route: Optional[str] = Field(default=None, max_length=20)


class SkipRequest(ActionRequest):
    pass


class AbandonRequest(ActionRequest):
    team_id: Optional[str] = Field(default=None, max_length=64)


class CancelMatchRequest(BaseModel):
    """Optional host-supplied reason recorded with the cancellation."""

    model_config = ConfigDict(extra="forbid")

    reason: Optional[str] = Field(default=None, max_length=200)


class TerminateRequest(ActionRequest):
    reason: Literal["ADMIN"] = "ADMIN"


class AddBotRequest(BaseModel):
    """Add one AI player to an open seat in a LOBBY room (host only)."""

    team_id: Optional[str] = Field(default=None, max_length=64)
    seat: Optional[int] = Field(default=None, ge=0, le=1)
    display_name: Optional[str] = Field(default=None, max_length=40)


class EnqueueRequest(BaseModel):
    """Public matchmaking entry. H-1 balanced houses are assigned by the server."""

    team_count: int = Field(default=2, ge=2, le=6)
    friendly_fire: bool = False
    time_limit_seconds: int = Field(default=0, ge=0, le=86400)
    display_name: Optional[str] = Field(default=None, max_length=40)
