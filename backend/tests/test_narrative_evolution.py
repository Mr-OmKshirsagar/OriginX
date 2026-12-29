from app.services import narrative_evolution as evo, semantic_embeddings as semantic
from tests.conftest import create_test_client
import pytest
import requests

BASE = "Metro service suspended for 2 hours tomorrow for maintenance."
MUTATED = "Metro service suspended for 24 hours tomorrow for maintenance."


def obs(eid="a", stamp="2026-06-12T02:30:00Z", *, platform="forum", user="alex", text=BASE, parent=None):
    return {"platform": platform, "event_id": eid, "timestamp": stamp, "user_id": user,
            "claim_text": text, "parent_event_id": parent}


def build(*records):
    return evo.build_narrative_evolution(list(records), provenance="submitted", comparison="lexical")


def test_demo_expected_counts_and_no_external_links():
    result = evo.synthetic_narrative_evolution("lexical")
    c = result["coverage"]
    assert (c["input_records"], c["unique_observations"], c["duplicate_records_collapsed"]) == (13, 12, 1)
    assert (c["dated_observations"], c["undated_observations"], c["recorded_parent_links"]) == (11, 1, 5)
    assert c["parent_rejection_reasons"] == {"parent_not_in_sample": 1, "unknown_timestamp": 1}
    assert c["unique_variants"] == 6 and c["distinct_platform_accounts"] == 10
    assert all(row["permalink"] is None for row in result["events"])
    assert sum(b["observations"] for b in result["timeline"]["buckets"]) == 11


def test_same_external_id_distinct_platforms_and_accounts():
    result = build(obs(), obs(platform="other"))
    assert result["coverage"]["unique_observations"] == 2
    assert result["coverage"]["distinct_platform_accounts"] == 2
    assert len({e["id"] for e in result["events"]}) == 2


def test_identified_duplicate_collapses_equal_timezone_and_normalized_text():
    result = build(obs(), obs(stamp="2026-06-12T08:00:00+05:30", text="  " + BASE.upper() + "   "))
    assert result["coverage"]["duplicate_records_collapsed"] == 1
    assert result["events"][0]["observations"] == 2


def test_conflicting_duplicate_excluded_and_parent_unresolved():
    result = build(obs(), obs(text=MUTATED), obs("b", "2026-06-12T03:00:00Z", parent="a"))
    assert result["coverage"]["conflicting_records_excluded"] == 2
    assert result["coverage"]["unique_observations"] == 1
    assert result["coverage"]["parent_rejection_reasons"] == {"parent_conflict": 1}
    assert not result["recorded_links"]


def test_missing_external_id_retained_not_claimed_unique():
    result = build(obs(None), obs(None))
    assert result["coverage"]["unidentified_records_retained"] == 2
    assert result["coverage"]["duplicate_records_collapsed"] == 0
    assert len(result["events"]) == 2


@pytest.mark.parametrize("stamp", [None, "2026-06-12", "2026-06-12T02:30:00", "bad", "1900-01-01T00:00:00Z"])
def test_missing_or_naive_timestamp_not_in_dated_timeline(stamp):
    result = build(obs(stamp=stamp))
    assert result["coverage"]["undated_observations"] == 1
    assert result["earliest_observed"] is None
    assert not result["timeline"]["buckets"]


def test_earliest_ties_preserved_not_origin():
    result = build(obs(), obs("b", user="bela", text=MUTATED))
    assert len(result["earliest_observed"]["event_ids"]) == 2
    link = result["candidate_relationships"][0]
    assert link["temporal_relation"] == "tied"
    assert link["earlier_variant"] is None and link["later_variant"] is None
    assert not result["recorded_links"]


def test_chronology_not_causal_and_directional_mutation():
    result = build(obs("b", "2026-06-12T03:30:00Z", text=MUTATED), obs())
    link = result["candidate_relationships"][0]
    assert link["temporal_relation"] == "ordered"
    assert link["gap_seconds"] == 3600
    assert "numeric_context_changed" in link["mutation_signals"]
    assert "24" in link["added_terms"] and "2" in link["removed_terms"]
    assert not result["recorded_links"]


def test_parent_reference_checks_and_distinct_reply_activity():
    parent = obs()
    child = obs("b", "2026-06-12T03:00:00Z", user="bela", text=MUTATED, parent="a")
    self_reply = obs("c", "2026-06-12T03:01:00Z", parent="a")
    result = build(parent, child, dict(child), self_reply, obs("d", "2026-06-12T01:00:00Z", parent="a"),
                   obs("e", parent="a"), obs("f", "2026-06-12T04:00:00Z", parent="f"),
                   obs("g", "2026-06-12T04:00:00Z", platform="other", parent="a"))
    assert len(result["recorded_links"]) == 2
    assert result["coverage"]["parent_rejection_reasons"] == {
        "parent_later_than_child": 1, "tied_timestamp": 1, "self_reference": 1, "parent_not_in_sample": 1}
    assert result["reply_activity"][0]["recorded_replies"] == 2
    assert result["reply_activity"][0]["distinct_other_replying_accounts"] == 1
    assert {e["variant_relation"] for e in result["recorded_links"]} == {"same_variant", "related_candidate"}


def test_unknown_accounts_not_identity_or_reach():
    result = build(obs(user="[deleted]"), obs("b", user="unknown"), obs("c", user=None))
    assert result["coverage"]["unknown_account_observations"] == 3
    assert result["coverage"]["distinct_platform_accounts"] == 0
    assert not result["reply_activity"]


