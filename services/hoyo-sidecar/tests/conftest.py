"""Test setup: a known token, real mode (not fake) unless a test asks for it, and an HTTP client."""

import os

os.environ["SIDECAR_TOKEN"] = "test-token"
os.environ.pop("SIDECAR_FAKE", None)

import pytest
from fastapi.testclient import TestClient

from sidecar.main import app

AUTH = {"Authorization": "Bearer test-token"}


@pytest.fixture
def api():
    # The context manager keeps one event loop alive across requests, which the login sessions need.
    with TestClient(app) as c:
        yield c
