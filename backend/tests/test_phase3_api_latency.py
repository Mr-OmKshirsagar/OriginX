import time

from tests.conftest import create_test_client


def test_verify_claim_cache_hit_is_faster_and_skips_search(monkeypatch) -> None:
    from app.routes import claims as route_module
    from app.utils.caching import clear_claim_cache

    clear_claim_cache()

    search_call_count = {"count": 0}

    def _slow_search(_claim_text: str):
        search_call_count["count"] += 1
        time.sleep(0.08)
        return {
            "articles_found": 1,
            "articles": [
                {
                    "source": "Reuters",
                    "title": "City update",
                    "url": "https://example.com/1",
                    "description": "desc",
                    "similarity_score": 80,
                }
            ],
        }

    monkeypatch.setattr(route_module, "check_verification_history", lambda _claim_text: None)
    monkeypatch.setattr(route_module, "insert_claim", lambda claim_text: {"id": "1", "claim_text": claim_text})
    monkeypatch.setattr(route_module, "search_news_sources", _slow_search)
    monkeypatch.setattr(
        route_module,
        "generate_verification_result",
        lambda _claim_text, _articles: {
            "claim": "the city water supply",
            "verification_result": "true",
            "verdict": "Likely true",
            "credibility_score": 87,
            "top_credible_articles": [
                {
                    "source": "Reuters",
                    "title": "City update",
                    "description": "desc",
                    "similarity_score": 80,
                }
            ],
        },
    )
    monkeypatch.setattr(
        route_module,
        "generate_evidence_summary",
        lambda _claim_text, _articles, output_language="en": "Summary",
    )
    monkeypatch.setattr(route_module, "insert_verification_history", lambda **_kwargs: {"id": "vh_1"})
    monkeypatch.setattr(
        route_module,
        "localize_evidence_articles",
        lambda articles, output_language="en": articles,
    )

    client = create_test_client()

    start_first = time.perf_counter()
    first_response = client.post("/verify-claim", json={"text": "The city water supply", "language": "en"})
    first_elapsed = time.perf_counter() - start_first

    start_second = time.perf_counter()
    second_response = client.post("/verify-claim", json={"text": "The city water supply", "language": "en"})
    second_elapsed = time.perf_counter() - start_second

    assert first_response.status_code == 200
    assert second_response.status_code == 200
    assert search_call_count["count"] == 1
    assert second_elapsed < first_elapsed * 0.6


def test_verify_claim_cache_hit_preserves_language_fallback_metadata(monkeypatch) -> None:
    from app.routes import claims as route_module
    from app.utils.caching import clear_claim_cache

    clear_claim_cache()

    def _slow_search(_claim_text: str):
        time.sleep(0.05)
        return {
            "articles_found": 1,
            "articles": [
                {
                    "source": "AP",
                    "title": "Claim update",
                    "url": "https://example.com/2",
                    "description": "desc",
                    "similarity_score": 77,
                }
            ],
        }

    monkeypatch.setattr(route_module, "check_verification_history", lambda _claim_text: None)
    monkeypatch.setattr(route_module, "insert_claim", lambda claim_text: {"id": "1", "claim_text": claim_text})
    monkeypatch.setattr(route_module, "search_news_sources", _slow_search)
    monkeypatch.setattr(
        route_module,
        "generate_verification_result",
        lambda _claim_text, _articles: {
            "claim": "sample",
            "verification_result": "inconclusive",
            "verdict": "INCONCLUSIVE",
            "credibility_score": 50,
            "top_credible_articles": [
                {
                    "source": "AP",
                    "title": "Claim update",
                    "description": "desc",
                    "similarity_score": 77,
                }
            ],
        },
    )
    monkeypatch.setattr(
        route_module,
        "generate_evidence_summary",
        lambda _claim_text, _articles, output_language="en": "Summary",
    )
    monkeypatch.setattr(route_module, "insert_verification_history", lambda **_kwargs: {"id": "vh_1"})
    monkeypatch.setattr(
        route_module,
        "localize_evidence_articles",
        lambda articles, output_language="en": articles,
    )

    client = create_test_client()

    first_response = client.post("/verify-claim", json={"text": "Sample claim", "language": "en"})
    assert first_response.status_code == 200

    second_response = client.post("/verify-claim", json={"text": "Sample claim", "language": "zz"})
    assert second_response.status_code == 200

    payload = second_response.json()
    assert payload["language_used"] == "en"
    assert payload["language_fallback_reason"] is not None
