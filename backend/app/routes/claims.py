from typing import Any, Literal
from datetime import datetime

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.config import settings
from app.services.claims_service import (
    check_verification_history,
    get_dashboard_summary,
    get_claim_history,
    get_monthly_verification_count,
    get_recent_verifications,
    insert_claim,
    insert_verification_history,
)
from app.services.credibility_engine import generate_verification_result
from app.services.gemini_summary import generate_evidence_summary, localize_evidence_articles
from app.services.news_verification import search_news_sources
from app.services.reddit_propagation import analyze_reddit_propagation
from app.utils.text_processing import preprocess_claim_text
from app.utils.caching import get_cached_claim_result, set_cached_claim_result

router = APIRouter()


def _raise_internal_server_error() -> None:
    raise HTTPException(status_code=500, detail="Unexpected server error.")


def _raise_operation_failed() -> None:
    raise HTTPException(status_code=500, detail="Operation failed.")


class VerifyClaimRequest(BaseModel):
    text: str = Field(min_length=1)
    language: str | None = None


class FinalVerifyRequest(BaseModel):
    text: str = Field(min_length=1)
    language: str | None = None
    include_propagation: bool = False
    propagation_query: str | None = None
    reddit_limit: int = 10
    include_reddit_comments: bool = True
    reddit_comments_per_post: int = 5


# ============ Response Contract Models ============
# These enforce the shape and types expected by the frontend.

class SourceArticle(BaseModel):
    """Article source in verification results."""
    source: str = Field(..., description="Source name/publication")
    title: str = Field(..., description="Article title")
    url: str = Field(..., description="Article URL")
    similarity_score: int = Field(..., ge=0, le=100, description="Relevance score 0-100")
    published_at: str | None = Field(None, description="Publication timestamp")
    description: str | None = Field(None, description="Article snippet/description")


class ScoreBreakdown(BaseModel):
    """Credibility score component breakdown."""
    mean_article_quality: float = Field(..., ge=0, le=1, description="Average quality of matching articles")
    trusted_ratio: float = Field(..., ge=0, le=1, description="Fraction of trusted sources")
    support_ratio: float = Field(..., ge=0, le=1, description="Fraction of supporting vs contradicting evidence")
    contradiction_ratio: float = Field(..., ge=0, le=1, description="Fraction with contradictions")


class ExplainabilitySignals(BaseModel):
    trusted_sources_percent: int = Field(..., ge=0, le=100)
    supporting_evidence_percent: int = Field(..., ge=0, le=100)
    contradicting_evidence_percent: int = Field(..., ge=0, le=100)
    average_article_quality: int = Field(..., ge=0, le=100)


class ExplainabilityDetails(BaseModel):
    headline: str
    reasons: list[str] = Field(default_factory=list)
    top_sources: list[str] = Field(default_factory=list)
    signals: ExplainabilitySignals


class VerifyClaimResponse(BaseModel):
    """Response contract for /verify-claim endpoint (from cache or newly generated)."""
    status: Literal["found", "generated"] = Field(..., description="Cache hit or newly generated")
    claim: str = Field(..., description="Preprocessed claim text")
    verification_result: Literal["true", "false", "unclear"] = Field(
        ..., description="Raw verification outcome"
    )
    verdict: Literal["Likely true", "Likely false or unsupported", "Uncertain"] = Field(
        ..., description="User-facing verdict statement"
    )
    credibility_score: int = Field(..., ge=0, le=100, description="0-100 credibility score")
    summary: str = Field(..., description="Evidence summary/explanation (plain text, max 3 sentences)")
    articles_found: int = Field(..., ge=0, description="Number of matching sources found")
    sources: list[SourceArticle] = Field(default_factory=list, description="Top credible source articles")
    score_breakdown: ScoreBreakdown | None = Field(None, description="Component breakdown of credibility score")
    explainability: ExplainabilityDetails | None = Field(None, description="Reasoning trace and scoring signals")
    warning: str | None = Field(None, description="Optional warning if news search had issues")
    pipeline_warnings: list[str] = Field(default_factory=list, description="Non-fatal pipeline warnings surfaced by sources")
    language_used: str = Field(default="en", description="Language in which summary was generated")
    language_fallback_reason: str | None = Field(None, description="Reason for language downgrade if any")


