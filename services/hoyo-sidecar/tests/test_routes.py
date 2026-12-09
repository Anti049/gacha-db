"""Routes with genshin.py's client methods replaced by stand-ins shaped like 1.7.32's models. No network."""

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace as NS

import genshin
from conftest import AUTH
from genshin.models import zzz

from sidecar import zzz as zroutes

COOKIES = {"cookies": {"ltuid_v2": "1", "ltoken_v2": "x"}, "uid": 1300000001}


def test_token_required(api):
    assert api.post("/accounts", json=COOKIES).status_code == 401
    assert api.post("/accounts", json=COOKIES, headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert api.get("/health").json()["ok"] is True


def test_accounts(api, monkeypatch):
    async def accounts(self):
        return [
            NS(
                game=genshin.Game.ZZZ,
                uid=1300000001,
                server="prod_gf_us",
                server_name="America",
                nickname="P",
                level=60,
            )
        ]

    monkeypatch.setattr(genshin.Client, "get_game_accounts", accounts)
    r = api.post("/accounts", json=COOKIES, headers=AUTH)
    assert r.json() == [
        {
            "game": "nap",
            "uid": 1300000001,
            "server": "prod_gf_us",
            "serverName": "America",
            "nickname": "P",
            "level": 60,
        }
    ]


def test_expired_cookies_map_to_a_code(api, monkeypatch):
    async def boom(self):
        raise genshin.errors.InvalidCookies({"retcode": -100, "message": "Please login"})

    monkeypatch.setattr(genshin.Client, "get_game_accounts", boom)
    r = api.post("/accounts", json=COOKIES, headers=AUTH)
    assert r.status_code == 422 and r.json()["error"] == "cookies_expired"


def test_roster_batches_of_ten_and_falls_back(api, monkeypatch):
    partial = [NS(id=1000 + i, name=f"A{i}", level=60, rank=0) for i in range(12)]
    calls = []

    async def agents(self, uid=None):
        return partial

    async def info(self, ids, uid=None):
        calls.append(list(ids))
        if len(ids) < 10:  # second batch fails: its agents come from the list data
            raise genshin.errors.GenshinException({"retcode": 1, "message": "x"})
        w = NS(id=14166, name="W", level=60, refinement=1, rarity="S")
        disc = NS(
            position=1,
            set_effect=NS(id=31000, name="Set"),
            rarity="S",
            level=15,
            main_properties=[NS(name="HP", value="2200")],
            properties=[],
        )
        return [
            NS(
                id=i,
                name=f"A{i}",
                level=60,
                rank=2,
                w_engine=w,
                discs=[disc],
                skills=[NS(type=zzz.ZZZSkillType.BASIC_ATTACK, level=11)],
            )
            for i in ids
        ]

    monkeypatch.setattr(genshin.Client, "get_zzz_agents", agents)
    monkeypatch.setattr(genshin.Client, "get_zzz_agent_info", info)
    out = api.post("/zzz/roster", json=COOKIES, headers=AUTH).json()
    assert [len(c) for c in calls] == [10, 2]
    assert len(out) == 12
    assert out[0]["weapon"]["id"] == "14166" and out[0]["rank"] == 2
    assert out[0]["discs"][0] == {
        "slot": 1,
        "setId": "31000",
        "setName": "Set",
        "rarity": "S",
        "level": 15,
        "main": [{"name": "HP", "value": "2200"}],
        "subs": [],
    }
    assert out[11]["weapon"] is None  # from the list data


def test_notes(api, monkeypatch):
    async def notes(self, uid=None):
        return NS(
            battery_charge=NS(current=212, max=240, seconds_till_full=13440),
            engagement=NS(current=320, max=400),
            weekly_task=NS(cur_point=600, max_point=1300),
            scratch_card_completed=True,
            video_store_state=NS(value="REVENUE_AVAILABLE"),
            hollow_zero=NS(bounty_commission=NS(cur_completed=6, total=8, refresh_time=timedelta(days=3))),
            member_card=NS(is_open=True, exp_time=timedelta(days=23)),
        )

    monkeypatch.setattr(genshin.Client, "get_zzz_notes", notes)
    assert api.post("/zzz/notes", json=COOKIES, headers=AUTH).json() == {
        "battery": {"current": 212, "max": 240, "secondsToFull": 13440},
        "engagement": {"current": 320, "max": 400},
        "ridusWeekly": {"current": 600, "max": 1300},
        "scratchCardDone": True,
        "videoStore": "REVENUE_AVAILABLE",
        "bounty": {"current": 6, "max": 8, "secondsToReset": 259200},
        "membership": {"open": True, "secondsLeft": 1987200},
    }


def test_checkin_already_claimed_is_success(api, monkeypatch):
    async def claim(self, *, game=None, **kw):
        raise genshin.errors.AlreadyClaimed({"retcode": -5003, "message": "claimed"})

    monkeypatch.setattr(genshin.Client, "claim_daily_reward", claim)
    assert api.post("/checkin", json={**COOKIES, "game": "zzz"}, headers=AUTH).json() == {
        "status": "already_claimed",
        "reward": None,
    }


def test_checkin_captcha(api, monkeypatch):
    async def claim(self, *, game=None, **kw):
        raise genshin.errors.DailyGeetestTriggered({"retcode": 0, "message": ""}, gt="g", challenge="c")

    monkeypatch.setattr(genshin.Client, "claim_daily_reward", claim)
    r = api.post("/checkin", json=COOKIES, headers=AUTH)
    assert r.status_code == 422 and r.json()["error"] == "captcha_required"


def test_redeem_reports_each_code(api, monkeypatch):
    monkeypatch.setattr("sidecar.daily.REDEEM_GAP_S", 0)
    seen = []

    async def redeem(self, code, uid=None, *, game=None, **kw):
        seen.append(code)
        if code == "OLD":
            raise genshin.errors.RedemptionClaimed({"retcode": -2017, "message": "used"})

    monkeypatch.setattr(genshin.Client, "redeem_code", redeem)
    out = api.post("/redeem", json={**COOKIES, "codes": ["NEW", "OLD"]}, headers=AUTH).json()
    assert seen == ["NEW", "OLD"]
    assert out["results"][0] == {"code": "NEW", "status": "redeemed"}
    assert out["results"][1]["status"] == "already_redeemed"


def test_gacha_info_turns_pulls_left_into_pity():
    info = NS(
        currencies=NS(polychrome=9760, encrypted_master_tape=7, master_tape=12, boopon=3, monochrome=0),
        banners=[
            NS(type=zzz.ZZZGachaEventType.CHARACTER, pity=56),
            NS(type="GACHA_TYPE_SOMETHING_NEW", pity=1),
        ],
    )
    assert zroutes.map_gacha_info(info)["pity"] == {"agent": {"pity": 34, "untilHard": 56}}


def test_calendar_splits_featured_and_a_ranks():
    t = datetime(2026, 12, 3, tzinfo=UTC)
    ev = NS(
        type=zzz.ZZZGachaEventType.EXCLUSIVE_RESCREENING,
        status=zzz.ZZZGachaEventStatus.IN_PROGRESS,
        version="3.4",
        start=t,
        end=t,
        characters=[NS(id=1651, rarity="S"), NS(id=1151, rarity="A")],
    )
    assert zroutes.map_gacha_calendar(NS(characters=[ev], weapons=[])) == [
        {
            "kind": "agent",
            "rerun": True,
            "status": "live",
            "version": "3.4",
            "start": t.isoformat(),
            "end": t.isoformat(),
            "featured": ["1651"],
            "aRanks": ["1151"],
        }
    ]


def test_signal_mapping():
    r = NS(
        id=17000001,
        banner_type=2,
        item_id=1661,
        name="Robin",
        rarity=4,
        time=datetime(2026, 12, 5, tzinfo=UTC),
    )
    assert zroutes.map_signal(r) == {
        "gachaId": "17000001",
        "bannerType": "agent",
        "itemId": "1661",
        "name": "Robin",
        "rarity": "S",
        "time": "2026-12-05T00:00:00+00:00",
    }


def test_gacha_log_rejects_a_link_without_authkey(api):
    r = api.post("/gacha-log", json={"url": "https://example.com/history"}, headers=AUTH)
    assert r.status_code == 422 and r.json()["error"] == "authkey_invalid"


def test_fake_mode(api, monkeypatch):
    monkeypatch.setenv("SIDECAR_FAKE", "1")
    assert api.post("/zzz/gacha-info", json=COOKIES, headers=AUTH).json()["pity"]["agent"]["pity"] == 34


def test_diary_detail_sums_by_source_across_pages(api, monkeypatch):
    """The detail route pages until the total is read and adds each source's amounts."""
    pages = {
        1: [
            NS(source=zzz.PolychromeIncomeType.EVENT, num=60),
            NS(source=zzz.PolychromeIncomeType.MAIL, num=1),
        ]
        * 50,
        2: [NS(source=zzz.PolychromeIncomeType.EVENT, num=2)],
    }

    async def detail(self, month, *, type, page=1, page_size=20, uid=None, lang=None):
        return NS(items=pages.get(page, []), total=101)

    monkeypatch.setattr(genshin.Client, "get_zzz_diary_detail", detail)
    body = {**COOKIES, "month": "202611", "type": "MatserTapeData"}
    r = api.post("/zzz/diary-detail", json=body, headers=AUTH).json()
    assert r["total"] == 50 * 61 + 2
    assert r["bySource"] == {"event_rewards": 50 * 60 + 2, "mail_rewards": 50}


def test_diary_lists_months(api, monkeypatch):
    async def diary(self, uid=None, *, month=None, lang=None):
        return NS(
            data_month=month or "202612",
            month_options=["202612", "202611"],
            income=NS(
                polychrome_incomes=[NS(source=zzz.PolychromeIncomeType.DAILY, num=500, percent=100)],
                currencies=[NS(type=zzz.ZZZCurrencyType.POLYCHROME, name="Polychrome", num=500)],
            ),
        )

    monkeypatch.setattr(genshin.Client, "get_zzz_diary", diary)
    r = api.post("/zzz/diary", json={**COOKIES, "month": "202611"}, headers=AUTH).json()
    assert r["month"] == "202611" and r["monthOptions"] == ["202612", "202611"]
    assert r["polychromeBySource"][0] == {"source": "daily_activity_rewards", "amount": 500, "percent": 100}
