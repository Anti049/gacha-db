"""Daily tasks: check-in, redemption codes and HoYoLAB Mimo."""

from __future__ import annotations

import asyncio

import genshin
from fastapi import APIRouter

from . import fake
from .common import WithCookies, client, fake_mode
from .errors import SidecarError, code_for, detail_for

router = APIRouter()

GAMES = {
    "zzz": genshin.Game.ZZZ,
    "genshin": genshin.Game.GENSHIN,
    "hsr": genshin.Game.STARRAIL,
}
# HoYoLAB refuses a second redemption within ~5 s.
REDEEM_GAP_S = 6


class GameReq(WithCookies):
    game: str = "zzz"


def game_of(name: str) -> genshin.Game:
    if name not in GAMES:
        raise SidecarError("unknown_game", f"No check-in for {name}")
    return GAMES[name]


@router.post("/checkin")
async def checkin(body: GameReq) -> dict:
    """Claims today's reward. Already claimed counts as success (status "already_claimed")."""
    if fake_mode():
        return {"status": "claimed", "reward": {"name": "Polychrome", "amount": 20}}
    try:
        r = await client(body).claim_daily_reward(game=game_of(body.game))
    except genshin.errors.AlreadyClaimed:
        return {"status": "already_claimed", "reward": None}
    return {"status": "claimed", "reward": {"name": r.name, "amount": r.amount} if r else None}


@router.post("/checkin/status")
async def checkin_status(body: GameReq) -> dict:
    if fake_mode():
        return {"signedToday": True, "daysThisMonth": 8}
    info = await client(body).get_reward_info(game=game_of(body.game))
    return {"signedToday": info.signed_in, "daysThisMonth": info.claimed_rewards}


class RedeemReq(WithCookies):
    game: str = "zzz"
    codes: list[str]


@router.post("/redeem")
async def redeem(body: RedeemReq) -> dict:
    """Redeems each code in turn, 6 s apart. Per-code results, so one bad code never hides the others."""
    if fake_mode():
        return {"results": [{"code": c, "status": "redeemed"} for c in body.codes]}
    if not body.uid:
        raise SidecarError("uid_required", "Redeeming needs the game account's uid")
    c = client(body, game_of(body.game))
    results = []
    for i, code in enumerate(body.codes):
        if i:
            await asyncio.sleep(REDEEM_GAP_S)
        for attempt in range(2):
            try:
                await c.redeem_code(code, uid=body.uid, game=game_of(body.game))
                results.append({"code": code, "status": "redeemed"})
                break
            except genshin.errors.RedemptionCooldown:
                if attempt == 0:
                    await asyncio.sleep(REDEEM_GAP_S)
                    continue
                results.append({"code": code, "status": "error", "error": "code_cooldown"})
            except genshin.errors.InvalidCookies:
                raise
            except Exception as e:  # noqa: BLE001 - reported per code
                code_name = code_for(e)
                status = "already_redeemed" if code_name == "code_claimed" else "error"
                results.append({"code": code, "status": status, "error": code_name, "detail": detail_for(e)})
                break
    return {"results": results}


@router.post("/mimo")
async def mimo(body: GameReq) -> dict:
    """Finishes Mimo tasks that need no in-game action (visit/read/follow), claims every finished task,
    and reports the point balance."""
    if fake_mode():
        return fake.MIMO
    c = client(body)
    game = game_of(body.game)
    finished, claimed = [], []
    for task in await c.get_mimo_tasks(game=game):
        status = str(getattr(task.status, "name", task.status))
        # Tasks of these types complete by visiting a page; others need play and are left alone.
        if status == "ONGOING" and str(getattr(task.type, "name", task.type)) in {
            "VISIT",
            "VIEW_TOPIC",
            "FOLLOW",
            "COMMENT",
        }:
            try:
                await c.finish_mimo_task(task.id, game=game)
                finished.append(task.id)
                status = "FINISHED"
            except genshin.errors.GenshinException:
                pass
        if status == "FINISHED":
            try:
                await c.claim_mimo_task_reward(task.id, game=game)
                claimed.append(task.id)
            except genshin.errors.GenshinException:
                pass
    return {"finished": finished, "claimed": claimed, "points": await c.get_mimo_point_count(game=game)}
