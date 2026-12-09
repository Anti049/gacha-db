"""Webhooks to the planner (9B.4): JSON bodies signed with HMAC-SHA256 of the raw body using
DAILIES_WEBHOOK_SECRET, sent as ``X-Signature: sha256=<hex>``. Undelivered events stay in a SQLite outbox
and are retried; the planner also polls /status every 5 minutes, so a missed event only delays an update."""

from __future__ import annotations

import hashlib
import hmac
import json
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

import httpx


def sign(secret: str, body: bytes) -> str:
    return "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


def now_iso() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


class WebhookSender:
    def __init__(self, url: str, secret: str, outbox: Path, client: httpx.AsyncClient | None = None):
        self.url = url
        self.secret = secret
        self.client = client or httpx.AsyncClient(timeout=10)
        outbox.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(outbox)
        self.db.execute("CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY, body TEXT NOT NULL, tries INT NOT NULL DEFAULT 0)")
        self.db.commit()

    async def send(self, event: dict) -> bool:
        """Queues the event, then tries to deliver everything queued (oldest first)."""
        event = {"at": now_iso(), **event}
        self.db.execute("INSERT INTO outbox (body) VALUES (?)", (json.dumps(event),))
        self.db.commit()
        return await self.flush()

    async def flush(self) -> bool:
        """Delivers queued events in order; stops at the first failure so order is kept. True when empty."""
        for row_id, body in self.db.execute("SELECT id, body FROM outbox ORDER BY id").fetchall():
            # Re-stamp `at` on retry: the planner refuses bodies older than 5 minutes (replay protection).
            data = {**json.loads(body), "at": now_iso()}
            raw = json.dumps(data).encode()
            try:
                res = await self.client.post(self.url, content=raw, headers={"content-type": "application/json", "x-signature": sign(self.secret, raw)})
                ok = res.status_code < 300
            except httpx.HTTPError:
                ok = False
            if not ok:
                self.db.execute("UPDATE outbox SET tries = tries + 1 WHERE id = ?", (row_id,))
                self.db.commit()
                return False
            self.db.execute("DELETE FROM outbox WHERE id = ?", (row_id,))
            self.db.commit()
        return True
