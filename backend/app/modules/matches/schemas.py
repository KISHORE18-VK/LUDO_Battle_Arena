"""Pydantic request schemas and simple response helpers for matches API."""

from __future__ import annotations

from typing import Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field, field_validator


class SeatSpec(BaseModel):
    """A planned seat in a private room. ``player_id`` None means an open seat."""

    player_id: Optional[str] = Field(default=None, max_length=64)
    display_name: Optional[str] = Field(default=None, max_length=40)


class TeamConfigRequest(BaseModel):
    name: Optional[str] = Field(default=None, max_length=40)
    house: Union[str, int]
    players: list[SeatSpec] = Field(min_length=1, max_length=2)


class CreateMatchRequest(BaseModel):
    """Create a private room (invite-code lobby)."""

    name: Optional[str] = Field(default=None, max_length=60)
    mode: Literal["private"] = "private"
    friendly_fire: bool = False
    time_limit_seconds: int = Field(default=5400, ge=1, le=86400)
    host_display_name: Optional[str] = Field(default=None, max_length=40)
    teams: list[TeamConfigRequest] = Field(min_length=2, max_length=6)


class JoinMatchRequest(BaseModel):
    invite_code: str = Field(min_length=1, max_length=16)
    team_id: Optional[str] = None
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


class TerminateRequest(ActionRequest):
    reason: Literal["ADMIN"] = "ADMIN"


class EnqueueRequest(BaseModel):
    """Public matchmaking entry. H-1 balanced houses are assigned by the server."""

    team_count: int = Field(default=2, ge=2, le=6)
    friendly_fire: bool = False
    time_limit_seconds: int = Field(default=5400, ge=1, le=86400)
    display_name: Optional[str] = Field(default=None, max_length=40)
