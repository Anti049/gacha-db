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
SHIYU = {
    "current": {"scheduleId": 1, "start": None, "end": None, "cleared": False, "detail": {}},
    "previous": {"scheduleId": 0, "start": None, "end": None, "cleared": True, "detail": {}},
}
ASSAULT = {
    "current": {
        "id": 1,
        "start": None,
        "end": None,
        "hasData": False,
        "totalScore": 0,
        "totalStars": 0,
        "rankPercent": "",
        "challenges": [],
        "detail": {},
    },
    "previous": {
        "id": 0,
        "start": None,
        "end": None,
        "hasData": False,
        "totalScore": 0,
        "totalStars": 0,
        "rankPercent": "",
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
