from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field, ConfigDict, model_validator

from app.services.domain_security import analyze_claim_urls, analyze_domain_risk
from app.services.image_ocr import extract_text_from_image_bytes
from app.services.news_verification import fetch_trending_daily_news, search_news_sources
from app.services.evidence_graph import build_evidence_graph, synthetic_evidence_graph
from datetime import datetime, timezone
from app.services.anomaly_detection import detect_anomalies
from app.services.bot_detection import detect_bots
from app.services.claim_dna import build_claim_dna
from app.services.semantic_embeddings import SemanticUnavailable
from app.services.propagation_analysis import analyze_propagation
from app.services.reddit_propagation import analyze_reddit_propagation, build_reddit_events
from app.services.narrative_evolution import build_narrative_evolution, synthetic_narrative_evolution

from app.services.risk_alerts import build_risk_alerts, synthetic_risk_alerts

router = APIRouter(prefix="/analysis", tags=["analysis"])


def _raise_internal_server_error() -> None:
    raise HTTPException(status_code=500, detail="Unexpected server error.")


def _raise_operation_failed() -> None:
    raise HTTPException(status_code=502, detail="Upstream analysis service failed.")


class PropagationEvent(BaseModel):
    user_id: str = Field(min_length=1, max_length=200)
    claim_text: str = Field(min_length=1, max_length=10000)
    event_id: str | None = None
    parent_event_id: str | None = None
    permalink: str | None = None
    timestamp: str | None = None
    narrative_key: str | None = None
    url: str | None = None
    domain: str | None = None


class PropagationRequest(BaseModel):
    events: list[PropagationEvent] = Field(min_length=1, max_length=500)


class ClaimDnaRequest(BaseModel):
    events: list[PropagationEvent] = Field(min_length=1, max_length=100)
    mode: Literal["auto", "semantic", "lexical"] = "auto"


class EvidenceGraphRequest(BaseModel):
    mode: Literal["live", "synthetic"] = "live"
    claim: str = Field(default="", max_length=5000)
    variants: list[str] = Field(default_factory=list, max_length=12)


class NarrativeObservation(BaseModel):
    platform: str = Field(default="submitted", min_length=1, max_length=40, pattern=r"^[A-Za-z0-9][A-Za-z0-9_.-]*$")
    user_id: str | None = Field(default=None, max_length=200)
    event_id: str | None = Field(default=None, max_length=200)
    parent_event_id: str | None = Field(default=None, max_length=200)
    timestamp: str | None = Field(default=None, max_length=100)
    permalink: str | None = Field(default=None, max_length=2000)
    claim_text: str = Field(min_length=1, max_length=10000)


class NarrativeEvolutionRequest(BaseModel):
    mode: Literal["synthetic", "submitted", "reddit"] = "submitted"
    comparison: Literal["auto", "semantic", "lexical"] = "auto"
    events: list[NarrativeObservation] = Field(default_factory=list, max_length=200)
    query: str = Field(default="", max_length=500)
    post_limit: int = Field(default=8, ge=1, le=10)
    comments_per_post: int = Field(default=5, ge=0, le=10)
    time_filter: Literal["hour", "day", "week", "month", "year", "all"] = "week"


class RiskObservation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    event_id: str = Field(min_length=1, max_length=200)
    timestamp: str = Field(min_length=1, max_length=100)
    claim_text: str = Field(min_length=1, max_length=5000)


class RiskWindow(BaseModel):
    model_config = ConfigDict(extra="forbid")
    start: str = Field(min_length=1, max_length=100)
    coverage: Literal["complete", "partial", "missing"]
    events: list[RiskObservation] = Field(max_length=200)


class RiskAlertsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["synthetic", "submitted"] = "submitted"
    scenario: Literal["surge", "steady", "gap"] | None = None
    scope: str = Field(default="", max_length=500)
    reference_claim: str = Field(default="", max_length=5000)
    window_minutes: Literal[15, 30, 60] = 60
    windows: list[RiskWindow] = Field(default_factory=list, max_length=48)

    @model_validator(mode="before")
    @classmethod
    def limit_total_observations(cls, data: Any) -> Any:
        if isinstance(data, dict) and isinstance(data.get("windows"), list):
            total = sum(len(w["events"]) for w in data["windows"]
                        if isinstance(w, dict) and isinstance(w.get("events"), list))
            if total > 200:
                raise ValueError("At most 200 observations across all windows are supported.")
        return data


class DomainSecurityRequest(BaseModel):
    claim_text: str | None = None
    url: str | None = None


class RedditPropagationRequest(BaseModel):
    include_evolution: bool = False
    query: str = Field(min_length=1, max_length=500)
    limit: int = Field(default=20, ge=1, le=30)
    include_comments: bool = True
    comments_per_post: int = Field(default=20, ge=0, le=20)
    sort: str = "new"
    time_filter: str = "week"


class ImageOcrRequest(BaseModel):
    image_data: str = Field(min_length=1)
    content_type: str = Field(min_length=1)


@router.post("/ocr-image")
def ocr_image(payload: ImageOcrRequest) -> dict[str, str]:
    try:
        extracted_text = extract_text_from_image_bytes(payload.image_data, payload.content_type)
        return {"text": extracted_text}
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except Exception as exc:
        _raise_internal_server_error()


@router.post("/claim-dna")
def claim_dna(payload: ClaimDnaRequest) -> dict[str, Any]:
    try:
        return build_claim_dna([event.model_dump() for event in payload.events], mode=payload.mode)
    except SemanticUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/evidence-graph")
def evidence_graph(payload: EvidenceGraphRequest) -> dict[str, Any]:
    if payload.mode == "synthetic":
        if payload.claim.strip() or payload.variants:
            raise HTTPException(status_code=422, detail="Synthetic mode uses the fixed fictional case only.")
        return synthetic_evidence_graph()
    claim = payload.claim.strip()
    if not claim or any(not v.strip() or len(v) > 5000 for v in payload.variants):
        raise HTTPException(status_code=422, detail="Provide a claim and up to 12 non-empty variants of at most 5000 characters.")
    try:
        lookup = search_news_sources(claim)
    except (ValueError, RuntimeError, TimeoutError):
        return build_evidence_graph(claim, [], provenance="newsapi", variants=payload.variants,
                                    provider_status="unavailable")
    return build_evidence_graph(claim, lookup.get("articles", []), provenance="newsapi",
                                variants=payload.variants, retrieved_at=datetime.now(timezone.utc).isoformat(),
                                provider_status="available")


@router.post("/narrative-evolution")
def narrative_evolution(payload: NarrativeEvolutionRequest) -> dict[str, Any]:
    try:
        if payload.mode == "synthetic":
            if payload.events or payload.query.strip():
                raise HTTPException(status_code=422, detail="Fictional mode uses the fixed sample only.")
            return synthetic_narrative_evolution(payload.comparison)
        if payload.mode == "submitted":
            if not payload.events or payload.query.strip():
                raise HTTPException(status_code=422, detail="Supply observations only for submitted mode.")
            return build_narrative_evolution([e.model_dump() for e in payload.events], provenance="submitted",
                                             comparison=payload.comparison,
                                             collection={"scope": "user-submitted records; metadata not independently verified"})
        if payload.events or not payload.query.strip():
            raise HTTPException(status_code=422, detail="Supply a query only for Reddit mode.")
        collection = {"query": payload.query.strip(), "requested_posts": payload.post_limit,
                      "requested_comments_per_post": payload.comments_per_post, "time_filter": payload.time_filter,
                      "scope": "bounded Reddit search results and top-level comments only; not exhaustive",
                      "started_at": datetime.now(timezone.utc).isoformat()}
        try:
            events = build_reddit_events(query=payload.query.strip(), limit=payload.post_limit,
                                         include_comments=payload.comments_per_post > 0,
                                         comments_per_post=payload.comments_per_post, sort="new",
                                         time_filter=payload.time_filter, collection_report=collection)
        except (ValueError, RuntimeError, TimeoutError):
            collection["completed_at"] = datetime.now(timezone.utc).isoformat()
            return build_narrative_evolution([], provenance="reddit", comparison=payload.comparison,
                                             provider_status="unavailable", collection=collection)
        collection["completed_at"] = datetime.now(timezone.utc).isoformat()
        status = "partial" if collection.get("comment_requests_failed") or collection.get("comment_requests_skipped") else "available"
        return build_narrative_evolution(events, provenance="reddit", comparison=payload.comparison,
                                         provider_status=status, collection=collection)
    except SemanticUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/risk-alerts")
