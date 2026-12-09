"""genshin.py exceptions → stable error codes. The TypeScript side switches on the code and never parses
Python exception text. Every error reply is HTTP 422 with {"error": code, "detail": text}."""

from __future__ import annotations

import genshin
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


class SidecarError(Exception):
    """An error with a code the app understands."""

    def __init__(self, code: str, detail: str = "") -> None:
        super().__init__(detail or code)
        self.code = code
        self.detail = detail or code


# Order matters: subclasses before their parents (AlreadyClaimed is a GenshinException, and so on).
ERROR_CODES: list[tuple[type[BaseException], str]] = [
    (genshin.errors.InvalidCookies, "cookies_expired"),
    (genshin.errors.AlreadyClaimed, "already_claimed"),
    (genshin.errors.DailyGeetestTriggered, "captcha_required"),
    (genshin.errors.RedemptionClaimed, "code_claimed"),
    (genshin.errors.RedemptionCooldown, "code_cooldown"),
    (genshin.errors.RedemptionInvalid, "code_invalid"),
    (genshin.errors.AccountLoginFail, "login_failed"),
    (genshin.errors.AccountDoesNotExist, "login_failed"),
    (genshin.errors.VerificationCodeRateLimited, "code_rate_limited"),
    (genshin.errors.GeetestError, "captcha_failed"),
    (genshin.errors.DataNotPublic, "data_not_public"),
    (genshin.errors.AuthkeyTimeout, "authkey_expired"),
    (genshin.errors.InvalidAuthkey, "authkey_invalid"),
    (genshin.errors.TooManyRequests, "rate_limited"),
    (genshin.errors.VisitsTooFrequently, "rate_limited"),
]


def code_for(e: BaseException) -> str:
    if isinstance(e, SidecarError):
        return e.code
    for cls, code in ERROR_CODES:
        if isinstance(e, cls):
            return code
    return "upstream_error"


def detail_for(e: BaseException) -> str:
    if isinstance(e, SidecarError):
        return e.detail
    if isinstance(e, genshin.errors.GenshinException):
        return f"HoYoLAB {e.retcode}: {e.msg or e}"
    return f"{type(e).__name__}: {e}"


def install_handlers(app: FastAPI) -> None:
    """Every exception a route raises becomes {"error", "detail"} with HTTP 422 (401 stays for the token check)."""

    @app.exception_handler(SidecarError)
    async def _sidecar(_: Request, e: SidecarError) -> JSONResponse:
        return JSONResponse(status_code=422, content={"error": e.code, "detail": e.detail})

    @app.exception_handler(genshin.errors.GenshinException)
    async def _genshin(_: Request, e: genshin.errors.GenshinException) -> JSONResponse:
        return JSONResponse(status_code=422, content={"error": code_for(e), "detail": detail_for(e)})
