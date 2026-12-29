from typing import Any

from app.config import settings
from app.services.news_verification import _is_trusted_source as _region_aware_is_trusted_source


def _is_trusted_source(source_name: str) -> bool:
    return _region_aware_is_trusted_source(source_name, region_code=None)


def _safe_similarity_score(article: dict[str, Any]) -> int:
    try:
        return int(article.get("similarity_score", 0))
    except (TypeError, ValueError):
        return 0


def _safe_relevance_score(article: dict[str, Any]) -> int:
    try:
        return int(article.get("semantic_relevance_score", article.get("similarity_score", 0)))
    except (TypeError, ValueError):
        return 0


def _normalized_stance(article: dict[str, Any]) -> str:
    return str(article.get("stance_label", "related")).strip().lower() or "related"


def _safe_stance_confidence(article: dict[str, Any]) -> float:
    try:
        value = float(article.get("stance_confidence", 0.5))
    except (TypeError, ValueError):
        value = 0.5
    return max(0.0, min(value, 1.0))


def _is_high_similarity(article: dict[str, Any]) -> bool:
    return _safe_relevance_score(article) >= settings.CREDIBILITY_RELEVANCE_MIN


def _stance_score(article: dict[str, Any]) -> int:
    stance = _normalized_stance(article)
    confidence = _safe_stance_confidence(article)

    if stance == "supports":
        return int(70 + (confidence * 30))
    if stance == "contradicts":
        return int((1.0 - confidence) * 25)
    if stance == "unrelated":
        return int(10 + (confidence * 10))
    return int(45 + (confidence * 20))


def _article_quality_score(article: dict[str, Any]) -> int:
    source_score = 100 if _is_trusted_source(str(article.get("source", ""))) else 35
    relevance_score = _safe_relevance_score(article)
    stance_score = _stance_score(article)

    weighted = (0.30 * source_score) + (0.45 * relevance_score) + (0.25 * stance_score)
    return max(0, min(int(round(weighted)), 100))


def _enriched_article(article: dict[str, Any]) -> dict[str, Any]:
    enriched = dict(article)
    enriched["semantic_relevance_score"] = _safe_relevance_score(article)
    enriched["stance_label"] = _normalized_stance(article)
    enriched["stance_confidence"] = _safe_stance_confidence(article)
    enriched["article_quality_score"] = _article_quality_score(article)
    return enriched


def select_top_credible_articles(articles: list[dict[str, Any]], limit: int = 3) -> list[dict[str, Any]]:
    enriched_articles = [_enriched_article(article) for article in articles]
    credible_articles = [
        article
        for article in enriched_articles
        if _is_trusted_source(str(article.get("source", "")))
        and _is_high_similarity(article)
        and article.get("stance_label") in {"supports", "contradicts", "related"}
    ]
    credible_articles.sort(key=lambda article: int(article.get("article_quality_score", 0)), reverse=True)
    return credible_articles[:limit]


def generate_verification_result(claim_text: str, articles: list[dict[str, Any]]) -> dict[str, Any]:
    """Report observed evidence, not a probability that a claim is true.

    Snippet-level stance signals are heuristic. Only relevant, directional evidence
    from distinct trusted publishers can support a definitive directional verdict.
    """
    enriched = [_enriched_article(article) for article in articles]
    ranked = sorted(enriched, key=lambda a: a["article_quality_score"], reverse=True)
    directional = {}
    for article in ranked:
        if (not _is_high_similarity(article)
                or not _is_trusted_source(str(article.get("source", "")))
                or article["stance_label"] not in {"supports", "contradicts"}
                or article["stance_confidence"] < 0.7):
            continue
        publisher = str(article["source"]).strip().casefold()
        # Count a publisher once per stance; syndication is not independent evidence.
        directional.setdefault((publisher, article["stance_label"]), article)
    supporting = [a for (_, stance), a in directional.items() if stance == "supports"]
    contradicting = [a for (_, stance), a in directional.items() if stance == "contradicts"]
    total = len(supporting) + len(contradicting)
    support_weight = sum(a["stance_confidence"] for a in supporting)
    contradiction_weight = sum(a["stance_confidence"] for a in contradicting)
    score = round(100 * support_weight / (support_weight + contradiction_weight)) if total else None

    if supporting and contradicting:
        result, verdict = "uncertain", "Conflicting evidence"
    elif len(supporting) >= 2:
        result, verdict = "true", "Supported by available evidence"
    elif len(contradicting) >= 2:
        result, verdict = "false", "Contradicted by available evidence"
    elif total:
        result, verdict = "uncertain", "Limited evidence"
    else:
        result, verdict = "uncertain", "Insufficient evidence"

    return {
        "claim": claim_text,
        "verification_result": result,
        "verdict": verdict,
        "credibility_score": score,
        "top_credible_articles": select_top_credible_articles(articles),
        "score_breakdown": {
            "mean_article_quality": round(sum(a["article_quality_score"] for a in ranked) / len(ranked), 2) if ranked else 0,
            "trusted_ratio": round(sum(_is_trusted_source(str(a.get("source", ""))) for a in ranked) / len(ranked), 2) if ranked else 0,
            "support_ratio": round(len(supporting) / total, 2) if total else 0,
            "contradiction_ratio": round(len(contradicting) / total, 2) if total else 0,
            "supporting_publishers": len(supporting),
            "contradicting_publishers": len(contradicting),
        },
    }
