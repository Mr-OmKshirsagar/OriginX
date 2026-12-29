import pytest
from fastapi.testclient import TestClient
from app.config import settings

from app.main import app


def create_test_client() -> TestClient:
    return TestClient(app, headers={"X-OriginX-Admin-Token": "test-only-token"})


@pytest.fixture(autouse=True)
def use_test_demo_history(monkeypatch):
    monkeypatch.setattr(settings, "SHARED_DEMO_HISTORY", True)
    monkeypatch.setattr(settings, "TEST_DB_API_TOKEN", "test-only-token")
