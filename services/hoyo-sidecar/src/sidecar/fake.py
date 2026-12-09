"""Canned sample data for SIDECAR_FAKE=1. Labelled as sample: the nicknames say SAMPLE and the UI shows
the account as a demo. Shapes match the real routes exactly."""

COOKIES = {
    "ltuid_v2": "100000001",
    "ltoken_v2": "sample",
    "cookie_token_v2": "sample",
    "account_mid_v2": "sample",
}
ACCOUNTS = [
    {
        "game": "nap",
        "uid": 1300000001,
        "server": "prod_gf_us",
        "serverName": "America",
        "nickname": "SAMPLE Proxy",
        "level": 60,
    }
]
ROSTER = [
    {
        "id": "1661",
        "name": "Robin",
        "level": 60,
        "rank": 0,
        "weapon": {"id": "14166", "name": "Iridescent Starsong", "level": 60, "refinement": 1, "rarity": "S"},
        "discs": [],
        "skills": [{"type": 0, "level": 11}],
    },
    {"id": "1091", "name": "Miyabi", "level": 60, "rank": 1, "weapon": None, "discs": [], "skills": []},
    {"id": "1011", "name": "Anby", "level": 50, "rank": 6, "weapon": None, "discs": [], "skills": []},
]
NOTES = {
    "battery": {"current": 212, "max": 240, "secondsToFull": 13440},
    "engagement": {"current": 320, "max": 400},
    "ridusWeekly": {"current": 600, "max": 1300},
    "scratchCardDone": True,
    "videoStore": "REVENUE_AVAILABLE",
    "bounty": {"current": 6, "max": 8, "secondsToReset": 302400},
    "membership": {"open": True, "secondsLeft": 1987200},
}


def _day(offset: int) -> str:
    """A sample date relative to today, so the sample cycles are always current and previous."""
    from datetime import UTC, datetime, timedelta

    d = datetime.now(UTC).replace(hour=4, minute=0, second=0, microsecond=0) + timedelta(days=offset)
    return d.isoformat()


# Sample endgame results: the current cycle started 8 days ago, the previous one 14 days before that.
SHIYU = {
    "current": {"scheduleId": 1, "start": _day(-8), "end": _day(6), "cleared": False, "detail": {}},
    "previous": {"scheduleId": 0, "start": _day(-22), "end": _day(-8), "cleared": True, "detail": {}},
}
ASSAULT = {
    "current": {
        "id": 1,
        "start": _day(-4),
        "end": _day(10),
        "hasData": True,
        "totalScore": 41820,
        "totalStars": 7,
        "rankPercent": "12.40",
        "challenges": [
            {
                "boss": "Kusarikku",
                "score": 14600,
                "stars": 3,
                "agents": ["1191", "1601", "1661"],
                "bangboo": None,
            },
            {"boss": "Infernal Revenant", "score": 13900, "stars": 2, "agents": ["1091"], "bangboo": None},
        ],
        "detail": {},
    },
    "previous": {
        "id": 0,
        "start": _day(-18),
        "end": _day(-4),
        "hasData": True,
        "totalScore": 38410,
        "totalStars": 6,
        "rankPercent": "18.10",
        "challenges": [],
        "detail": {},
    },
}
CALENDAR = {"banners": [], "events": []}
GACHA_INFO = {
    "currencies": {"polychrome": 9760, "encryptedTapes": 7, "masterTapes": 12, "boopons": 3, "monochrome": 0},
    "pity": {"agent": {"pity": 34, "untilHard": 56}, "weapon": {"pity": 12, "untilHard": 68}},
}
INCOME = {"month": "202612", "polychromeBySource": [], "totals": []}
GACHA_LOG = {"pulls": []}
MIMO = {"finished": [], "claimed": [], "points": 0}


# Sample ledger for SIDECAR_FAKE=1: invented numbers, shaped like /zzz/diary and /zzz/diary-detail.
_SAMPLE_SPLIT = {
    "daily_activity_rewards": 1800,
    "growth_rewards": 360,
    "shiyu_rewards": 1680,
    "mail_rewards": 800,
    "hollow_rewards": 900,
    "event_rewards": 2600,
    "other_rewards": 200,
}
SAMPLE_MONTHS = ["202612", "202611", "202610", "202609", "202608", "202607"]


def diary(month: str | None) -> dict:
    """A sample month: the current one is a quarter through, the others full."""
    m = month or SAMPLE_MONTHS[0]
    scale = 0.25 if m == SAMPLE_MONTHS[0] else 1 + (int(m[-2:]) % 3) * 0.05
    split = {k: int(v * scale) for k, v in _SAMPLE_SPLIT.items()}
    total = sum(split.values())
    return {
        "month": m,
        "polychromeBySource": [
            {"source": k, "amount": v, "percent": round(v * 100 / total)} for k, v in split.items()
        ],
        "totals": [{"type": "PolychromesData", "name": "Polychrome", "amount": total}],
        "monthOptions": SAMPLE_MONTHS,
    }


def diary_detail(month: str, kind: str) -> dict:
    """Sample tape income for a month, by source."""
    by = {"event_rewards": 3, "shiyu_rewards": 2} if kind == "MatserTapeData" else {}
    return {"month": month, "type": kind, "total": sum(by.values()), "bySource": by}
