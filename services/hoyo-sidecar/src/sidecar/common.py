"""Request bodies and the per-request genshin.py client, shared by every router."""

from __future__ import annotations

import os
from datetime import datetime
from typing import Any

import genshin
from pydantic import BaseModel


class WithCookies(BaseModel):
    cookies: dict[str, str]
    uid: int | None = None


def client(body: WithCookies, game: genshin.Game | None = None) -> genshin.Client:
    """A fresh client per request; English text so parsers see one language."""
    c = genshin.Client(body.cookies, lang="en-us", game=game)
    if body.uid and game:
        c.uids[game] = body.uid
    return c


def fake_mode() -> bool:
    return os.environ.get("SIDECAR_FAKE") == "1"


def value(x: Any) -> Any:
    """Enum → its value; anything else unchanged (genshin.py keeps unknown enum values as plain strings)."""
    return getattr(x, "value", x)


def iso(d: datetime | None) -> str | None:
    return d.isoformat() if d else None
