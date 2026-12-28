from datetime import datetime, timezone

import pytest

from app.services.evidence_graph import build_evidence_graph, citation_url, matching_passages, synthetic_evidence_graph
from tests.conftest import create_test_client

CLAIM = "Metro services will close for 24 hours tomorrow for maintenance."
COPY = "Officials confirmed metro services will close for 24 hours tomorrow for maintenance."


def article(title="Metro update", description=COPY, source="Demo Outlet", url="https://example.com/a", date="2026-05-01T10:00:00+05:30"):
    return {"title": title, "description": description, "source": source, "url": url, "published_at": date}


def graph(*articles, **kwargs):
    return build_evidence_graph(CLAIM, list(articles), provenance="newsapi", **kwargs)


def records(result):
    return [n for n in result["nodes"] if n["kind"] == "article"]


def test_cue_in_unrelated_sentence_does_not_become_evidence():
    answer = matching_passages(CLAIM, "Library officials confirmed an art exhibition.", "Metro services will close for 24 hours tomorrow for maintenance.")
    assert answer["signal"] == "related"
    assert all(not p["support_cues"] for p in answer["passages"])


def test_unconfirmed_is_not_confirmation():
    answer = matching_passages(CLAIM, "", "Unconfirmed report: metro services will close for 24 hours tomorrow for maintenance.")
    assert answer["signal"] == "related"


def test_conflicting_passages_keep_both_cues():
    answer = matching_passages(CLAIM, "", COPY + " Officials denied that metro services will close for 24 hours tomorrow for maintenance.")
    assert answer["signal"] == "mixed_cues"
    assert any(p["support_cues"] for p in answer["passages"])
    assert any(p["challenge_cues"] for p in answer["passages"])


def test_numeric_variant_does_not_become_truth():
    result = matching_passages(CLAIM, "", "Metro services will close for 2 hours tomorrow for maintenance.")
    assert result["signal"] == "related"
    assert "numeric_context_changed" in result["passages"][0]["mutation_signals"]


def test_canonical_tracking_duplicates_collapse_nontracking_distinct():
    result = graph(article(url="https://example.com/a?story=1&utm_source=one"),
                   article(url="https://www.example.com/a?utm_source=two&story=1#section"),
                   article(url="https://example.com/a?story=2"))
    assert result["coverage"]["unique_articles"] == 2
    assert result["coverage"]["duplicate_observations"] == 1
    assert sorted(n["duplicate_observations"] for n in records(result)) == [1, 2]


def test_same_url_conflicting_snippets_not_discarded():
    result = graph(article(), article(description="Officials denied that metro services will close for 24 hours tomorrow for maintenance."))
    assert len(records(result)) == 2
    assert {n["signal"] for n in records(result)} == {"support_cue", "challenge_cue"}
    assert result["coverage"]["possible_dependence_groups"] == 1


def test_cross_publisher_copy_group_and_singleton_not_independent():
    result = graph(article(source="A"), article(source="B", url="https://example.org/b"),
                   article(source="C", url="https://example.net/c", description="A new art exhibition opens next week."))
    groups = result["groups"]
    linked = next(g for g in groups if len(g["article_ids"]) == 2)
    assert "near_identical_snippet" in linked["links"][0]["reasons"]
    assert next(g for g in groups if len(g["article_ids"]) == 1)["status"] == "independence_not_verified"


def test_unknown_publishers_do_not_group_unrelated_articles():
    result = graph(article(source="Unknown", url="", description="A blue train has arrived."),
                   article(source="Unknown", url="", title="Other", description="A school opened."))
    assert result["coverage"]["reported_publishers"] == 0
    assert result["coverage"]["possible_dependence_groups"] == 0


@pytest.mark.parametrize("url", ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd",
                                 "http://127.0.0.1/a", "http://localhost/a", "http://a.internal/x",
                                 "https://user:secret@example.com", "https://example.com:99/x",
                                 "https://example.com/\nfoo", "https://example.com\\evil"])
def test_unsafe_citations_not_linked(url):
    assert citation_url(url) is None


def test_date_unknown_precision_utc_and_order():
    result = graph(article(date="2026-05-01T10:00:00+05:30"), article(url="https://example.com/b", date="2026-05-01T03:00:00Z"),
                   article(url="https://example.com/c", date="2026-04-30"),
                   article(url="https://example.com/d", date="not a date"),
                   article(url="https://example.com/e", date="2026-05-01T12:00:00"))
    mapping = {n["id"]: n for n in records(result)}
    assert [mapping[id]["published_at"] for id in result["timeline"]] == ["2026-04-30", "2026-05-01T03:00:00Z", "2026-05-01T04:30:00Z"]
    assert mapping[result["timeline"][0]]["date_precision"] == "date"
    assert sum(n["published_at"] is None for n in mapping.values()) == 2


def test_graph_integrity_no_evidence_inherited_by_variants(monkeypatch):
    monkeypatch.delenv("CLAIM_DNA_MODEL_DIR", raising=False)
    result = graph(article(), variants=["Metro services will close for 2 hours tomorrow for maintenance."])
    ids = [n["id"] for n in result["nodes"]]
    assert len(ids) == len(set(ids))
    assert all(e["source"] in ids and e["target"] in ids for e in result["edges"])
    assert all(e["target"] == result["claim_id"] for e in result["edges"] if e["kind"] == "support_cue")
    assert any(e["kind"] == "narrative_candidate" for e in result["edges"])
    assert result["claim_dna"]["semantic"]["status"] == "not_configured"


