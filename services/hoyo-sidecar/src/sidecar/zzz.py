"""ZZZ data routes: roster, real-time notes, Shiyu Defense, Deadly Assault, calendars, balances, income, signal log.

Each mapper returns plain JSON with our own field names, so a genshin.py model rename breaks only this file.
Mappers are pure functions (no network) so tests feed them stand-in objects shaped like genshin.py 1.7.32's models.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any

import genshin
from fastapi import APIRouter
from genshin.models import zzz
from pydantic import BaseModel

from . import fake
from .common import WithCookies, client, fake_mode, iso, value
from .errors import SidecarError

router = APIRouter(prefix="")
ZZZ = genshin.Game.ZZZ

# Hard pity per banner kind: HoYoLAB reports pulls still needed for an S rank, so pity = hard - needed.
HARD_PITY = {"agent": 90, "weapon": 80, "standard": 90, "bangboo": 80}
# HoYoLAB banner type names → our banner kinds. Reruns share pity with the matching limited banner.
BANNER_KIND = {
    "GACHA_TYPE_CHARACTER_UP": "agent",
    "GACHA_TYPE_CHARACTER_RETURN": "agent",
    "GACHA_TYPE_WEAPON_UP": "weapon",
    "GACHA_TYPE_WEAPON_RETURN": "weapon",
    "GACHA_TYPE_PERMANENT": "standard",
    "GACHA_TYPE_BANGBOO": "bangboo",
}
# Signal-history banner numbers → banner kinds.
SIGNAL_KIND = {1: "standard", 2: "agent", 3: "weapon", 5: "bangboo", 102: "agent", 103: "weapon"}


# ── Mappers ──
def _props(props: Iterable[Any]) -> list[dict]:
    return [{"name": p.name, "value": p.value} for p in props or []]


def map_agent(a: Any) -> dict:
    """A full agent (with W-Engine, discs and skills) or a partial one (level and Mindscape only)."""
    w = getattr(a, "w_engine", None)
    discs = getattr(a, "discs", None) or []
    skills = getattr(a, "skills", None) or []
    return {
        "id": str(a.id),
        "name": a.name,
        "level": a.level,
        "rank": a.rank,  # Mindscape Cinema level
        "weapon": (
            {
                "id": str(w.id),
                "name": w.name,
                "level": w.level,
                "refinement": int(w.refinement),
                "rarity": w.rarity,
            }
            if w
            else None
        ),
        "discs": [
            {
                "slot": d.position,
                "setId": str(d.set_effect.id) if getattr(d, "set_effect", None) else None,
                "setName": d.set_effect.name if getattr(d, "set_effect", None) else None,
                "rarity": d.rarity,
                "level": d.level,
                "main": _props(d.main_properties),
                "subs": _props(d.properties),
            }
            for d in discs
        ],
        "skills": [{"type": value(s.type), "level": s.level} for s in skills],
        # Final stats as the character screen shows them (ATK, CRIT, PEN…), for the build card.
        "stats": [
            {"name": p.name, "value": p.final or p.value}
            for p in (getattr(a, "properties", None) or [])
            if getattr(p, "name", None)
        ],
    }


def map_notes(n: Any) -> dict:
    weekly = getattr(n, "weekly_task", None)
    return {
        "battery": {
            "current": n.battery_charge.current,
            "max": n.battery_charge.max,
            "secondsToFull": n.battery_charge.seconds_till_full,
        },
        "engagement": {"current": n.engagement.current, "max": n.engagement.max},
        "ridusWeekly": {"current": weekly.cur_point, "max": weekly.max_point} if weekly else None,
        "scratchCardDone": bool(n.scratch_card_completed),
        "videoStore": str(value(n.video_store_state)),
        # Hollow Zero bounty commissions (weekly) and the Inter-Knot membership, for the Today page.
        "bounty": _bounty(n),
        "membership": _membership(n),
    }


def _bounty(n: Any) -> dict | None:
    """Weekly Hollow Zero bounty progress, or None when the account has not unlocked it."""
    b = getattr(getattr(n, "hollow_zero", None), "bounty_commission", None)
    if b is None:
        return None
    return {"current": b.cur_completed, "max": b.total, "secondsToReset": int(b.refresh_time.total_seconds())}


def _membership(n: Any) -> dict | None:
    """The Inter-Knot membership: whether it is active and how long is left on it."""
    m = getattr(n, "member_card", None)
    if m is None:
        return None
    return {"open": bool(m.is_open), "secondsLeft": int(m.exp_time.total_seconds())}


def _dump(model: Any) -> Any:
    """Full model as JSON-safe data, kept beside our summary so the UI can show details we did not map."""
    return model.model_dump(mode="json") if hasattr(model, "model_dump") else model


def map_shiyu(s: Any) -> dict:
    return {
        "scheduleId": getattr(s, "schedule_id", None),
        "start": iso(getattr(s, "begin_time", None)),
        "end": iso(getattr(s, "end_time", None)),
        "cleared": bool(getattr(s, "passed_fifth_floor", False)),
        "detail": _dump(s),
    }


def map_assault(d: Any) -> dict:
    return {
        "id": d.id,
        "start": iso(d.start_time),
        "end": iso(d.end_time),
        "hasData": d.has_data,
        "totalScore": d.total_score,
        "totalStars": d.total_star,
        "rankPercent": d.rank_percent,
        "challenges": [
            {
                "boss": c.boss.name,
                "score": c.score,
                "stars": c.star,
                "agents": [str(x.id) for x in c.agents],
                "bangboo": str(c.bangboo.id) if getattr(c, "bangboo", None) else None,
            }
            for c in d.challenges
        ],
        "detail": _dump(d),
    }


def map_gacha_calendar(cal: Any) -> list[dict]:
    """Official banner calendar as the game shows it. Featured = S ranks; A ranks are the rate-ups."""

    def common(e: Any) -> dict:
        t = str(value(e.type))
        return {
            "kind": BANNER_KIND.get(t, "agent"),
            "rerun": t.endswith("RETURN"),
            "status": {
                "GACHA_STATE_IN_PROGRESS": "live",
                "GACHA_STATE_NOT_START": "upcoming",
                "GACHA_STATE_COMPLETED": "ended",
            }.get(str(value(e.status)), str(value(e.status))),
            "version": e.version,
            "start": iso(e.start),
            "end": iso(e.end),
        }

    out = [
        {
            **common(e),
            "featured": [str(x.id) for x in e.characters if x.rarity == "S"],
            "aRanks": [str(x.id) for x in e.characters if x.rarity == "A"],
        }
        for e in cal.characters
    ]
    out += [
        {
            **common(e),
            "featured": [str(x.id) for x in e.weapons if x.rarity == "S"],
            "aRanks": [str(x.id) for x in e.weapons if x.rarity == "A"],
        }
        for e in cal.weapons
    ]
    return out


def map_event_calendar(events: Iterable[Any]) -> list[dict]:
    return [
        {
            "id": str(e.id),
            "name": e.name,
            "status": str(value(e.status)),
            "start": iso(e.start),
            "end": iso(e.end),
            "monochromes": {"obtained": e.obtained_monochromes, "max": e.max_monochromes},
        }
        for e in events
    ]


def map_gacha_info(info: Any) -> dict:
    """Signal balances and current pity per banner kind (whether the next S is guaranteed comes from the log)."""
    c = info.currencies
    pity: dict[str, dict] = {}
    for b in info.banners:
        kind = BANNER_KIND.get(str(value(b.type)))
        if not kind or kind in pity:
            continue
        need = max(0, int(b.pity))
        pity[kind] = {"pity": max(0, HARD_PITY[kind] - need), "untilHard": need}
    return {
        "currencies": {
            "polychrome": c.polychrome,
            "encryptedTapes": c.encrypted_master_tape,
            "masterTapes": c.master_tape,
            "boopons": c.boopon,
            "monochrome": c.monochrome,
        },
        "pity": pity,
    }


def map_diary(diary: Any) -> dict:
    """This month's income report: Polychrome by source, plus totals per currency."""
    return {
        "month": diary.data_month,
        "polychromeBySource": [
            {"source": str(value(p.source)), "amount": p.num, "percent": p.percent}
            for p in diary.income.polychrome_incomes
        ],
        "totals": [
            {"type": str(value(c.type)), "name": c.name, "amount": c.num} for c in diary.income.currencies
        ],
    }


