import pytest

from app.services import semantic_embeddings as semantic
from app.services.claim_dna import build_claim_dna, compare_claims
from tests.conftest import create_test_client


def events(*texts):
    return [{"user_id": "submitted", "event_id": f"id-{i}", "claim_text": text} for i, text in enumerate(texts)]


def test_lexical_mode_never_loads_model(monkeypatch):
    monkeypatch.setenv("CLAIM_DNA_MODEL_DIR", "/nonexistent")
    def forbidden(_):
        pytest.fail("Lexical mode loaded local model")
    monkeypatch.setattr(semantic, "embed_texts", forbidden)
    result = build_claim_dna(events("metro closes today", "metro closes tomorrow"), mode="lexical")
    assert result["semantic"]["status"] == "not_requested"
    assert result["candidate_links"][0]["semantic_similarity"] is None
    assert result["coverage"]["semantic_pairs_evaluated"] == 0


def test_auto_missing_local_model_is_explicit(monkeypatch):
    monkeypatch.delenv("CLAIM_DNA_MODEL_DIR", raising=False)
    result = build_claim_dna(events("metro closes today", "metro closes tomorrow"))
    assert result["semantic"]["status"] == "not_configured"
    assert "Only lexical" in result["semantic"]["warning"]
    assert result["candidate_links"][0]["candidate_basis"] == "lexical"


def test_auto_broken_model_falls_back_and_strict_abstains(monkeypatch):
    monkeypatch.setenv("CLAIM_DNA_MODEL_DIR", "/missing")
    def unavailable(_):
        raise semantic.SemanticUnavailable("Local model unavailable.")
    monkeypatch.setattr(semantic, "embed_texts", unavailable)
    sample = events("metro closes today", "metro closes tomorrow")
    auto = build_claim_dna(sample)
    assert auto["semantic"]["status"] == "unavailable"
    assert auto["candidate_links"][0]["semantic_similarity"] is None
    response = create_test_client().post("/analysis/claim-dna", json={"events": sample, "mode": "semantic"})
    assert response.status_code == 503


def test_cross_script_semantic_candidate_and_unrelated_excluded(monkeypatch):
    # Deterministic stub tests the API contract, not model quality.
    monkeypatch.setattr(semantic, "embed_texts", lambda _: semantic.EmbeddingBatch([[1, 0], [0.99, 0.01], [0, 1]]))
    result = build_claim_dna(events("Library closes Monday", "पुस्तकालय सोमवार को बंद रहेगा", "Different event"), mode="semantic")
    assert result["semantic"]["status"] == "ready"
    assert result["coverage"]["semantic_pairs_evaluated"] == 3
    assert len(result["candidate_links"]) == 1
    link = result["candidate_links"][0]
    assert link["lexical_similarity"] == 0
    assert link["semantic_similarity"] > 0.98
    assert link["relationship"] == "semantic_related_candidate"
    assert link["cross_script"] is True
    assert link["candidate_basis"] == "semantic"
    assert "truth" in result["limitation"]


def test_truncated_inputs_not_scored_semantically(monkeypatch):
    monkeypatch.setattr(semantic, "embed_texts", lambda _: semantic.EmbeddingBatch([[1, 0], [1, 0]], frozenset({1})))
    result = build_claim_dna(events("metro service closed", "metro service closes"), mode="semantic")
    assert not result["candidate_links"]
    assert result["coverage"]["semantic_pairs_evaluated"] == 0
    assert len(result["semantic"]["truncated_variant_ids"]) == 1


def test_invalid_embedding_rejected_in_strict_mode(monkeypatch):
    monkeypatch.setattr(semantic, "embed_texts", lambda _: semantic.EmbeddingBatch([[1, 0], [float("nan"), 0]]))
    with pytest.raises(semantic.SemanticUnavailable):
        build_claim_dna(events("sample a", "sample b"), mode="semantic")


def test_numbers_normalized_across_scripts():
    assert "numeric_context_changed" not in compare_claims("Metro closes for 2 hours", "मेट्रो २ तास बंद राहील")["mutation_signals"]
    assert "numeric_context_changed" in compare_claims("Metro closes for 2 hours", "मेट्रो २४ तास बंद राहील")["mutation_signals"]


def test_api_bound_and_mode():
    client = create_test_client()
    assert client.post("/analysis/claim-dna", json={"events": events(*["claim"] * 101)}).status_code == 422
    assert client.post("/analysis/claim-dna", json={"events": events("claim"), "mode": "magic"}).status_code == 422


@pytest.mark.parametrize("left,right", [([], []), ([1], [1, 0]), ([0], [1]), ([float("inf")], [1])])
def test_cosine_invalid_vectors(left, right):
    with pytest.raises(ValueError):
        semantic.cosine_similarity(left, right)
