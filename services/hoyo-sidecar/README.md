# hoyo-sidecar

A thin, stateless HTTP wrapper around [genshin.py](https://github.com/thesadru/genshin.py) 1.7.32 for everything
that needs a HoYoLAB account: sign-in, ZZZ roster / notes / endgame / calendar, check-in, codes and Mimo.
Cookies arrive with each request and are never stored here; the worker keeps them sealed with `APP_SECRET`.

```bash
uv sync
SIDECAR_TOKEN=dev uv run uvicorn sidecar.main:app --app-dir src --port 8787 --reload
SIDECAR_FAKE=1 SIDECAR_TOKEN=dev uv run uvicorn sidecar.main:app --app-dir src --port 8787   # sample data, no HoYoLAB
uv run pytest && uv run ruff check .
```

Sign in from a terminal before the web UI exists (solve the captcha in the page it opens):

```bash
cd src && uv run python -m sidecar.login_cli | bun ../../../apps/worker/src/cli.ts import-hoyolab
```

Error replies are HTTP 422 `{"error": code, "detail": text}`; the codes are listed in `src/sidecar/errors.py`.
