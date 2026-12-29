import builtins
import os
from pathlib import Path
import subprocess
import sys
from types import SimpleNamespace

from app.config import settings
from app.services import claims_service


def test_app_starts_without_postgres_driver() -> None:
    script = """
import builtins
original_import = builtins.__import__
def blocked_import(name, *args, **kwargs):
    if name == 'psycopg' or name.startswith('psycopg.'):
        raise ImportError('Application Control policy has blocked this file')
    return original_import(name, *args, **kwargs)
builtins.__import__ = blocked_import
from fastapi.testclient import TestClient
from app.main import app
with TestClient(app) as client:
    assert client.get('/health').status_code == 200
"""
    result = subprocess.run(
        [sys.executable, "-c", script],
        cwd=Path(__file__).resolve().parents[1],
        env={**os.environ, "ORIGINX_SHARED_DEMO_HISTORY": "false"},
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert result.returncode == 0, result.stderr


def test_insert_claim_falls_back_when_driver_is_blocked(monkeypatch) -> None:
    monkeypatch.setattr(settings, "SUPABASE_USE_DIRECT_DB", True)
    monkeypatch.setattr(settings, "SUPABASE_DIRECT_DB_URL", "postgresql://demo")
    original_import = builtins.__import__

    def blocked_import(name, *args, **kwargs):
        if name == "psycopg":
            raise ImportError("Application Control policy has blocked this file")
        return original_import(name, *args, **kwargs)

    class FakeTable:
        def insert(self, payload):
            self.payload = payload
            return self

        def execute(self):
            return SimpleNamespace(data=[{"id": "rest", **self.payload}])

    monkeypatch.setattr(builtins, "__import__", blocked_import)
    monkeypatch.setattr(claims_service, "supabase", SimpleNamespace(table=lambda name: FakeTable()))

    assert claims_service.insert_claim("abc") == {"id": "rest", "claim_text": "abc"}


def test_insert_claim_supabase_path(monkeypatch) -> None:
    monkeypatch.setattr(settings, "SUPABASE_USE_DIRECT_DB", False)
    monkeypatch.setattr(settings, "SUPABASE_DIRECT_DB_URL", "")

    class _Resp:
        data = [{"id": "1", "claim_text": "abc"}]

    def _fake_run_with_timeout(func, timeout_seconds=10):
        return _Resp()

    monkeypatch.setattr(claims_service, "_run_with_timeout", _fake_run_with_timeout)

    result = claims_service.insert_claim("abc")
    assert result["claim_text"] == "abc"


def test_insert_claim_direct_path(monkeypatch) -> None:
    monkeypatch.setattr(settings, "SUPABASE_USE_DIRECT_DB", True)
    monkeypatch.setattr(settings, "SUPABASE_DIRECT_DB_URL", "postgresql://demo")

    def _fake_insert_direct(claim_text: str):
        return {"id": "2", "claim_text": claim_text, "created_at": "now"}

    def _fake_run_with_timeout(func, timeout_seconds=10):
        return func()

    monkeypatch.setattr(claims_service, "_insert_claim_direct", _fake_insert_direct)
    monkeypatch.setattr(claims_service, "_run_with_timeout", _fake_run_with_timeout)

    result = claims_service.insert_claim("direct")
    assert result["claim_text"] == "direct"


def test_insert_verification_history_supabase_path(monkeypatch) -> None:
    monkeypatch.setattr(settings, "SUPABASE_USE_DIRECT_DB", False)
    monkeypatch.setattr(settings, "SUPABASE_DIRECT_DB_URL", "")

    class _Resp:
        data = [
            {
                "id": "vh_1",
                "claim_text": "abc",
                "verification_result": "false",
                "verdict": "Likely false or unsupported",
                "credibility_score": 20,
                "summary": "No trusted sources found.",
                "sources": [],
            }
        ]

    def _fake_run_with_timeout(func, timeout_seconds=10):
        return _Resp()

    monkeypatch.setattr(claims_service, "_run_with_timeout", _fake_run_with_timeout)

    result = claims_service.insert_verification_history(
        claim_text="abc",
        verification_result="false",
        verdict="Likely false or unsupported",
        credibility_score=20,
        summary="No trusted sources found.",
        sources=[],
    )
    assert result["claim_text"] == "abc"
