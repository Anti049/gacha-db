"""Sign-in sessions. HoYoLAB email + password sign-in can stop twice: for a Geetest captcha and, on a new
device, for an email code. A browser must solve both, so each sign-in runs as a background task that pauses
at those points; three routes drive it:

  POST /login/start       {email, password}       → done | captcha | email_code
  POST /login/captcha     {login_id, result}      → done | captcha | email_code
  POST /login/email-code  {login_id, code}        → done | captcha

The password lives only inside the task and is dropped when it ends. Sessions end on done, on error and
after 10 minutes. Only cookies leave this module.
"""

from __future__ import annotations

import asyncio
import secrets
import time
from dataclasses import dataclass, field
from typing import Any

import genshin
from fastapi import APIRouter
from genshin.models.auth.geetest import SessionMMT, SessionMMTResult, SessionMMTv4, SessionMMTv4Result
from genshin.models.auth.verification import ActionTicket
from pydantic import BaseModel

from . import fake
from .common import fake_mode
from .errors import SidecarError, code_for, detail_for

router = APIRouter()
SESSION_TTL_S = 600
# How long a route waits for the task to reach its next pause before answering "pending".
STEP_WAIT_S = 60


@dataclass
class LoginSession:
    id: str
    created: float = field(default_factory=time.monotonic)
    state: str = "running"  # running | captcha | email_code | done | error
    mmt: dict | None = None
    cookies: dict[str, str] | None = None
    error: tuple[str, str] | None = None
    task: asyncio.Task | None = None
    # The task waits on this for the browser's answer (captcha result or email code).
    answer: asyncio.Future | None = None
    # Set whenever the state changes, so a route can wait for the next pause.
    changed: asyncio.Event = field(default_factory=asyncio.Event)
    mmt_kind: type | None = None


SESSIONS: dict[str, LoginSession] = {}


def _expire() -> None:
    now = time.monotonic()
    for sid, s in list(SESSIONS.items()):
        if now - s.created > SESSION_TTL_S:
            if s.task and not s.task.done():
                s.task.cancel()
            SESSIONS.pop(sid, None)


def _set(s: LoginSession, state: str) -> None:
    s.state = state
    s.changed.set()


async def _ask(s: LoginSession, state: str, mmt: Any = None) -> Any:
    """Pause the task: publish what the browser needs, then wait for its answer."""
    s.answer = asyncio.get_running_loop().create_future()
    if mmt is not None:
        s.mmt = mmt.model_dump(mode="json")
        s.mmt_kind = type(mmt)
    _set(s, state)
    return await s.answer


# Private genshin.py methods the email-code step needs. tests/test_login.py fails if any disappears.
PRIVATE_LOGIN_METHODS = ("_app_login", "_send_verification_email", "_verify_email")


async def app_login_flow(c: genshin.Client, s: LoginSession, email: str, password: str) -> dict[str, str]:
    """genshin.py's login_with_app_password, step for step, with the browser in place of its local server
    and console prompt."""
    device_id = c.generate_app_device_id()

    async def attempt(**extra: Any) -> Any:
        return await c._app_login(email, password, device_id=device_id, **extra)

    result = await attempt()
    if isinstance(result, (SessionMMT, SessionMMTv4)):
        result = await attempt(mmt_result=await _ask(s, "captcha", result))
    if isinstance(result, ActionTicket):
        mmt = await c._send_verification_email(result)
        if mmt:
            await c._send_verification_email(result, mmt_result=await _ask(s, "captcha", mmt))
        code = await _ask(s, "email_code")
        await c._verify_email(code, result)
        result = await attempt(ticket=result)
    # App sign-in returns an stoken; exchange it for the ltoken and cookie_token the other routes use.
    cookies = {k: str(v) for k, v in result.to_dict().items() if v}
    cookies.update(await genshin.fetch_cookie_with_stoken_v2(cookies, token_types=[2, 4]))
    return cookies


async def _run(s: LoginSession, email: str, password: str) -> None:
    try:
        s.cookies = await app_login_flow(genshin.Client(lang="en-us"), s, email, password)
        _set(s, "done")
    except asyncio.CancelledError:
        raise
    except Exception as e:  # noqa: BLE001 - reported to the browser as a code
        s.error = (code_for(e), detail_for(e))
        _set(s, "error")


async def _reply(s: LoginSession) -> dict:
    """Wait for the task's next pause or end, then describe it."""
    try:
        await asyncio.wait_for(s.changed.wait(), STEP_WAIT_S)
    except TimeoutError:
        return {"status": "pending", "login_id": s.id}
    s.changed.clear()
    if s.state == "done":
        SESSIONS.pop(s.id, None)
        return {"status": "done", "cookies": s.cookies}
    if s.state == "error":
        SESSIONS.pop(s.id, None)
        code, detail = s.error or ("upstream_error", "")
        raise SidecarError(code, detail)
    if s.state == "captcha":
        return {"status": "captcha", "login_id": s.id, "mmt": s.mmt}
    return {"status": s.state, "login_id": s.id}


def _session(login_id: str, expect: str) -> LoginSession:
    _expire()
    s = SESSIONS.get(login_id)
    if not s:
        raise SidecarError("login_expired", "This sign-in has expired. Start again.")
    if s.state != expect or not s.answer or s.answer.done():
        raise SidecarError("login_wrong_step", f"This sign-in is waiting for {s.state}, not {expect}.")
    return s


class StartReq(BaseModel):
    email: str
    password: str


@router.post("/login/start")
async def start(body: StartReq) -> dict:
    if fake_mode():
        return {"status": "done", "cookies": fake.COOKIES}
    _expire()
    s = LoginSession(id=secrets.token_urlsafe(16))
    SESSIONS[s.id] = s
    s.task = asyncio.create_task(_run(s, body.email, body.password))
    return await _reply(s)


class CaptchaReq(BaseModel):
    login_id: str
    # geetest v3: geetest_challenge, geetest_validate, geetest_seccode; v4: lot_number, pass_token, gen_time, captcha_output
    result: dict[str, str]


@router.post("/login/captcha")
async def captcha(body: CaptchaReq) -> dict:
    s = _session(body.login_id, "captcha")
    sid = (s.mmt or {}).get("session_id")
    try:
        if s.mmt_kind is SessionMMTv4:
            res: Any = SessionMMTv4Result(
                session_id=sid, captcha_id=(s.mmt or {}).get("captcha_id"), **body.result
            )
        else:
            res = SessionMMTResult(session_id=sid, **body.result)
    except Exception as e:
        raise SidecarError("captcha_failed", f"Captcha result incomplete: {e}") from e
    _set(s, "running")
    s.changed.clear()
    assert s.answer is not None
    s.answer.set_result(res)
    return await _reply(s)


class EmailCodeReq(BaseModel):
    login_id: str
    code: str


@router.post("/login/email-code")
async def email_code(body: EmailCodeReq) -> dict:
    s = _session(body.login_id, "email_code")
    _set(s, "running")
    s.changed.clear()
    assert s.answer is not None
    s.answer.set_result(body.code.strip())
    return await _reply(s)
