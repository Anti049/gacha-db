"""The three-step sign-in with a fake client: captcha, then email code, then cookies; plus expiry and the
private genshin.py methods the email step depends on."""

import asyncio

import genshin
import pytest
from conftest import AUTH
from genshin.models.auth.cookie import AppLoginResult
from genshin.models.auth.geetest import SessionMMT
from genshin.models.auth.verification import ActionTicket

from sidecar import login


def test_private_methods_still_exist():
    # A genshin.py upgrade that renames these must fail here, not in someone's sign-in.
    for name in login.PRIVATE_LOGIN_METHODS:
        assert callable(getattr(genshin.Client, name, None)), name


@pytest.fixture
def fake_flow(monkeypatch):
    """_app_login answers: captcha first, then an email ticket, then success."""
    steps = []

    async def app_login(self, email, password, *, device_id, mmt_result=None, ticket=None, **kw):
        steps.append(("login", bool(mmt_result), bool(ticket)))
        if not mmt_result and not ticket:
            return SessionMMT(new_captcha=1, success=1, challenge="ch", gt="gt", session_id="sid")
        if mmt_result and not ticket:
            return ActionTicket(risk_ticket="rt", verify_str={"ticket": "t", "verify_type": "email"})
        return AppLoginResult(stoken="st", ltuid_v2="1", ltmid_v2="m", account_id_v2="1", account_mid_v2="m")

    async def send_email(self, ticket, *, mmt_result=None):
        steps.append(("email_sent",))

    async def verify(self, code, ticket):
        steps.append(("verify", code))
        if code != "123456":
            raise genshin.errors.GenshinException({"retcode": -3205, "message": "bad code"})

    async def tokens(cookies, *, token_types):
        return {"ltoken_v2": "lt", "cookie_token_v2": "ct"}

    monkeypatch.setattr(genshin.Client, "_app_login", app_login)
    monkeypatch.setattr(genshin.Client, "_send_verification_email", send_email)
    monkeypatch.setattr(genshin.Client, "_verify_email", verify)
    monkeypatch.setattr(genshin, "fetch_cookie_with_stoken_v2", tokens)
    return steps


def test_captcha_then_email_code_then_cookies(api, fake_flow):
    r = api.post("/login/start", json={"email": "a@b.c", "password": "pw"}, headers=AUTH).json()
    assert r["status"] == "captcha" and r["mmt"]["gt"] == "gt"
    r2 = api.post(
        "/login/captcha",
        json={
            "login_id": r["login_id"],
            "result": {"geetest_challenge": "c", "geetest_validate": "v", "geetest_seccode": "s"},
        },
        headers=AUTH,
    ).json()
    assert r2["status"] == "email_code"
    r3 = api.post(
        "/login/email-code", json={"login_id": r["login_id"], "code": "123456"}, headers=AUTH
    ).json()
    assert r3["status"] == "done"
    assert r3["cookies"] == {
        "stoken": "st",
        "ltuid_v2": "1",
        "ltmid_v2": "m",
        "account_id_v2": "1",
        "account_mid_v2": "m",
        "ltoken_v2": "lt",
        "cookie_token_v2": "ct",
    }
    assert r["login_id"] not in login.SESSIONS
    # The password never appears in any reply.
    assert "pw" not in str([r, r2, r3])


def test_wrong_step_and_unknown_session(api, fake_flow):
    r = api.post("/login/start", json={"email": "a@b.c", "password": "pw"}, headers=AUTH).json()
    bad = api.post("/login/email-code", json={"login_id": r["login_id"], "code": "1"}, headers=AUTH)
    assert bad.status_code == 422 and bad.json()["error"] == "login_wrong_step"
    gone = api.post("/login/email-code", json={"login_id": "nope", "code": "1"}, headers=AUTH)
    assert gone.json()["error"] == "login_expired"


def test_wrong_password(api, monkeypatch):
    async def app_login(self, *a, **kw):
        raise genshin.errors.AccountLoginFail({"retcode": -3208, "message": "wrong"})

    monkeypatch.setattr(genshin.Client, "_app_login", app_login)
    r = api.post("/login/start", json={"email": "a@b.c", "password": "pw"}, headers=AUTH)
    assert r.status_code == 422 and r.json()["error"] == "login_failed"


def test_sessions_expire(api, fake_flow, monkeypatch):
    r = api.post("/login/start", json={"email": "a@b.c", "password": "pw"}, headers=AUTH).json()
    monkeypatch.setattr(login, "SESSION_TTL_S", -1)
    gone = api.post(
        "/login/captcha",
        json={
            "login_id": r["login_id"],
            "result": {"geetest_challenge": "c", "geetest_validate": "v", "geetest_seccode": "s"},
        },
        headers=AUTH,
    )
    assert gone.json()["error"] == "login_expired"
    asyncio.run(asyncio.sleep(0))
