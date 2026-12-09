"""The request and response shapes of the API (docs/dailies-api.md). The planner's TypeScript client in
packages/server/src/dailies.ts uses the same field names (camelCase on the wire)."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.alias_generators import to_camel

VmState = Literal["running", "stopped", "starting", "stopping", "unknown"]
GameId = Literal["zzz", "genshin", "hsr", "wuwa"]


class Wire(BaseModel):
    """camelCase JSON on the wire, snake_case in Python."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class Current(Wire):
    id: str
    game: str | None = None
    step: str | None = None
    started_at: datetime


class Status(Wire):
    vm: VmState
    backend: Literal["libvirt", "truenas"]
    current: Current | None = None
    next_run: datetime | None = None
    paused_until: datetime | None = None


class GameResult(Wire):
    game: str
    result: Literal["ok", "failed", "skipped", "running"]
    duration_s: int | None = None
    error: str | None = None
    screenshots: list[str] = Field(default_factory=list)


class Run(Wire):
    id: str
    started_at: datetime
    finished_at: datetime | None = None
    result: Literal["running", "ok", "partial", "failed", "stopped"]
    trigger: str = "schedule"
    error: str | None = None
    games: list[GameResult] = Field(default_factory=list)


class RunRequest(Wire):
    games: list[GameId] = Field(default_factory=list)
    """Empty: every enabled game."""
    tasks: dict[str, bool] = Field(default_factory=dict)
    """One-off tasks for this run, e.g. {"update": true} after maintenance."""
    trigger: str = "planner"


class GameConfig(Wire):
    enabled: bool = True
    tasks: dict[str, bool] = Field(default_factory=dict)
    timeout_min: int = Field(default=45, ge=5, le=240)


class Config(Wire):
    run_at: str = "04:30"
    retries: int = Field(default=1, ge=0, le=5)
    games: dict[str, GameConfig] = Field(default_factory=dict)

    @field_validator("run_at")
    @classmethod
    def _hhmm(cls, v: str) -> str:
        h, _, m = v.partition(":")
        if not (h.isdigit() and m.isdigit() and 0 <= int(h) < 24 and 0 <= int(m) < 60 and len(m) == 2):
            raise ValueError("run_at is HH:MM")
        return v


class PauseRequest(Wire):
    until: datetime


class FarmTarget(Wire):
    """What a tool should spend stamina on, from the planner's farming plan (9B.7)."""

    game: str
    activity: str
    material: str = ""
    runs: int = Field(default=0, ge=0)