def test_sparse_timeline_bounded_and_empty_counts_not_activity():
    result = build(obs(stamp="1970-01-01T00:00:00Z"), obs("b", "2100-12-31T23:59:59Z", text=MUTATED))
    buckets = result["timeline"]["buckets"]
    assert 2 <= len(buckets) <= 60
    assert sum(b["observations"] for b in buckets) == 2
    assert buckets[-1]["cumulative_observations"] == 2
    assert buckets[-1]["cumulative_variants"] == 2


def test_stable_event_and_variant_ids_under_input_reordering():
    data = [obs("b", "2026-06-12T03:30:00Z", text=MUTATED), obs()]
    a, b = build(*data), build(*reversed(data))
    assert a["events"] == b["events"]
    assert a["candidate_relationships"] == b["candidate_relationships"]


def test_truncated_record_not_mistaken_for_exact_variant():
    result = build(obs(text="x"*10001), obs("b", text=""))
    assert result["coverage"]["oversized_records_excluded"] == 1
    assert result["coverage"]["blank_records_excluded"] == 1
    assert not result["events"]


def test_semantic_cross_script_pairs_flow_to_evolution(monkeypatch):
    monkeypatch.setattr(semantic, "embed_texts", lambda _: semantic.EmbeddingBatch([[1,0],[0.999,0.01]]))
    result = evo.build_narrative_evolution([obs(), obs("b", "2026-06-12T03:00:00Z", text="मेट्रो उद्या बंद राहील.")],
                                           provenance="submitted", comparison="semantic")
    item = result["candidate_relationships"][0]
    assert item["cross_script"] and item["lexical_similarity"] == 0 and item["semantic_similarity"] > .9
    assert not result["recorded_links"]


def test_recorded_reply_does_not_assert_unrelated_content_is_variant():
    result = build(obs(), obs("b", "2026-06-12T03:00:00Z", text="New library opens next week", parent="a"))
    assert result["recorded_links"][0]["variant_relation"] == "different_or_unassessed"
    assert not result["recorded_links"][0]["mutation_signals"]


def test_api_modes_synthetic_and_input_validation(monkeypatch):
    from app.routes import analysis
    monkeypatch.setattr(analysis, "build_reddit_events", lambda **_: pytest.fail("Fictional sample queried provider"))
    client = create_test_client()
    result = client.post("/analysis/narrative-evolution", json={"mode":"synthetic","comparison":"lexical"})
    assert result.status_code == 200 and result.json()["provenance"] == "synthetic"
    assert client.post("/analysis/narrative-evolution", json={"mode":"synthetic","events":[obs()]}).status_code == 422
    assert client.post("/analysis/narrative-evolution", json={"mode":"submitted","events":[obs()]*201}).status_code == 422
    assert client.post("/analysis/narrative-evolution", json={"mode":"reddit","query":"x","post_limit":11}).status_code == 422
    assert client.post("/analysis/narrative-evolution", json={"mode":"submitted","events":[obs()],"comparison":"lexical"}).status_code == 200


def test_reddit_unavailable_no_fictional_data(monkeypatch):
    from app.routes import analysis
    def fail(**_): raise RuntimeError("secret detail")
    monkeypatch.setattr(analysis, "build_reddit_events", fail)
    response = create_test_client().post("/analysis/narrative-evolution", json={"mode":"reddit","query":"metro"})
    result = response.json()
    assert response.status_code == 200
    assert result["provenance"] == "reddit" and result["provider_status"] == "unavailable"
    assert not result["events"] and "secret detail" not in response.text


def test_reddit_partial_discloses_collection_failure(monkeypatch):
    from app.routes import analysis
    def collect(**kw):
        kw["collection_report"].update({"comment_requests_failed": 1,"posts_returned":1,"comments_returned":0})
        return [obs(platform="malicious")]
    monkeypatch.setattr(analysis, "build_reddit_events", collect)
    result = create_test_client().post("/analysis/narrative-evolution", json={"mode":"reddit","query":"metro","comparison":"lexical"}).json()
    assert result["provider_status"] == "partial" and result["events"][0]["platform"] == "reddit"
    assert result["collection"]["comment_requests_failed"] == 1


def test_comment_request_failure_is_counted(monkeypatch):
    from app.services import reddit_propagation as reddit
    monkeypatch.setattr(reddit, "search_reddit_posts", lambda *args, **kw: [{"post_id":"a","claim_text":BASE}])
    def failed(*args,**kw): raise requests.ConnectionError("blocked")
    monkeypatch.setattr(reddit.requests, "get", failed)
    report = {}
    assert len(reddit.build_reddit_events("metro", collection_report=report)) == 1
    assert report["comment_requests_attempted"] == report["comment_requests_failed"] == 1
    assert report["comment_requests_completed"] == 0


def test_verify_reddit_integration_reuses_dna_without_second_inference(monkeypatch):
    from app.services import reddit_propagation as reddit
    monkeypatch.delenv("CLAIM_DNA_MODEL_DIR", raising=False)
    monkeypatch.setattr(reddit, "build_reddit_events", lambda **kw: [obs(), obs("b", text=MUTATED)])
    result = reddit.analyze_reddit_propagation("metro", include_evolution=True)
    assert result["narrative_evolution"]["coverage"]["unique_variants"] == 2
    assert result["claim_dna"] is result["narrative_evolution"]["claim_dna"]
