[← Phase 3 — Worker and scheduler](05-phase-3-worker-and-scheduler.md) · [Contents](README.md) · [Phase 5 — The engine (teams, odds, plans, farming) →](07-phase-5-the-engine.md)

# Phase 4 — HoYoLAB sidecar (sign-in, roster, check-in, codes)

**On this page:** [4.1 Why a sidecar](#41-why-a-sidecar) · [4.2 Create the project](#42-create-the-project) · [4.3 Error codes](#43-error-codes) · [4.4 Service skeleton — `src/sidecar/main.py`](#44-service-skeleton--srcsidecarmainpy) · [4.5 ZZZ data — `src/sidecar/zzz.py`](#45-zzz-data--srcsidecarzzzpy) · [4.6 Daily tasks — `src/sidecar/daily.py`](#46-daily-tasks--srcsidecardailypy) · [4.7 Sign-in sessions — `src/sidecar/login.py`](#47-sign-in-sessions--srcsidecarloginpy) · [4.8 Command-line sign-in (works before the UI exists)](#48-command-line-sign-in-works-before-the-ui-exists) · [4.9 Encrypted cookie storage — `packages/db/src/secrets.ts`](#49-encrypted-cookie-storage--packagesdbsrcsecretsts) · [4.10 Add the account jobs](#410-add-the-account-jobs) · [4.11 Tests and CI](#411-tests-and-ci) · [Done when](#done-when)

Phase 4 adds a small Python service that does everything needing a HoYoLAB account, plus the TypeScript side that stores encrypted cookies and calls it. The service wraps genshin.py 1.7.32. At the end your real ZZZ roster, Mindscapes and W-Engines are in the database, and check-in and code redemption run on schedule. The sign-in screen comes in [Phase 6](08-phase-6-web-app.md); this phase proves everything from the command line.

## 4.1 Why a sidecar

genshin.py already handles HoYoLAB's request signing (the DS header), cookie formats, Geetest captcha data, email verification, check-in, codes, Mimo and the Battle Chronicle endpoints, and its maintainers follow API changes. Re-implementing that in TypeScript would be the most fragile part of the app. The sidecar is stateless: it never stores cookies. The worker sends the decrypted cookies with each request over the private Docker network, authenticated with `SIDECAR_TOKEN`.

## 4.2 Create the project

```bash
cd services
uv init hoyo-sidecar --app --python 3.12
cd hoyo-sidecar
uv add "genshin==1.7.32" fastapi "uvicorn[standard]" pydantic
uv add --dev pytest pytest-asyncio ruff httpx
```

Pin genshin.py exactly: it calls private HoYoLAB endpoints that change, and an unplanned upgrade should never happen in a rebuild. Upgrade on purpose, run the tests in 4.10, then bump the pin.

Add to `pyproject.toml`:

```toml
[tool.ruff]
line-length = 110
[tool.pytest.ini_options]
asyncio_mode = "auto"
```

Layout:

```text
services/hoyo-sidecar/
├─ src/sidecar/
│  ├─ main.py        FastAPI app, auth dependency, routes
│  ├─ login.py       sign-in sessions (captcha + email code steps)
│  ├─ zzz.py         roster, notes, endgame, calendars
│  ├─ daily.py       check-in, codes, Mimo
│  └─ errors.py      genshin.py exceptions → stable error codes
├─ tests/
└─ pyproject.toml
```

## 4.3 Error codes

The TypeScript side should never parse Python exception text. `errors.py` maps genshin.py exceptions to fixed codes returned as `{"error": code, "detail": str}` with HTTP 422:

| genshin.py exception | Code | What the app does |
| --- | --- | --- |
| `InvalidCookies` | `cookies_expired` | Mark account `reauth`, alert “sign in again” |
| `AlreadyClaimed` | `already_claimed` | Check-in counts as success |
| `DailyGeetestTriggered` | `captcha_required` | Check-in alert with a link to claim by hand |
| `RedemptionClaimed` | `code_claimed` | Mark the code redeemed for this account |
| `RedemptionCooldown` | `code_cooldown` | Retry after 6 s |
| `AccountLoginFail`, `AccountDoesNotExist` | `login_failed` | Show the error on the sign-in form |
| `VerificationCodeRateLimited` | `code_rate_limited` | Ask the user to wait |
| `GeetestError` | `captcha_failed` | Restart the captcha step |
| anything else | `upstream_error` | Log, mark source degraded |

## 4.4 Service skeleton — `src/sidecar/main.py`

```python
"""HoYoLAB sidecar: a thin, stateless HTTP wrapper around genshin.py.
Cookies arrive with every request and are never written anywhere."""
import os
import secrets
import genshin
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel
from .errors import install_handlers

app = FastAPI(title="hoyo-sidecar", docs_url=None, redoc_url=None)
install_handlers(app)

TOKEN = os.environ["SIDECAR_TOKEN"]

def auth(authorization: str = Header("")) -> None:
    # Constant-time compare so the token cannot be guessed byte by byte.
    if not secrets.compare_digest(authorization, f"Bearer {TOKEN}"):
        raise HTTPException(401)

class WithCookies(BaseModel):
    cookies: dict[str, str]
    uid: int | None = None

def client(body: WithCookies, game: genshin.Game | None = None) -> genshin.Client:
    """A fresh client per request; English text so parsers see one language."""
    c = genshin.Client(body.cookies, lang="en-us", game=game)
    if body.uid and game:
        c.uids[game] = body.uid
    return c

@app.get("/health")
async def health() -> dict:
    return {"ok": True, "genshin": genshin.__version__}

@app.post("/accounts", dependencies=[Depends(auth)])
async def accounts(body: WithCookies) -> list[dict]:
    """Every game account linked to this HoYoLAB login (game, uid, server, level)."""
    accs = await client(body).get_game_accounts()
    return [{"game": a.game.value, "uid": a.uid, "server": a.server, "nickname": a.nickname, "level": a.level} for a in accs]
```

Run it: `SIDECAR_TOKEN=dev uv run uvicorn sidecar.main:app --app-dir src --port 8787 --reload`.

## 4.5 ZZZ data — `src/sidecar/zzz.py`

| Route | genshin.py call | Returns |
| --- | --- | --- |
| `POST /zzz/roster` | `get_zzz_agents()`, then `get_zzz_agent_info(ids)` in batches of 10 | Per agent: id, level, rank (Mindscape), W-Engine id, level and refinement, Drive Discs with main and sub stats, skill levels |
| `POST /zzz/notes` | `get_zzz_notes()` | Battery charge and recovery time, Engagement, Ridu Weekly, scratch card, video store |
| `POST /zzz/shiyu` | `get_shiyu_defense()` (current and previous) | Floors, teams used, times, rating |
| `POST /zzz/deadly-assault` | `get_deadly_assault()` | Bosses, teams, scores |
| `POST /zzz/calendar` | `get_zzz_gacha_calendar()`, `get_zzz_event_calendar()` | Official banner and event calendar as the game shows it |
| `POST /gacha-log` | `signal_history(authkey=…)` | Every signal search, all banner types |

Return plain JSON with your own field names (`model_dump()` then pick the fields), so a genshin.py model rename only breaks this one file. Check field names against the installed version with `uv run python -c "import genshin, inspect; print(inspect.signature(genshin.Client.get_zzz_agent_info))"` before writing each mapper.

The gacha log needs an `authkey` from the game's signal history page URL, not your cookies. The app asks you to paste that URL once and extracts `authkey` from it; it lasts about 24 hours, so the import is a manual “import now” action plus automatic use while it is valid.

## 4.6 Daily tasks — `src/sidecar/daily.py`

| Route | genshin.py call | Notes |
| --- | --- | --- |
| `POST /checkin` | `claim_daily_reward(game=…)` | One call per linked game. Returns the reward name and amount. `already_claimed` is success. |
| `POST /checkin/status` | `get_reward_info(game=…)` | Signed today, days signed this month |
| `POST /redeem` | `redeem_code(code, uid=…, game=…)` | Wait 6 s between codes (HoYoLAB cooldown) |
| `POST /mimo` | `get_mimo_tasks`, `finish_mimo_task`, `claim_mimo_task_reward`, `get_mimo_point_count` | Finishes only the tasks that need no in-game action, then claims |

## 4.7 Sign-in sessions — `src/sidecar/login.py`

HoYoLAB sign-in with email and password can stop twice: for a Geetest captcha and, on a new device, for an email code. A browser has to solve both, so the sidecar keeps each sign-in as a short-lived session (10 minutes, in memory) and exposes three steps:

1. `POST /login/start {email, password}` — starts `client.login_with_password(email, password, geetest_solver=solver)` in a background task. The `solver` callback receives the `SessionMMT` (captcha data), stores it on the session and awaits an `asyncio.Future`. The route waits until either the login finishes or the captcha data arrives, then returns `{"status": "done", "cookies": {…}}` or `{"status": "captcha", "login_id": …, "mmt": {gt, challenge, new_captcha, …}}`.
2. `POST /login/captcha {login_id, result}` — the browser's Geetest result (`geetest_challenge`, `geetest_validate`, `geetest_seccode`) becomes a `SessionMMTResult` and resolves the future. The route waits again and returns `done`, another `captcha`, or `email_code`.
3. `POST /login/email-code {login_id, code}` — only when HoYoLAB asks for email verification. genshin.py's public `login_with_app_password` reads this code from a console prompt, so the sidecar uses the same steps it uses internally (`_app_login`, `_send_verification_email`, `_verify_email`), with the code from the request. These are private methods: wrap them in one function with a test, so a genshin.py upgrade that renames them fails the test, not your sign-in.

The password is used only inside `/login/start` and dropped; only the resulting cookies (`ltuid_v2`, `ltoken_v2`, `cookie_token_v2`, `account_id_v2`, `account_mid_v2`, `ltmid_v2`) go back to the caller. Sessions are deleted on `done`, on error and after 10 minutes.

## 4.8 Command-line sign-in (works before the UI exists)

To use your real account now, add `src/sidecar/login_cli.py`:

```python
"""Dev-only sign-in. With no geetest_solver, genshin.py opens a local page on port 5000
where you solve the captcha yourself. Prints the cookies as JSON for the worker's import command."""
import asyncio, getpass, json
import genshin

async def main() -> None:
    email = input("HoYoLAB email: ")
    password = getpass.getpass("Password: ")
    result = await genshin.Client().login_with_password(email, password)
    print(json.dumps(result.to_dict()))

asyncio.run(main())
```

Run `uv run python -m sidecar.login_cli` from `src/`, solve the captcha in the browser it points you to, and pipe the JSON into the worker import command ([4.9](#49-encrypted-cookie-storage--packagesdbsrcsecretsts)). Never commit or paste that output anywhere.

## 4.9 Encrypted cookie storage — `packages/db/src/secrets.ts`

```ts
// AES-256-GCM encryption for account secrets, keyed by APP_SECRET (32 random bytes, base64).
// Output layout: 12-byte IV, then ciphertext with its 16-byte auth tag. Web and worker both use this.
const keyBytes = Uint8Array.from(atob(process.env.APP_SECRET ?? ''), (c) => c.charCodeAt(0));
if (keyBytes.length !== 32) throw new Error('APP_SECRET must be 32 bytes, base64-encoded');
const key = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function seal(value: unknown): Promise<Uint8Array> {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const data = new TextEncoder().encode(JSON.stringify(value));
	const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
	return new Uint8Array([...iv, ...ct]);
}

export async function open<T>(blob: Uint8Array): Promise<T> {
	const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: blob.slice(0, 12) }, key, blob.slice(12));
	return JSON.parse(new TextDecoder().decode(pt)) as T;
}
```

Export it as `@gp/db/secrets`. Losing `APP_SECRET` means signing in again, nothing more; back it up with the rest of `.env`.

Then add the worker side:

- `apps/worker/src/sidecar.ts` — a typed client: `call<T>(path, body)` posts JSON to `SIDECAR_URL` with `authorization: Bearer ${SIDECAR_TOKEN}` and turns `{error}` replies into a `SidecarError` with the code from 4.3.
- `cli.ts import-hoyolab` — reads the cookie JSON from stdin, calls `/accounts`, and creates one `accounts` row per linked game with `provider = 'hoyolab'`, the uid and the sealed cookies.

## 4.10 Add the account jobs

Now that the sidecar exists, add these rows to `apps/worker/src/jobs.ts` (cadences from 3.1). Each loops over `accounts` with `provider = 'hoyolab'` and `status = 'ok'`, opens the cookies and calls the sidecar.

| Job | Calls | Writes |
| --- | --- | --- |
| `roster` | `/zzz/roster` | `roster` rows (`source = 'hoyolab'`), `domain_events` `roster.changed` when a new agent or Mindscape appears |
| `notes` | `/zzz/notes` | `profiles.settings.notes` cache for the Today page |
| `endgame` | `/zzz/shiyu`, `/zzz/deadly-assault` | a new `endgame_runs` table (add it to the schema now, then generate and migrate) |
| `checkin` | `/checkin` per linked game | `checkins` row, `checkin.done` or `checkin.failed` event |
| `codes` (extend) | `/redeem` for each code without a success row for that account | `redeemed` table (add now), `code.redeemed` event |
| `news` (extend) | `/zzz/calendar` with any one account | Banner and event records with `source = 'hoyolab-calendar'`, `confidence = 'official'`; add it first in the `banners` and `events` precedence |

On `cookies_expired`, set the account's status to `reauth` and emit `account.reauth`.

## 4.11 Tests and CI

- Unit tests with a fake genshin client (monkeypatch the methods) for every route, every error mapping, and the three-step login session including timeout.
- One test that imports the private email-verification methods by name and fails if any is missing.
- A manual live check script (`tests/live_check.py`, skipped in CI) that reads cookies from an env var and calls each read-only route.

Add a job to `.github/workflows/ci.yml`:

```yaml
  sidecar:
    runs-on: ubuntu-latest
    defaults: { run: { working-directory: services/hoyo-sidecar } }
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v6
      - run: uv sync --frozen
      - run: uv run ruff check .
      - run: uv run pytest
```

## Done when

- [ ] Command-line sign-in plus `import-hoyolab` creates your ZZZ account row with sealed cookies (open the SQLite file: the `secret` column is unreadable bytes).
- [ ] The `roster` job fills `roster` with every agent you own, with the right Mindscape and W-Engine.
- [ ] The `checkin` job claims today's reward, and a second run reports `already_claimed` as success.
- [ ] A new code from the codes job is redeemed automatically on the next run.
- [ ] The three-step login session passes its tests with a fake client; the UI for it is [Phase 6](08-phase-6-web-app.md).
- [ ] Python CI is green.

---

[← Phase 3 — Worker and scheduler](05-phase-3-worker-and-scheduler.md) · [Contents](README.md) · [Phase 5 — The engine (teams, odds, plans, farming) →](07-phase-5-the-engine.md)
