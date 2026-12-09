"""HoYoLAB sidecar: a thin, stateless HTTP wrapper around genshin.py.
Cookies arrive with every request and are never written anywhere. Passwords are used once, inside a
sign-in session, and dropped. Every route but /health needs `Authorization: Bearer $SIDECAR_TOKEN`.

Run:  SIDECAR_TOKEN=dev uv run uvicorn sidecar.main:app --app-dir src --port 8787
Set SIDECAR_FAKE=1 to serve canned sample data without contacting HoYoLAB (UI work, demos, tests).
"""

from __future__ import annotations

import os
import secrets
from contextlib import asynccontextmanager
from importlib.metadata import version

import genshin  # noqa: F401 - imported first so a broken install fails at start
from fastapi import Depends, FastAPI, Header, HTTPException

from . import fake
from .common import WithCookies, client
from .errors import install_handlers

TOKEN = os.environ.get("SIDECAR_TOKEN", "")
FAKE = os.environ.get("SIDECAR_FAKE") == "1"


@asynccontextmanager
async def lifespan(_: FastAPI):
    if not TOKEN:
        raise RuntimeError("Set SIDECAR_TOKEN (the same value as the worker's SIDECAR_TOKEN).")
    yield


app = FastAPI(title="hoyo-sidecar", docs_url=None, redoc_url=None, lifespan=lifespan)
install_handlers(app)


def auth(authorization: str = Header("")) -> None:
    # Constant-time compare so the token cannot be guessed byte by byte. The env is read per call so
    # tests can set it after import.
    token = os.environ.get("SIDECAR_TOKEN", "")
    if not token or not secrets.compare_digest(authorization.encode(), f"Bearer {token}".encode()):
        raise HTTPException(401)


@app.get("/health")
async def health() -> dict:
    # genshin.__version__ is stale in 1.7.32's package; the installed distribution's metadata is right.
    return {"ok": True, "genshin": version("genshin"), "fake": FAKE}


@app.post("/accounts", dependencies=[Depends(auth)])
async def accounts(body: WithCookies) -> list[dict]:
    """Every game account linked to this HoYoLAB login (game, uid, server, level). Also proves the cookies work."""
    if FAKE:
        return fake.ACCOUNTS
    accs = await client(body).get_game_accounts()
    return [
        {
            "game": getattr(a.game, "value", str(a.game)),
            "uid": a.uid,
            "server": a.server,
            "serverName": a.server_name,
            "nickname": a.nickname,
            "level": a.level,
        }
        for a in accs
    ]


# Routers are imported last: they import `auth` from this module.
from . import daily, login, zzz

app.include_router(zzz.router, dependencies=[Depends(auth)])
app.include_router(daily.router, dependencies=[Depends(auth)])
app.include_router(login.router, dependencies=[Depends(auth)])
