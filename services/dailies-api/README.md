# dailies-api

The HTTP API and webhook sender that the gacha-dailies orchestrator exposes to Gacha Planner (Phase 9B).
The contract is described in [`docs/dailies-api.md`](../../docs/dailies-api.md).

This package is a **reference implementation**: copy `src/dailies_api` into gacha-dailies (or install it
from this folder), implement the three protocols in `ports.py` with your existing VM controller, scheduler
and run history, and call `create_app(orchestrator, vm, store, token)`. Nothing here talks to a VM or a
game by itself.

For developing the planner without the VM there is a stand-in orchestrator. It "plays" each game for a few
seconds and posts the same webhooks as the real one. Runs are sample data, never real results.

```bash
uv sync
DAILIES_FAKE=1 DAILIES_TOKEN=dev \
DAILIES_WEBHOOK_URL=http://localhost:8788/hooks/dailies DAILIES_WEBHOOK_SECRET=devsecret \
DAILIES_FAKE_FAIL=hsr \
  uv run uvicorn dailies_api.main:app --app-dir src --port 8790
uv run pytest && uv run ruff check .
```

Then set `DAILIES_URL=http://localhost:8790`, `DAILIES_TOKEN=dev` and `DAILIES_WEBHOOK_SECRET=devsecret` in
the planner's `.env`.