def map_signal(r: Any) -> dict:
    """One signal search. gachaId is HoYoLAB's unique id for the pull, used to de-duplicate imports."""
    return {
        "gachaId": str(r.id),
        "bannerType": SIGNAL_KIND.get(int(value(r.banner_type)), str(value(r.banner_type))),
        "itemId": str(r.item_id),
        "name": r.name,
        "rarity": {4: "S", 3: "A", 2: "B"}.get(int(r.rarity), str(r.rarity)),
        "time": iso(r.time),
    }


# ── Routes ──
@router.post("/zzz/roster")
async def roster(body: WithCookies) -> list[dict]:
    """Every owned agent with level, Mindscape, W-Engine, discs and skills. Details come in batches of 10."""
    if fake_mode():
        return fake.ROSTER
    c = client(body, ZZZ)
    partial = await c.get_zzz_agents()
    out: list[dict] = []
    ids = [a.id for a in partial]
    for i in range(0, len(ids), 10):
        try:
            full = await c.get_zzz_agent_info(ids[i : i + 10])
            out.extend(map_agent(a) for a in (full if isinstance(full, (list, tuple)) else [full]))
        except genshin.errors.InvalidCookies:
            raise
        except genshin.errors.GenshinException:
            # Fall back to the list data for this batch rather than losing the whole roster.
            out.extend(map_agent(a) for a in partial[i : i + 10])
    return out