def test_synthetic_is_explicit_and_never_retrieves(monkeypatch):
    monkeypatch.delenv("CLAIM_DNA_MODEL_DIR", raising=False)
    from app.routes import analysis
    monkeypatch.setattr(analysis, "search_news_sources", lambda _: pytest.fail("Synthetic mode contacted provider"))
    response = create_test_client().post("/analysis/evidence-graph", json={"mode": "synthetic"})
    assert response.status_code == 200
    result = response.json()
    assert result["provenance"] == "synthetic"
    assert result["coverage"]["unique_articles"] == 5
    assert result["coverage"]["duplicate_observations"] == 1
    assert result["coverage"]["possible_dependence_groups"] == 1
    assert all(n["url"] is None for n in records(result))
    assert create_test_client().post("/analysis/evidence-graph", json={"mode":"synthetic","claim":"custom"}).status_code == 422


def test_live_provider_failure_does_not_substitute_demo(monkeypatch):
    from app.routes import analysis
    def failed(_): raise ValueError("missing provider credential")
    monkeypatch.setattr(analysis, "search_news_sources", failed)
    response = create_test_client().post("/analysis/evidence-graph", json={"claim": CLAIM})
    result = response.json()
    assert response.status_code == 200
    assert result["provenance"] == "newsapi"
    assert result["provider_status"] == "unavailable"
    assert result["coverage"]["unique_articles"] == 0
    assert len(result["nodes"]) == 1
    assert "credential" not in response.text


def test_live_provider_only_primary_sent(monkeypatch):
    from app.routes import analysis
    monkeypatch.delenv("CLAIM_DNA_MODEL_DIR", raising=False)
    queries = []
    def provider(query):
        queries.append(query)
        return {"articles": [article()]}
    monkeypatch.setattr(analysis, "search_news_sources", provider)
    result = create_test_client().post("/analysis/evidence-graph", json={"claim": CLAIM, "variants": ["Other variant"]}).json()
    assert queries == [CLAIM]
    assert result["provider_status"] == "available"
    assert result["retrieved_at"]
    assert records(result)[0]["url"] == "https://example.com/a"
    assert records(result)[0]["description"] == COPY


def test_limits_and_blank_claim():
    client = create_test_client()
    assert client.post("/analysis/evidence-graph", json={"claim":"  "}).status_code == 422
    assert client.post("/analysis/evidence-graph", json={"claim":CLAIM,"variants":["x"]*13}).status_code == 422
    assert client.post("/analysis/evidence-graph", json={"claim":CLAIM,"variants":["x"*5001]}).status_code == 422
    result = graph(*[article(url=f"https://example.com/{i}") for i in range(35)])
    assert result["coverage"]["input_records"] == 35
    assert result["coverage"]["records_examined"] == 30


def test_verify_graph_reuses_original_provider_records(monkeypatch):
    from app.routes import claims
    from app.config import settings
    monkeypatch.setattr(settings, "SHARED_DEMO_HISTORY", False)
    calls = []
    def lookup(claim):
        calls.append(claim)
        return {"articles": [article()]}
    monkeypatch.setattr(claims, "search_news_sources", lookup)
    monkeypatch.setattr(claims, "generate_evidence_summary", lambda *args, **kwargs: "Summary")
    response = create_test_client().post("/verify-claim", json={"text": CLAIM, "include_evidence_graph": True})
    assert response.status_code == 200
    assert len(calls) == 1
    assert records(response.json()["evidence_graph"])[0]["description"] == COPY


def test_cached_graph_clearly_marks_provenance(monkeypatch):
    from app.routes import claims
    now = datetime.now(timezone.utc).isoformat()
    monkeypatch.setattr(claims, "check_verification_history", lambda _: {"created_at": now, "verification_result":"uncertain", "verdict":"Limited evidence", "sources":[article()]})
    monkeypatch.setattr(claims, "search_news_sources", lambda _: pytest.fail("Cache should not perform live lookup"))
    monkeypatch.setattr(claims, "generate_evidence_summary", lambda *args, **kwargs: "Summary")
    response = create_test_client().post("/verify-claim", json={"text": CLAIM, "include_evidence_graph": True})
    assert response.status_code == 200
    result = response.json()["evidence_graph"]
    assert result["provenance"] == "cached_newsapi"
    assert result["retrieved_at"] == now


def test_group_counts_do_not_multiply_copied_support(monkeypatch):
    monkeypatch.delenv("CLAIM_DNA_MODEL_DIR", raising=False)
    result = synthetic_evidence_graph()
    assert result["coverage"]["signals"]["support_cue"] == 2
    assert result["review"]["groups_with_support_cues"] == 1
    assert result["review"]["groups_with_challenge_cues"] == 1
    assert result["review"]["state"] == "conflicting_cues"


def test_same_group_can_have_conflicting_cues():
    result = graph(article(), article(description="Officials denied that metro services will close for 24 hours tomorrow for maintenance."))
    assert result["review"]["groups_with_both"] == 1
    assert result["review"]["state"] == "conflicting_cues"
