"""The orchestrator's HTTP API (9B.3). Every route needs ``Authorization: Bearer <DAILIES_TOKEN>``, compared
in constant time. Publish the port only on the Docker network the planner uses."""

from __future__ import annotations

import re
import secrets

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.responses import FileResponse, JSONResponse

from .models import Config, FarmTarget, PauseRequest, Run, RunRequest, Status
from .ports import ConfigStore, Orchestrator, VmController

SAFE_NAME = re.compile(r"^[\w.-]{1,120}$")


def create_app(orchestrator: Orchestrator, vm: VmController, store: ConfigStore, token: str) -> FastAPI:
    app = FastAPI(title="gacha-dailies API", version="1")

    def auth(authorization: str = Header(default="")) -> None:
        # No token configured means the API is off, not open.
        if not token or not secrets.compare_digest(authorization.encode(), f"Bearer {token}".encode()):
            raise HTTPException(401, "unauthorized")

    deps = [Depends(auth)]
    dump = {"by_alias": True, "mode": "json"}

    @app.get("/status", dependencies=deps)
    async def status() -> JSONResponse:
        s = Status(vm=await vm.state(), backend=vm.backend, current=orchestrator.current(), next_run=orchestrator.next_run(), paused_until=store.paused_until())
        return JSONResponse(s.model_dump(**dump))

    @app.post("/runs", dependencies=deps)
    async def start_run(body: RunRequest) -> JSONResponse:
        if orchestrator.current():
            raise HTTPException(409, "a run is already going")
        enabled = [g for g, c in store.load().games.items() if c.enabled]
        games = list(body.games) or enabled
        if not games:
            raise HTTPException(400, "no games enabled")
        try:
            run_id = await orchestrator.start_run(games, body.tasks, body.trigger)
        except RuntimeError as e:
            raise HTTPException(409, str(e)) from e
        return JSONResponse({"id": run_id}, status_code=202)

    @app.post("/runs/current/stop", dependencies=deps, status_code=204)
    async def stop_run() -> None:
        if not orchestrator.current():
            raise HTTPException(409, "nothing is running")
        await orchestrator.stop_run()

    @app.get("/runs", dependencies=deps)
    async def runs(limit: int = Query(default=20, ge=1, le=100)) -> JSONResponse:
        return JSONResponse([Run.model_validate(r).model_dump(**dump) for r in orchestrator.runs(limit)])

    @app.get("/runs/{run_id}/screenshots/{name}", dependencies=deps)
    async def screenshot(run_id: str, name: str) -> FileResponse:
        if not SAFE_NAME.match(run_id) or not SAFE_NAME.match(name) or not name.endswith(".png"):
            raise HTTPException(400, "bad name")
        path = orchestrator.screenshot(run_id, name)
        if not path or not path.is_file():
            raise HTTPException(404, "no such screenshot")
        return FileResponse(path, media_type="image/png")

    @app.post("/vm/{action}", dependencies=deps)
    async def vm_power(action: str) -> JSONResponse:
        actions = {"start": vm.start, "stop": vm.stop, "force-stop": vm.force_stop}
        if action not in actions:
            raise HTTPException(404, "unknown action")
        await actions[action]()
        return JSONResponse({"vm": await vm.state()})

    @app.get("/config", dependencies=deps)
    async def get_config() -> JSONResponse:
        return JSONResponse(store.load().model_dump(**dump))

    @app.put("/config", dependencies=deps)
    async def put_config(body: Config) -> JSONResponse:
        store.save(body)
        return JSONResponse(store.load().model_dump(**dump))

    @app.post("/pause", dependencies=deps)
    async def pause(body: PauseRequest) -> JSONResponse:
        store.set_pause(body.until)
        return JSONResponse({"pausedUntil": body.until.isoformat()})

    @app.delete("/pause", dependencies=deps, status_code=204)
    async def resume() -> None:
        store.set_pause(None)

    @app.put("/tools/{tool}/target", dependencies=deps, status_code=204)
    async def set_target(tool: str, body: FarmTarget) -> None:
        if not await orchestrator.set_target(tool, body):
            raise HTTPException(404, f"{tool} has no stamina-target mapping")

    return app
