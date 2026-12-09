"""Entry point. ``DAILIES_FAKE=1`` serves the stand-in orchestrator (for developing the planner without the
VM). In gacha-dailies, call ``create_app`` with your own controller, orchestrator and config store instead.

    DAILIES_FAKE=1 DAILIES_TOKEN=dev uv run uvicorn dailies_api.main:app --app-dir src --port 8790
"""

from __future__ import annotations

import os
from pathlib import Path

from .app import create_app
from .fake import FakeOrchestrator, FakeVm
from .models import Config, GameConfig
from .store import JsonConfigStore
from .webhook import WebhookSender

DATA = Path(os.environ.get("DAILIES_DATA", "./data"))
# What the fake's config starts as: the four games and the tasks each tool offers.
DEFAULTS = Config(
    games={
        "zzz": GameConfig(tasks={"daily-activity": True, "battery": True, "scratch-card": True, "video-store": True}),
        "genshin": GameConfig(tasks={"commissions": True, "resin": True, "teapot": False}),
        "hsr": GameConfig(tasks={"daily-training": True, "trailblaze-power": True, "simulated-universe": False}),
        "wuwa": GameConfig(tasks={"daily-activity": True, "waveplates": True}),
    }
)


def build():
    if os.environ.get("DAILIES_FAKE") != "1":
        raise SystemExit("Set DAILIES_FAKE=1 for the stand-in, or call create_app() from gacha-dailies with your controller.")
    url, secret = os.environ.get("DAILIES_WEBHOOK_URL"), os.environ.get("DAILIES_WEBHOOK_SECRET")
    hook = WebhookSender(url, secret, DATA / "outbox.sqlite") if url and secret else None
    vm = FakeVm()
    return create_app(FakeOrchestrator(vm, DATA / "screenshots", hook), vm, JsonConfigStore(DATA / "config.json", DEFAULTS), os.environ.get("DAILIES_TOKEN", ""))


app = build() if os.environ.get("DAILIES_FAKE") == "1" else None