class VerifyClaimFinalResponse(BaseModel):
    """Response contract for /verify-claim/final endpoint (includes optional propagation data)."""
    claim: str = Field(..., description="Preprocessed claim text")
    verification_result: Literal["true", "false", "unclear"] = Field(
        ..., description="Raw verification outcome"
    )
    verdict: Literal["Likely true", "Likely false or unsupported", "Uncertain"] = Field(
        ..., description="User-facing verdict statement (inferred from verification_result)"
    )
    credibility_score: int = Field(..., ge=0, le=100, description="0-100 credibility score")
    summary: str = Field(..., description="Evidence summary/explanation (plain text)")
    sources: list[str] = Field(default_factory=list, description="List of source names")
    history_count: int = Field(..., ge=1, description="Total verification history records for this claim")
    score_breakdown: ScoreBreakdown | None = Field(None, description="Component breakdown of credibility score")
    explainability: ExplainabilityDetails | None = Field(None, description="Reasoning trace and scoring signals")
    warning: str | None = Field(None, description="Optional warning if news search had issues")
    pipeline_warnings: list[str] = Field(default_factory=list, description="Non-fatal pipeline warnings surfaced by sources")
    propagation: dict[str, Any] | None = Field(None, description="Social propagation analysis if requested")
    propagation_warning: str | None = Field(None, description="Warning if propagation analysis failed")
    language_used: str = Field(default="en", description="Language in which summary was generated")
    language_fallback_reason: str | None = Field(None, description="Reason for language downgrade if any")


def _verdict_from_result(verification_result: str) -> str:
    normalized = verification_result.strip().lower()
    if normalized == "true":
        return "Likely true"
    if normalized == "false":
        return "Likely false or unsupported"
    return "Verdict unavailable"


def _validate_and_normalize_language(language_param: str | None) -> tuple[str, str | None]:
    """Validate language against supported list and return normalized language + fallback reason.
    
    Returns:
        (language_code, fallback_reason) where fallback_reason is None if no fallback occurred
    """
    if not language_param:
        return settings.DEFAULT_LANGUAGE, None
    
    lang = language_param.strip().lower()
    if not lang:
        return settings.DEFAULT_LANGUAGE, None
    
    # Check if supported
    if lang in settings.SUPPORTED_BACKEND_LANGUAGES:
        return lang, None
    
    # Fallback to default with reason
    reason = f"Requested language '{lang}' not supported. Using '{settings.DEFAULT_LANGUAGE}'."
    return settings.DEFAULT_LANGUAGE, reason


def _extract_source_names(sources: Any) -> list[str]:
    if not isinstance(sources, list):
        return []

    names: list[str] = []
    for source in sources:
        if isinstance(source, dict):
            source_name = str(source.get("source", "")).strip()
            if source_name and source_name not in names:
                names.append(source_name)
    return names


