from tests.conftest import create_test_client
from app.utils.caching import clear_claim_cache


def test_verify_claim_generated_includes_explainability(monkeypatch) -> None:
    from app.routes import claims as route_module

    clear_claim_cache()

    monkeypatch.setattr(route_module, "check_verification_history", lambda _claim_text: None)
    monkeypatch.setattr(route_module, "insert_claim", lambda _claim_text: {"id": "1"})
    monkeypatch.setattr(
        route_module,
        "search_news_sources",
        lambda _claim_text: {
            "articles_found": 1,
            "articles": [
                {
                    "source": "Reuters",
                    "title": "City update",
                    "description": "d",
                    "url": "https://example.com/1",
                    "similarity_score": 88,
                }
            ],
        },
    )
    monkeypatch.setattr(
        route_module,
        "generate_verification_result",
        lambda _claim_text, _articles: {
            "verification_result": "true",
            "verdict": "Likely true",
            "credibility_score": 86,
            "top_credible_articles": _articles,
            "score_breakdown": {
                "mean_article_quality": 84.0,
                "trusted_ratio": 1.0,
                "support_ratio": 0.9,
                "contradiction_ratio": 0.0,
            },
            "explainability": {
                "headline": "Credibility score 86/100 is driven by trust, relevance, and stance alignment.",
                "reasons": ["Strong trusted evidence."],
                "top_sources": ["Reuters"],
                "signals": {
                    "trusted_sources_percent": 100,
                    "supporting_evidence_percent": 90,
                    "contradicting_evidence_percent": 0,
                    "average_article_quality": 84,
                },
            },
        },
    )
    monkeypatch.setattr(
        route_module,
        "generate_evidence_summary",
        lambda _claim_text, _articles, output_language="en": "Evidence supports the claim.",
    )
    monkeypatch.setattr(route_module, "insert_verification_history", lambda **_kwargs: {"id": "vh_1"})
    monkeypatch.setattr(route_module, "localize_evidence_articles", lambda articles, output_language="en": articles)

    client = create_test_client()
    response = client.post("/verify-claim", json={"text": "City water supply safe"})

    assert response.status_code == 200
    payload = response.json()
    assert payload["verification_result"] == "true"
    assert payload["verdict"] == "Likely true"
    assert "score_breakdown" in payload
    assert "explainability" in payload
    assert payload["explainability"]["signals"]["trusted_sources_percent"] == 100


def test_verify_claim_history_derives_explainability_when_missing(monkeypatch) -> None:
    from app.routes import claims as route_module

    clear_claim_cache()

    called = {"count": 0}

    monkeypatch.setattr(
        route_module,
        "check_verification_history",
        lambda _claim_text: {
            "verification_result": "false",
            "verdict": "Likely false or unsupported",
            "credibility_score": 22,
            "sources": [{"source": "BBC", "title": "t", "description": "d", "similarity_score": 30}],
        },
    )

    def _derived_result(_claim_text, _articles):
        called["count"] += 1
        return {
            "verification_result": "false",
            "verdict": "Likely false or unsupported",
            "credibility_score": 22,
            "top_credible_articles": [],
            "score_breakdown": {
                "mean_article_quality": 30.0,
                "trusted_ratio": 1.0,
                "support_ratio": 0.0,
                "contradiction_ratio": 0.6,
            },
            "explainability": {
                "headline": "Credibility score 22/100 is driven by trust, relevance, and stance alignment.",
                "reasons": ["Contradictory evidence is elevated."],
                "top_sources": ["BBC"],
                "signals": {
                    "trusted_sources_percent": 100,
                    "supporting_evidence_percent": 0,
                    "contradicting_evidence_percent": 60,
                    "average_article_quality": 30,
                },
            },
        }

    monkeypatch.setattr(route_module, "generate_verification_result", _derived_result)
    monkeypatch.setattr(
        route_module,
        "generate_evidence_summary",
        lambda _claim_text, _articles, output_language="en": "Most reliable evidence contradicts the claim.",
    )
    monkeypatch.setattr(route_module, "localize_evidence_articles", lambda articles, output_language="en": articles)

    client = create_test_client()
    response = client.post("/verify-claim", json={"text": "City water supply poisoned"})

    assert response.status_code == 200
    payload = response.json()
    assert called["count"] == 1
    assert "score_breakdown" in payload
    assert "explainability" in payload
    assert payload["explainability"]["signals"]["contradicting_evidence_percent"] == 60


def test_verify_claim_final_history_derives_verdict_and_explainability(monkeypatch) -> None:
    from app.routes import claims as route_module

    clear_claim_cache()

    monkeypatch.setattr(
        route_module,
        "get_claim_history",
        lambda _claim_text: [
            {
                "verification_result": "false",
                "credibility_score": 18,
                "summary": "Authorities confirmed that the water supply is safe.",
                "sources": [{"source": "Reuters"}],
            }
        ],
    )
    monkeypatch.setattr(
        route_module,
        "generate_verification_result",
        lambda _claim_text, _articles: {
            "verification_result": "false",
            "verdict": "Likely false or unsupported",
            "credibility_score": 18,
            "top_credible_articles": [],
            "score_breakdown": {
                "mean_article_quality": 44.0,
                "trusted_ratio": 1.0,
                "support_ratio": 0.0,
                "contradiction_ratio": 0.0,
            },
            "explainability": {
                "headline": "Credibility score 18/100 is driven by trust, relevance, and stance alignment.",
                "reasons": ["Supportive evidence is weak."],
                "top_sources": ["Reuters"],
                "signals": {
                    "trusted_sources_percent": 100,
                    "supporting_evidence_percent": 0,
                    "contradicting_evidence_percent": 0,
                    "average_article_quality": 44,
                },
            },
        },
    )
    monkeypatch.setattr(
        route_module,
        "generate_evidence_summary",
        lambda _claim_text, _articles, output_language="en": "Authorities confirmed that the water supply is safe.",
    )

    client = create_test_client()
    response = client.post("/verify-claim/final", json={"text": "City water supply poisoned"})

    assert response.status_code == 200
    payload = response.json()
    assert payload["verdict"] == "Likely false or unsupported"
    assert payload["language_used"] == "en"
    assert payload["language_fallback_reason"] is None
    assert "score_breakdown" in payload
    assert "explainability" in payload
