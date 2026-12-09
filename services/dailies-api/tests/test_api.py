"""One test per route with the fake VM and orchestrator, plus webhook signing and the outbox retry."""

from __future__ import annotations

import hashlib
import hmac
import json
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from dailies_api.app import create_app
from dailies_api.fake import FakeOrchestrator, FakeVm
from dailies_api.main import DEFAULTS
from dailies_api.store import JsonConfigStore
from dailies_api.webhook import WebhookSender, sign

AUTH = {"Authorization": "Bearer t0ken"}


@pytest.fixture
def parts(tmp_path):
    vm = FakeVm()
    orch = FakeOrchestrator(vm, tmp_path / "shots", seconds_per_game=0.01, fail={"hsr"})
    store = JsonConfigStore(tmp_path / "config.json", DEFAULTS)
    return vm, orch, store


@pytest.fixture
def client(parts):
    vm, orch, store = parts
    with TestClient(create_app(orch, vm, store, "t0ken")) as c:
        yield c


def wait_idle(client: TestClient) -> None:
    for _ in range(200):
        if client.get("/status", headers=AUTH).json()["current"] is None:
            return
        time.sleep(0.01)


def test_every_route_needs_the_token(client):
    assert client.get("/status").status_code == 401
    assert client.get("/status", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert client.get("/config", headers={"Authorization": "t0ken"}).status_code == 401


def test_no_token_configured_means_off(parts):
    vm, orch, store = parts
    with TestClient(create_app(orch, vm, store, "")) as c:
        assert c.get("/status", headers={"Authorization": "Bearer "}).status_code == 401


def test_status(client):
    s = client.get("/status", headers=AUTH).json()
    assert s["vm"] == "stopped" and s["backend"] == "libvirt" and s["current"] is None and s["pausedUntil"] is None


def test_runs_start_history_and_409(client):
    r = client.post("/runs", json={"games": ["zzz", "hsr"]}, headers=AUTH)
    assert r.status_code == 202
    run_id = r.json()["id"]
    assert client.post("/runs", json={}, headers=AUTH).status_code == 409
    wait_idle(client)
    runs = client.get("/runs?limit=5", headers=AUTH).json()
    assert runs[0]["id"] == run_id and runs[0]["result"] == "partial"
    assert [(g["game"], g["result"]) for g in runs[0]["games"]] == [("zzz", "ok"), ("hsr", "failed")]
    assert runs[0]["games"][1]["screenshots"] == ["hsr-failed.png"]


def test_empty_games_means_every_enabled_game(client):
    client.put("/config", json={**DEFAULTS.model_dump(by_alias=True), "games": {"zzz": {"enabled": True, "tasks": {}, "timeoutMin": 30}, "wuwa": {"enabled": False, "tasks": {}, "timeoutMin": 30}}}, headers=AUTH)
    client.post("/runs", json={}, headers=AUTH)
    wait_idle(client)
    assert [g["game"] for g in client.get("/runs", headers=AUTH).json()[0]["games"]] == ["zzz"]


def test_stop_current_run(client, parts):
    _, orch, _ = parts
    orch.seconds = 5
    client.post("/runs", json={"games": ["zzz"]}, headers=AUTH)
    assert client.post("/runs/current/stop", headers=AUTH).status_code == 204
    wait_idle(client)
    assert client.get("/runs", headers=AUTH).json()[0]["result"] == "stopped"
    assert client.post("/runs/current/stop", headers=AUTH).status_code == 409


def test_screenshot_and_name_checks(client):
    client.post("/runs", json={"games": ["hsr"]}, headers=AUTH)
    wait_idle(client)
    run_id = client.get("/runs", headers=AUTH).json()[0]["id"]
    r = client.get(f"/runs/{run_id}/screenshots/hsr-failed.png", headers=AUTH)
    assert r.status_code == 200 and r.headers["content-type"] == "image/png" and r.content.startswith(b"\x89PNG")
    assert client.get(f"/runs/{run_id}/screenshots/missing.png", headers=AUTH).status_code == 404
    assert client.get(f"/runs/{run_id}/screenshots/..%2Fconfig.json", headers=AUTH).status_code in (400, 404)


def test_vm_power(client):
    assert client.post("/vm/start", headers=AUTH).json() == {"vm": "running"}
    assert client.post("/vm/force-stop", headers=AUTH).json() == {"vm": "stopped"}
    assert client.post("/vm/reboot", headers=AUTH).status_code == 404


def test_config_round_trip_and_validation(client, tmp_path):
    c = client.get("/config", headers=AUTH).json()
    c["runAt"] = "05:15"
    c["games"]["zzz"]["tasks"]["battery"] = False
    assert client.put("/config", json=c, headers=AUTH).json()["runAt"] == "05:15"
    assert json.loads((tmp_path / "config.json").read_text())["config"]["games"]["zzz"]["tasks"]["battery"] is False
    assert client.put("/config", json={**c, "runAt": "25:00"}, headers=AUTH).status_code == 422
    assert client.put("/config", json={**c, "retries": 9}, headers=AUTH).status_code == 422


def test_pause_and_resume(client):
    assert client.post("/pause", json={"until": "2030-01-01T05:00:00Z"}, headers=AUTH).status_code == 200
    assert client.get("/status", headers=AUTH).json()["pausedUntil"].startswith("2030-01-01T05:00:00")
    assert client.delete("/pause", headers=AUTH).status_code == 204
    assert client.get("/status", headers=AUTH).json()["pausedUntil"] is None


def test_stamina_target(client, parts):
    _, orch, _ = parts
    body = {"game": "zzz", "activity": "Combat Simulation: Ether", "material": "Ether Chip", "runs": 6}
    assert client.put("/tools/ZenlessZoneZero-OneDragon/target", json=body, headers=AUTH).status_code == 204
    assert orch.targets["ZenlessZoneZero-OneDragon"].activity == "Combat Simulation: Ether"
    assert client.put("/tools/BetterGI/target", json=body, headers=AUTH).status_code == 404


def test_signature_matches_the_planner():
    body = b'{"type":"run.started","at":"2026-12-08T00:00:00Z"}'
    assert sign("s3cret", body) == "sha256=" + hmac.new(b"s3cret", body, hashlib.sha256).hexdigest()


async def test_outbox_keeps_events_until_delivered(tmp_path):
    seen: list[httpx.Request] = []
    up = {"ok": False}

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        return httpx.Response(200 if up["ok"] else 503)

    sender = WebhookSender("http://planner/hooks/dailies", "s3cret", tmp_path / "outbox.sqlite", httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    assert await sender.send({"type": "run.started", "runId": "a"}) is False
    assert await sender.send({"type": "run.finished", "runId": "a", "result": "ok"}) is False
    up["ok"] = True
    assert await sender.flush() is True
    delivered = [json.loads(r.content)["type"] for r in seen][-2:]
    assert delivered == ["run.started", "run.finished"]
    last = seen[-1]
    assert last.headers["x-signature"] == sign("s3cret", last.content)
