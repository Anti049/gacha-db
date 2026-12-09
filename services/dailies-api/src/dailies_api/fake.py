"""A stand-in orchestrator for local development and tests (``DAILIES_FAKE=1``): no VM, no games. A run
"plays" each game for a few seconds, posts the same webhooks the real one would, and fails the games listed
in DAILIES_FAKE_FAIL with a tiny screenshot. Labelled sample behaviour, never real results."""

from __future__ import annotations

import asyncio
import base64
import os
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

from .models import Current, FarmTarget, GameResult, Run, VmState
from .webhook import WebhookSender

# A 1×1 grey PNG: enough for the planner to show and attach.
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABc3UBGAAAAABJRU5ErkJggg==")

# The one tool with a stamina-target mapping in the fake (9B.7); real mappings live with each tool.
TARGET_TOOLS = {"ZenlessZoneZero-OneDragon", "March7thAssistant", "ok-ww"}


class FakeVm:
    backend = "libvirt"

    def __init__(self) -> None:
        self._state: VmState = "stopped"

    async def state(self) -> VmState:
        return self._state

    async def start(self) -> None:
        self._state = "running"

    async def stop(self) -> None:
        self._state = "stopped"

    async def force_stop(self) -> None:
        self._state = "stopped"


class FakeOrchestrator:
    def __init__(self, vm: FakeVm, shots: Path, webhook: WebhookSender | None = None, seconds_per_game: float = 3.0, fail: set[str] | None = None):
        self.vm = vm
        self.shots = shots
        self.webhook = webhook
        self.seconds = seconds_per_game
        self.fail = fail if fail is not None else set(filter(None, os.environ.get("DAILIES_FAKE_FAIL", "").split(",")))
        self.history: list[Run] = []
        self._current: Current | None = None
        self._task: asyncio.Task | None = None
        self.targets: dict[str, FarmTarget] = {}

    def current(self) -> Current | None:
        return self._current

    def next_run(self) -> datetime | None:
        return (datetime.now(UTC) + timedelta(days=1)).replace(hour=4, minute=30, second=0, microsecond=0)

    def runs(self, limit: int) -> list[Run]:
        return list(reversed(self.history))[:limit]

    async def _emit(self, event: dict) -> None:
        if self.webhook:
            await self.webhook.send(event)

    async def start_run(self, games: list[str], tasks: dict[str, bool], trigger: str) -> str:
        if self._current:
            raise RuntimeError("a run is already going")
        run = Run(id=uuid.uuid4().hex[:12], started_at=datetime.now(UTC), result="running", trigger=trigger)
        self.history.append(run)
        self._current = Current(id=run.id, started_at=run.started_at)
        self._task = asyncio.create_task(self._play(run, games, tasks))
        return run.id

    async def _play(self, run: Run, games: list[str], tasks: dict[str, bool]) -> None:
        await self._emit({"type": "run.started", "runId": run.id, "trigger": run.trigger})
        await self.vm.start()
        await self._emit({"type": "vm.state", "vm": "running"})
        try:
            for game in games:
                assert self._current
                self._current.game = game
                self._current.step = "update" if tasks.get("update") else "dailies"
                await asyncio.sleep(self.seconds)
                if game in self.fail:
                    name = f"{game}-failed.png"
                    (self.shots / run.id).mkdir(parents=True, exist_ok=True)
                    (self.shots / run.id / name).write_bytes(PNG)
                    r = GameResult(game=game, result="failed", duration_s=int(self.seconds), error="Sample failure (DAILIES_FAKE_FAIL)", screenshots=[name])
                    await self._emit({"type": "game.failed", "runId": run.id, "game": game, "error": r.error, "screenshots": r.screenshots})
                else:
                    r = GameResult(game=game, result="ok", duration_s=int(self.seconds))
                    await self._emit({"type": "game.finished", "runId": run.id, "game": game, "result": "ok", "durationS": r.duration_s})
                run.games.append(r)
            failed = [g for g in run.games if g.result == "failed"]
            run.result = "ok" if not failed else ("failed" if len(failed) == len(run.games) else "partial")
        except asyncio.CancelledError:
            run.result = "stopped"
        finally:
            run.finished_at = datetime.now(UTC)
            self._current = None
            await self.vm.stop()
            await self._emit({"type": "vm.state", "vm": "stopped"})
            await self._emit({"type": "run.finished", "runId": run.id, "result": run.result})

    async def stop_run(self) -> None:
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

    def screenshot(self, run_id: str, name: str) -> Path | None:
        p = self.shots / run_id / name
        return p if p.is_file() else None

    async def set_target(self, tool: str, target: FarmTarget) -> bool:
        if tool not in TARGET_TOOLS:
            return False
        self.targets[tool] = target
        return True
