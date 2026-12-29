from __future__ import annotations

from typing import Any

import logging

import requests

from app.config import settings

logger = logging.getLogger(__name__)


def search_google_fact_check_sources(claim_text: str) -> dict[str, Any]:
    """Search Google Fact Check Tools for claim-review evidence."""
    if not settings.GOOGLE_FACT_CHECK_API_KEY:
        return {
            "articles_found": 0,
            "articles": [],
            "warning": "Google Fact Check API key is not configured.",
        }

    params = {
        "query": claim_text,
        "key": settings.GOOGLE_FACT_CHECK_API_KEY,
        "languageCode": "en",
        "pageSize": 10,
    }

    try:
        response = requests.get(settings.GOOGLE_FACT_CHECK_API_URL, params=params, timeout=12)
        response.raise_for_status()
        payload = response.json()
    except requests.RequestException as exc:
        return {
            "articles_found": 0,
            "articles": [],
            "warning": f"Google Fact Check request failed: {exc}",
        }

    claims = payload.get("claims", [])
    articles: list[dict[str, Any]] = []

    for claim_item in claims:
        claim_text_value = str(claim_item.get("text", "")).strip()
        review_items = claim_item.get("claimReview", [])
        if not isinstance(review_items, list):
            continue

        for review in review_items:
            publisher = ((review.get("publisher") or {}).get("name") or "Google Fact Check").strip() or "Google Fact Check"
            review_url = str(review.get("url") or review.get("reviewUrl") or "").strip()
            textual_rating = str(review.get("textualRating") or "").strip()
            review_title = str(review.get("title") or claim_text_value or claim_text).strip()
            review_body = str(review.get("reviewBody") or textual_rating or claim_text_value).strip()
            published_date = str(review.get("reviewDate") or review.get("datePublished") or "").strip()

            articles.append(
                {
                    "source": publisher,
                    "title": review_title,
                    "description": review_body,
                    "url": review_url,
                    "published_at": published_date,
                    "fact_check_rating": textual_rating,
                    "claim_text": claim_text_value or claim_text,
                }
            )

    return {
        "articles_found": len(articles),
        "articles": articles,
    }
