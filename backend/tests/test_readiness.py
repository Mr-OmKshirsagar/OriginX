from datetime import datetime, timedelta, timezone

import pytest

from app.config import settings
from app.routes import claims
from app.services.claim_dna import compare_claims, build_claim_dna, fingerprint
from app.services.credibility_engine import generate_verification_result
from app.services.domain_security import analyze_domain_risk
from app.services.propagation_analysis import analyze_propagation
from app.services.bot_detection import detect_bots
from tests.conftest import create_test_client


def article(source, stance):
    return {"source": source, "stance_label": stance, "semantic_relevance_score": 90, "stance_confidence": 0.9}


def test_missing_evidence_abstains():
    result = generate_verification_result("claim", [])
    assert result["verification_result"] == "uncertain"
    assert result["credibility_score"] is None


def test_conflicting_evidence_abstains():
    result = generate_verification_result("claim", [article("Reuters", "supports"), article("BBC News", "contradicts")])
    assert result["verdict"] == "Conflicting evidence"


def test_duplicate_publisher_is_not_multiple_sources():
    result = generate_verification_result("claim", [article("Reuters", "supports")] * 4)
    assert result["verdict"] == "Limited evidence"


def test_two_contradicting_publishers():
    result = generate_verification_result("claim", [article("Reuters", "contradicts"), article("BBC News", "contradicts")])
    assert result["verification_result"] == "false"


def test_private_mode_never_touches_db(monkeypatch):
    monkeypatch.setattr(settings, "SHARED_DEMO_HISTORY", False)
    def forbidden(*args, **kwargs):
        pytest.fail("Private claim touched database")
    for name in ("insert_claim", "insert_verification_history", "check_verification_history", "get_claim_history"):
        monkeypatch.setattr(claims, name, forbidden)
    monkeypatch.setattr(claims, "search_news_sources", lambda _: {"articles": []})
    monkeypatch.setattr(claims, "generate_evidence_summary", lambda *args, **kwargs: "Insufficient evidence")
    with create_test_client() as client:
        res = client.post("/verify-claim", json={"text": "sample"})
        assert res.status_code == 200
        assert res.json()["credibility_score"] is None
        assert client.get("/history/verifications").status_code == 403
        assert client.get("/dashboard/summary").status_code == 403
        assert client.post("/verify-claim/final", json={"text": "sample"}).status_code == 200


def test_unavailable_provider_is_not_stored(monkeypatch):
    monkeypatch.setattr(claims, "check_verification_history", lambda _: None)
    monkeypatch.setattr(claims, "insert_claim", lambda _: None)
    def failed(_):
        raise RuntimeError("sensitive upstream error")
    def forbidden(**kwargs):
        pytest.fail("Unavailable verdict persisted")
    monkeypatch.setattr(claims, "search_news_sources", failed)
    monkeypatch.setattr(claims, "insert_verification_history", forbidden)
    res = create_test_client().post("/verify-claim", json={"text": "claim"})
    assert res.json()["verification_result"] == "unavailable"
    assert "sensitive upstream" not in res.text


def test_old_and_stale_cache_rejected():
    row = {"verdict": "Insufficient evidence", "verification_result": "uncertain",
           "created_at": datetime.now(timezone.utc).isoformat()}
    assert claims._reusable_verification(row)
    assert not claims._reusable_verification({**row, "verdict": "Likely false or unsupported"})
    assert not claims._reusable_verification({**row, "created_at": (datetime.now(timezone.utc) - timedelta(hours=7)).isoformat()})


@pytest.mark.parametrize("url", ["http://127.0.0.1", "http://[::1]", "http://localhost", "file:///etc/passwd",
                               "http://example.com:8080", "http://user:pass@example.com", "http://app.internal"])
def test_unsafe_url_never_scanned(monkeypatch, url):
    def forbidden(*args, **kwargs):
        pytest.fail("Unsafe URL sent to scanner")
    monkeypatch.setattr("app.services.domain_security._collect_url_metadata", forbidden)
    assert analyze_domain_risk(url)["domain_risk"] == "unknown"


def test_diagnostics_disabled_without_token(monkeypatch):
    monkeypatch.setattr(settings, "TEST_DB_API_TOKEN", "")
    assert create_test_client().get("/test-db/status").status_code == 404


def test_wrong_diagnostic_token(monkeypatch):
    monkeypatch.setattr(settings, "TEST_DB_API_TOKEN", "not-the-test-token")
    assert create_test_client().get("/test-db/status").status_code == 403


def test_claim_dna_unicode_stable_and_mutation():
    assert fingerprint("Metro   Service") == fingerprint("metro service")
    result = compare_claims("Metro closes for 2 hours", "Metro does not close for 24 hours")
    assert "numeric_context_changed" in result["mutation_signals"]
    assert "negation_changed" in result["mutation_signals"]
    assert compare_claims("मेट्रो उद्या बंद आहे", "मेट्रो उद्या बंद नाही")["similarity"] > 0


def test_dna_deduplicates_and_route(monkeypatch):
    monkeypatch.delenv("CLAIM_DNA_MODEL_DIR", raising=False)
    events = [{"user_id": "sample", "claim_text": text} for text in ["Metro closes for 2 hours", "Metro closes for 2 hours", "Metro closes for 24 hours"]]
    result = build_claim_dna(events)
    assert len(result["variants"]) == 2
    assert result["variants"][0]["occurrences"] == 2
    assert result["candidate_links"][0]["relationship"] == "similar_text_candidate"
    assert create_test_client().post("/analysis/claim-dna", json={"events": events}).status_code == 200


def test_graph_only_recorded_parent_relationship():
    events = [
        {"event_id": "a", "user_id": "parent", "claim_text": "sample", "timestamp": "2026-01-01T01:00:00Z"},
        {"event_id": "b", "parent_event_id": "a", "user_id": "reply", "claim_text": "sample", "timestamp": "2026-01-01T01:01:00Z"},
        {"event_id": "c", "user_id": "unlinked", "claim_text": "sample", "timestamp": None},
    ]
    result = analyze_propagation(events)
    assert result["earliest_observed"]["user_id"] == "parent"
    assert result["patient_zero"] is None
    assert result["edges"] == [{"source": "parent", "target": "reply", "weight": 1, "relationship": "recorded_reply"}]


def test_single_post_not_enough_to_flag_account():
    result = detect_bots([{"user_id": "sample", "claim_text": "sample", "timestamp": "2026-01-01T01:00:00Z"}])
    assert result["suspicious_accounts"] == []
    assert result["clusters"] == []