@router.post("/verify-claim")
def verify_claim(payload: VerifyClaimRequest) -> dict:
    processed_text = preprocess_claim_text(payload.text)
    
    # Validate and normalize language with fallback tracking
    requested_language, fallback_reason = _validate_and_normalize_language(payload.language)

    if not processed_text:
        raise HTTPException(status_code=422, detail="Claim text cannot be empty after normalization.")

    # Check cache first (before DB) if caching is enabled
    if settings.CACHE_ENABLE_CLAIMS:
        cached_result = get_cached_claim_result(processed_text, requested_language, scope="verify-claim")
        if cached_result:
            cached_payload = dict(cached_result)
            cached_payload["language_used"] = requested_language
            cached_payload["language_fallback_reason"] = fallback_reason
            return cached_payload

    try:
        previous_result = check_verification_history(processed_text)
        if previous_result:
            previous_verification_result = str(previous_result.get("verification_result", ""))
            previous_verdict = previous_result.get("verdict") or _verdict_from_result(previous_verification_result)
            previous_sources = previous_result.get("sources") if isinstance(previous_result.get("sources"), list) else []
            previous_explainability = previous_result.get("explainability")
            previous_score_breakdown = previous_result.get("score_breakdown")
            if (previous_explainability is None or previous_score_breakdown is None) and previous_sources:
                derived_result = generate_verification_result(processed_text, previous_sources)
                previous_explainability = previous_explainability or derived_result.get("explainability")
                previous_score_breakdown = previous_score_breakdown or derived_result.get("score_breakdown")
            previous_summary = generate_evidence_summary(
                processed_text,
                previous_sources,
                output_language=requested_language,
            )
            localized_sources = localize_evidence_articles(previous_sources, output_language=requested_language)
            found_response = {
                "status": "found",
                "verification_result": previous_verification_result,
                "verdict": previous_verdict,
                "credibility_score": previous_result.get("credibility_score"),
                "summary": previous_summary,
                "language_used": requested_language,
                "language_fallback_reason": fallback_reason,
            }

            if previous_score_breakdown:
                found_response["score_breakdown"] = previous_score_breakdown

            if previous_explainability:
                found_response["explainability"] = previous_explainability

            if localized_sources:
                found_response["articles_found"] = len(localized_sources)
                found_response["sources"] = localized_sources

            # Cache the result before returning
            if settings.CACHE_ENABLE_CLAIMS:
                set_cached_claim_result(processed_text, found_response, requested_language, scope="verify-claim")

            return found_response

        insert_claim(processed_text)
        try:
            news_lookup = search_news_sources(processed_text)
        except (ValueError, RuntimeError) as exc:
            news_lookup = {
                "articles_found": 0,
                "articles": [],
                "warning": str(exc),
            }

        verification_result = generate_verification_result(processed_text, news_lookup.get("articles", []))
        summary = generate_evidence_summary(
            processed_text,
            verification_result.get("top_credible_articles", []),
            output_language=requested_language,
        )

        insert_verification_history(
            claim_text=processed_text,
            verification_result=verification_result["verification_result"],
            verdict=verification_result["verdict"],
            credibility_score=verification_result["credibility_score"],
            summary=summary,
            sources=news_lookup.get("articles", []),
        )
    except TimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except RuntimeError as exc:
        _raise_operation_failed()
    except Exception as exc:
        _raise_internal_server_error()

    localized_sources = localize_evidence_articles(news_lookup.get("articles", []), output_language=requested_language)

    response_payload = {
        "status": "generated",
        "message": "No history found. Generated and stored a new verification result.",
        "claim": processed_text,
        "verification_result": verification_result["verification_result"],
        "verdict": verification_result["verdict"],
        "credibility_score": verification_result["credibility_score"],
        "summary": summary,
        "articles_found": len(localized_sources),
        "sources": localized_sources,
        "language_used": requested_language,
        "language_fallback_reason": fallback_reason,
    }

    if "score_breakdown" in verification_result:
        response_payload["score_breakdown"] = verification_result["score_breakdown"]

    if "explainability" in verification_result:
        response_payload["explainability"] = verification_result["explainability"]

    if "warning" in news_lookup:
        response_payload["warning"] = news_lookup["warning"]

    if "pipeline_warnings" in news_lookup:
        response_payload["pipeline_warnings"] = news_lookup["pipeline_warnings"]

    # Cache the result before returning
    if settings.CACHE_ENABLE_CLAIMS:
        set_cached_claim_result(processed_text, response_payload, requested_language, scope="verify-claim")

    return response_payload


