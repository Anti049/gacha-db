"""A JSON-file ConfigStore: writes go to a temp file in the same folder and replace the original atomically,
so a crash mid-write never leaves a half-written config."""

from __future__ import annotations

import json
import os
import tempfile
from datetime import datetime
from pathlib import Path

from .models import Config


class JsonConfigStore:
    def __init__(self, path: Path, defaults: Config | None = None):
        self.path = path
        self.defaults = defaults or Config()

    def _read(self) -> dict:
        try:
            return json.loads(self.path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {}

    def _write(self, data: dict) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=self.path.parent, prefix=".config-", suffix=".json")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=2)
            os.replace(tmp, self.path)
        except BaseException:
            Path(tmp).unlink(missing_ok=True)
            raise

    def load(self) -> Config:
        data = self._read().get("config")
        return Config.model_validate(data) if data else self.defaults

    def save(self, config: Config) -> None:
        data = self._read()
        data["config"] = config.model_dump(by_alias=True)
        self._write(data)

    def paused_until(self) -> datetime | None:
        v = self._read().get("pausedUntil")
        return datetime.fromisoformat(v) if v else None

    def set_pause(self, until: datetime | None) -> None:
        data = self._read()
        data["pausedUntil"] = until.isoformat() if until else None
        self._write(data)