@router.post("/zzz/notes")
async def notes(body: WithCookies) -> dict:
    if fake_mode():
        return fake.NOTES
    return map_notes(await client(body, ZZZ).get_zzz_notes())


@router.post("/zzz/shiyu")
async def shiyu(body: WithCookies) -> dict:
    """The current and previous Shiyu Defense cycle."""
    if fake_mode():
        return fake.SHIYU
    c = client(body, ZZZ)
    return {
        "current": map_shiyu(await c.get_shiyu_defense()),
        "previous": map_shiyu(await c.get_shiyu_defense(previous=True)),
    }


@router.post("/zzz/deadly-assault")
async def deadly_assault(body: WithCookies) -> dict:
    if fake_mode():
        return fake.ASSAULT
    c = client(body, ZZZ)
    return {
        "current": map_assault(await c.get_deadly_assault()),
        "previous": map_assault(await c.get_deadly_assault(previous=True)),
    }


@router.post("/zzz/calendar")
async def calendar(body: WithCookies) -> dict:
    if fake_mode():
        return fake.CALENDAR
    c = client(body, ZZZ)
    return {
        "banners": map_gacha_calendar(await c.get_zzz_gacha_calendar()),
        "events": map_event_calendar(await c.get_zzz_event_calendar()),
    }


@router.post("/zzz/gacha-info")
async def gacha_info(body: WithCookies) -> dict:
    """Polychrome, tapes and pity per banner, straight from HoYoLAB."""
    if fake_mode():
        return fake.GACHA_INFO
    return map_gacha_info(await client(body, ZZZ).get_zzz_gacha_info())


@router.post("/zzz/income")
async def income(body: WithCookies) -> dict:
    if fake_mode():
        return fake.INCOME
    return map_diary(await client(body, ZZZ).get_zzz_diary())


class DiaryReq(WithCookies):
    month: str | None = None  # "YYYYMM"; the current month when empty


@router.post("/zzz/diary")
async def diary(body: DiaryReq) -> dict:
    """One month of the income ledger, plus the months HoYoLAB still keeps (for the ledger job's backfill)."""
    if fake_mode():
        return fake.diary(body.month)
    d = await client(body, ZZZ).get_zzz_diary(month=body.month)
    return {**map_diary(d), "monthOptions": list(d.month_options)}


class DiaryDetailReq(WithCookies):
    month: str  # "YYYYMM"
    type: str = "MatserTapeData"  # ZZZCurrencyType value (HoYoLAB's own spelling)


# HoYoLAB pages its detail list 20 at a time; a month rarely tops a few hundred entries.
DETAIL_PAGES = 30


@router.post("/zzz/diary-detail")
async def diary_detail(body: DiaryDetailReq) -> dict:
    """One currency's income for a month, summed by source (the summary route only splits Polychromes)."""
    if fake_mode():
        return fake.diary_detail(body.month, body.type)
    c = client(body, ZZZ)
    kind = zzz.ZZZCurrencyType(body.type)
    by_source: dict[str, int] = {}
    total = 0
    for page in range(1, DETAIL_PAGES + 1):
        d = await c.get_zzz_diary_detail(body.month, type=kind, page=page, page_size=100)
        for it in d.items:
            key = str(value(it.source))
            by_source[key] = by_source.get(key, 0) + it.num
            total += it.num
        if page * 100 >= d.total or not d.items:
            break
    return {"month": body.month, "type": body.type, "total": total, "bySource": by_source}


class GachaLogReq(BaseModel):
    url: str  # the in-game signal history URL; only its authkey is used
    # Newest gachaId already imported, per banner kind ("agent", "weapon", …): reading stops there.
    since: dict[str, str] = {}


@router.post("/gacha-log")
async def gacha_log(body: GachaLogReq) -> dict:
    """Every signal search on every banner, newest first, down to the last one already imported."""
    if fake_mode():
        return fake.GACHA_LOG
    authkey = genshin.utility.extract_authkey(body.url)
    if not authkey:
        raise SidecarError("authkey_invalid", "That link has no authkey. Copy the whole signal-history URL.")
    c = genshin.Client(game=ZZZ, lang="en-us")
    pulls: list[dict] = []
    for banner in (1, 2, 3, 5):
        stop = body.since.get(SIGNAL_KIND[banner])
        async for r in c.signal_history(banner, authkey=authkey):
            if stop and str(r.id) == stop:
                break
            pulls.append(map_signal(r))
    return {"pulls": pulls}