@router.post("/verify-claim/final")
def verify_claim_final(payload: FinalVerifyRequest) -> dict[str, Any]:
    processed_text = preprocess_claim_text(payload.text)
    
    # Validate and normalize language with fallback tracking
    requested_language, fallback_reason = _validate_and_normalize_language(payload.language)

    if not processed_text:
        raise HTTPException(status_code=422, detail="Claim text cannot be empty after normalization.")

    # Check cache first (before DB) if caching is enabled
    if settings.CACHE_ENABLE_CLAIMS:
        cached_result = get_cached_claim_result(processed_text, requested_language, scope="verify-claim-final")
        if cached_result:
            cached_payload = dict(cached_result)
            cached_payload["language_used"] = requested_language
            cached_payload["language_fallback_reason"] = fallback_reason
            return cached_payload

    try:
        history = get_claim_history(processed_text)
        if history:
            latest = history[0]
            latest_verification_result = str(latest.get("verification_result", ""))
            latest_verdict = latest.get("verdict") or _verdict_from_result(latest_verification_result)
            latest_sources = latest.get("sources") if isinstance(latest.get("sources"), list) else []
            latest_explainability = latest.get("explainability")
            latest_score_breakdown = latest.get("score_breakdown")
            if (latest_explainability is None or latest_score_breakdown is None) and latest_sources:
                derived_result = generate_verification_result(processed_text, latest_sources)
                latest_explainability = latest_explainability or derived_result.get("explainability")
                latest_score_breakdown = latest_score_breakdown or derived_result.get("score_breakdown")
            summary = generate_evidence_summary(
                processed_text,
                latest_sources,
                output_language=requested_language,
            )
            response: dict[str, Any] = {
                "claim": processed_text,
                "verification_result": latest_verification_result,
                "verdict": latest_verdict,
                "credibility_score": latest.get("credibility_score"),
                "summary": summary,
                "sources": _extract_source_names(latest_sources),
                "history_count": len(history),
                "language_used": requested_language,
                "language_fallback_reason": fallback_reason,
            }

            if latest_score_breakdown:
                response["score_breakdown"] = latest_score_breakdown

            if latest_explainability:
                response["explainability"] = latest_explainability
        else:
            insert_claim(processed_text)
            try:
                news_lookup = search_news_sources(processed_text)
            except (ValueError, RuntimeError) as exc:
                news_lookup = {
                    "articles_found": 0,
                    "articles": [],
                    "warning": str(exc),
                }

            verification_result = generate_verification_result(processed_text, news_lookup.get("articles", []))
            summary = generate_evidence_summary(
                processed_text,
                verification_result.get("top_credible_articles", []),
                output_language=requested_language,
            )

            insert_verification_history(
                claim_text=processed_text,
                verification_result=verification_result["verification_result"],
                verdict=verification_result["verdict"],
                credibility_score=verification_result["credibility_score"],
                summary=summary,
                sources=news_lookup.get("articles", []),
            )

            post_insert_history = get_claim_history(processed_text)
            response = {
                "claim": processed_text,
                "verification_result": verification_result["verification_result"],
                "verdict": verification_result["verdict"],
                "credibility_score": verification_result["credibility_score"],
                "summary": summary,
                "sources": _extract_source_names(news_lookup.get("articles", [])),
                "history_count": len(post_insert_history),
                "language_used": requested_language,
                "language_fallback_reason": fallback_reason,
            }

            if "score_breakdown" in verification_result:
                response["score_breakdown"] = verification_result["score_breakdown"]

            if "explainability" in verification_result:
                response["explainability"] = verification_result["explainability"]

            if "warning" in news_lookup:
                response["warning"] = news_lookup["warning"]

            if "pipeline_warnings" in news_lookup:
                response["pipeline_warnings"] = news_lookup["pipeline_warnings"]

        if payload.include_propagation:
            try:
                response["propagation"] = analyze_reddit_propagation(
                    query=payload.propagation_query or processed_text,
                    limit=payload.reddit_limit,
                    include_comments=payload.include_reddit_comments,
                    comments_per_post=payload.reddit_comments_per_post,
                )
            except Exception as exc:
                response["propagation_warning"] = str(exc)

        # Cache the result before returning
        if settings.CACHE_ENABLE_CLAIMS:
            set_cached_claim_result(processed_text, response, requested_language, scope="verify-claim-final")

        return response
    except TimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except RuntimeError as exc:
        _raise_operation_failed()
    except Exception as exc:
        _raise_internal_server_error()


@router.get("/dashboard/summary")
def dashboard_summary(limit: int = Query(default=500, ge=1, le=2000)) -> dict[str, Any]:
    try:
        return get_dashboard_summary(limit=limit)
    except TimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except RuntimeError as exc:
        _raise_operation_failed()
    except Exception as exc:
        _raise_internal_server_error()


@router.get("/dashboard/monthly-count")
def dashboard_monthly_count() -> dict[str, Any]:
    try:
        return get_monthly_verification_count()
    except TimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except Exception as exc:
        _raise_internal_server_error()


@router.get("/history/verifications")
def history_verifications(limit: int = Query(default=200, ge=1, le=1000)) -> dict[str, Any]:
    try:
        items = get_recent_verifications(limit=limit)
        return {
            "generated_at": datetime.utcnow().isoformat() + "Z",
            "refresh_interval_seconds": 30,
            "total": len(items),
            "items": items,
        }
    except TimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except RuntimeError as exc:
        _raise_operation_failed()
    except Exception as exc:
        _raise_internal_server_error()