def risk_alerts(payload: RiskAlertsRequest) -> dict[str, Any]:
    if payload.mode == "synthetic":
        if payload.windows or payload.scope.strip() or payload.reference_claim.strip() or payload.window_minutes != 60:
            raise HTTPException(status_code=422, detail="Fictional mode uses fixed hourly fixtures only.")
        return synthetic_risk_alerts(payload.scenario or "surge")
    if payload.scenario is not None:
        raise HTTPException(status_code=422, detail="Scenario is only available in fictional mode.")
    try:
        return build_risk_alerts(scope=payload.scope, anchor=payload.reference_claim,
                                 window_minutes=payload.window_minutes,
                                 windows=[w.model_dump() for w in payload.windows])
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/propagation")
def propagation_analysis(payload: PropagationRequest) -> dict[str, Any]:
    try:
        events = [event.model_dump() for event in payload.events]
        return analyze_propagation(events)
    except Exception as exc:
        _raise_internal_server_error()


@router.post("/anomaly-detection")
def anomaly_detection_analysis(payload: PropagationRequest) -> dict[str, Any]:
    try:
        events = [event.model_dump() for event in payload.events]
        return detect_anomalies(events)
    except Exception as exc:
        _raise_internal_server_error()


@router.post("/bot-detection")
def bot_detection_analysis(payload: PropagationRequest) -> dict[str, Any]:
    try:
        events = [event.model_dump() for event in payload.events]
        anomalies = detect_anomalies(events)
        return detect_bots(events, anomalies=anomalies)
    except Exception as exc:
        _raise_internal_server_error()


@router.post("/domain-security")
def domain_security_analysis(payload: DomainSecurityRequest) -> dict[str, Any]:
    if payload.url:
        return {"results": [analyze_domain_risk(payload.url)]}

    if payload.claim_text:
        return {"results": analyze_claim_urls(payload.claim_text)}

    raise HTTPException(status_code=422, detail="Provide either url or claim_text.")


@router.post("/reddit-propagation")
def reddit_propagation_analysis(payload: RedditPropagationRequest) -> dict[str, Any]:
    try:
        return analyze_reddit_propagation(
            query=payload.query,
            limit=payload.limit,
            include_comments=payload.include_comments,
            comments_per_post=payload.comments_per_post,
            sort=payload.sort,
            time_filter=payload.time_filter,
            include_evolution=payload.include_evolution,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except RuntimeError as exc:
        _raise_operation_failed()
    except Exception as exc:
        _raise_internal_server_error()


@router.get("/trending-news")
def trending_daily_news(
    limit: int = Query(default=12, ge=1, le=50),
    country: str = "global",
    category: str | None = None,
    local_country: str | None = None,
) -> dict[str, Any]:
    try:
        return fetch_trending_daily_news(
            limit=limit,
            country=country,
            category=category,
            local_country=local_country,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except RuntimeError as exc:
        _raise_operation_failed()
    except Exception as exc:
        _raise_internal_server_error()
