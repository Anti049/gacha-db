"""Manual check against real HoYoLAB, skipped in CI. Reads cookies from GP_LIVE_COOKIES (JSON) and calls each
read-only route through the app, printing only shapes and counts (never the data or cookies).

    GP_LIVE_COOKIES='{"ltuid_v2":"…","ltoken_v2":"…"}' GP_LIVE_UID=1300000001 uv run pytest tests/live_check.py -s
"""

import json
import os

import pytest
from conftest import AUTH

COOKIES = os.environ.get("GP_LIVE_COOKIES")
pytestmark = pytest.mark.skipif(not COOKIES, reason="set GP_LIVE_COOKIES to run against real HoYoLAB")


def test_read_only_routes(api):
    body = {"cookies": json.loads(COOKIES or "{}"), "uid": int(os.environ.get("GP_LIVE_UID", "0")) or None}
    for path in [
        "/accounts",
        "/zzz/notes",
        "/zzz/gacha-info",
        "/zzz/roster",
        "/zzz/calendar",
        "/zzz/shiyu",
        "/zzz/deadly-assault",
        "/checkin/status",
    ]:
        r = api.post(path, json=body, headers=AUTH)
        data = r.json()
        size = len(data) if isinstance(data, (list, dict)) else 1
        print(
            f"{path:24} {r.status_code} {type(data).__name__} ({size} items) {data.get('error', '') if isinstance(data, dict) else ''}"
        )
        assert r.status_code in (200, 422)
