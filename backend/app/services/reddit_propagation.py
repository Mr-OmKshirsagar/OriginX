from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote_plus
from urllib.parse import urlparse
import re

import requests

from app.config import settings
from app.services.propagation_analysis import analyze_propagation
from app.services.narrative_evolution import build_narrative_evolution

_REDDIT_BASE_URL = "https://www.reddit.com"


def _headers() -> dict[str, str]:
    user_agent = settings.REDDIT_USER_AGENT or "OriginX/1.0 (by /u/originx-app)"
    return {"User-Agent": user_agent}


def _iso_from_utc(ts: float | int | None) -> str | None:
    try:
        return datetime.fromtimestamp(float(ts), tz=timezone.utc).isoformat() if ts is not None else None
    except (ValueError, TypeError, OverflowError, OSError):
        return None


def _extract_first_url(text: str) -> str | None:
    match = re.search(r"https?://[^\s]+", text)
    if not match:
        return None
    return match.group(0)


def _normalize_domain(url: str | None) -> str | None:
    if not url:
        return None
    parsed = urlparse(url)
    hostname = (parsed.hostname or "").strip().lower()
    if not hostname:
        return None
    normalized = hostname.removeprefix("www.")
    if normalized.endswith("reddit.com"):
        return None
    return normalized


def search_reddit_posts(query: str, limit: int = 20, sort: str = "new", time_filter: str = "week") -> list[dict[str, Any]]:
    if not query.strip():
        raise ValueError("Query cannot be empty.")

    url = (
        f"{_REDDIT_BASE_URL}/search.json?q={quote_plus(query)}"
        f"&limit={max(1, min(limit, 100))}&sort={sort}&t={time_filter}&restrict_sr=false"
    )

    try:
        response = requests.get(url, headers=_headers(), timeout=20)
        response.raise_for_status()
        payload = response.json()
    except requests.RequestException as exc:
        raise RuntimeError(f"Reddit search request failed: {exc}") from exc

    if not isinstance(payload, dict) or not isinstance(payload.get("data"), dict) or not isinstance(payload["data"].get("children"), list):
        raise RuntimeError("Reddit returned an unexpected search response.")
    children = payload["data"]["children"]
    posts: list[dict[str, Any]] = []
    for child in children:
        data = child.get("data") or {}
        external_url = str(data.get("url", "")).strip() or None
        posts.append(
            {
                "post_id": str(data.get("id", "")).strip(),
                "event_id": f"t3_{data.get('id')}" if data.get("id") else None,
                "user_id": str(data.get("author", "unknown")).strip() or "unknown",
                "claim_text": f"{data.get('title', '')} {data.get('selftext', '')}".strip(),
                "timestamp": _iso_from_utc(data.get("created_utc")),
                "narrative_key": query.lower().strip(),
                "url": external_url,
                "domain": _normalize_domain(external_url),
                "subreddit": data.get("subreddit"),
                "permalink": f"https://www.reddit.com{data.get('permalink', '')}",
                "num_comments": int(data.get("num_comments") or 0),
            }
        )

    return posts[:limit]


def fetch_reddit_comments(post_id: str, claim_key: str, limit: int = 20, collection_report: dict | None = None) -> list[dict[str, Any]]:
    clean_post_id = post_id.strip()
    if not re.fullmatch(r"[A-Za-z0-9]+", clean_post_id) or limit <= 0:
        if collection_report is not None:
            collection_report["comment_requests_skipped"] += 1
        return []

    if collection_report is not None:
        collection_report["comment_requests_attempted"] += 1
    url = f"{_REDDIT_BASE_URL}/comments/{clean_post_id}.json?limit={max(1, min(limit, 100))}"

    try:
        response = requests.get(url, headers=_headers(), timeout=20)
        response.raise_for_status()
        payload = response.json()
    except (requests.RequestException, ValueError):
        if collection_report is not None:
            collection_report["comment_requests_failed"] += 1
        return []

    if (not isinstance(payload, list) or len(payload) < 2 or not isinstance(payload[1], dict)
            or not isinstance(payload[1].get("data"), dict) or not isinstance(payload[1]["data"].get("children"), list)):
        if collection_report is not None:
            collection_report["comment_requests_failed"] += 1
        return []
    if collection_report is not None:
        collection_report["comment_requests_completed"] += 1

    comments_listing = payload[1]["data"]["children"]
    events: list[dict[str, Any]] = []
    for item in comments_listing:
        data = item.get("data") or {}
        body = str(data.get("body", "")).strip()
        author = str(data.get("author", "unknown")).strip() or "unknown"
        if not body or body in {"[deleted]", "[removed]"}:
            continue
        external_url = _extract_first_url(body)
        events.append(
            {
                "user_id": author,
                "event_id": f"t1_{data.get('id')}" if data.get("id") else None,
                "parent_event_id": data.get("parent_id"),
                "permalink": f"https://www.reddit.com{data['permalink']}" if data.get("permalink") else None,
                "claim_text": body,
                "timestamp": _iso_from_utc(data.get("created_utc")),
                "narrative_key": claim_key,
                "url": external_url,
                "domain": _normalize_domain(external_url),
            }
        )

    return events[:limit]


def build_reddit_events(
    query: str,
    limit: int = 20,
    include_comments: bool = True,
    comments_per_post: int = 20,
    sort: str = "new",
    time_filter: str = "week",
    collection_report: dict | None = None,
) -> list[dict[str, Any]]:
    post_events = search_reddit_posts(query, limit=limit, sort=sort, time_filter=time_filter)
    events: list[dict[str, Any]] = list(post_events)

    if collection_report is not None:
        collection_report.update({"posts_returned": len(post_events), "comment_requests_attempted": 0,
                                  "comment_requests_completed": 0, "comment_requests_failed": 0,
                                  "comment_requests_skipped": 0})
    if include_comments and comments_per_post > 0:
        for post in post_events:
            events.extend(
                fetch_reddit_comments(
                    post_id=str(post.get("post_id", "")),
                    claim_key=str(post.get("narrative_key", query.lower().strip())),
                    limit=comments_per_post,
                    **({"collection_report": collection_report} if collection_report is not None else {}),
                )
            )

    if collection_report is not None:
        collection_report["comments_returned"] = len(events) - len(post_events)
    return events


def analyze_reddit_propagation(
    query: str,
    limit: int = 20,
    include_comments: bool = True,
    comments_per_post: int = 20,
    sort: str = "new",
    time_filter: str = "week",
    include_evolution: bool = False,
) -> dict[str, Any]:
    collection = {"query": query, "requested_posts": limit, "requested_comments_per_post": comments_per_post if include_comments else 0,
                  "time_filter": time_filter, "scope": "bounded Reddit search results and top-level comments only; not exhaustive",
                  "started_at": datetime.now(timezone.utc).isoformat()}
    events = build_reddit_events(
        query=query,
        limit=limit,
        include_comments=include_comments,
        comments_per_post=comments_per_post,
        sort=sort,
        time_filter=time_filter,
        **({"collection_report": collection} if include_evolution else {}),
    )
    evolution = None
    if include_evolution:
        collection["completed_at"] = datetime.now(timezone.utc).isoformat()
        status = "partial" if collection.get("comment_requests_failed") or collection.get("comment_requests_skipped") else "available"
        evolution = build_narrative_evolution(events, provenance="reddit", provider_status=status, collection=collection)
    analysis = analyze_propagation(events, claim_dna=evolution["claim_dna"] if evolution else None)
    return {
        "source": "reddit",
        "query": query,
        "events_count": len(events),
        "events": events,
        "nodes": analysis.get("nodes", []),
        "edges": analysis.get("edges", []),
        "events_captured": analysis.get("events_captured", len(events)),
        "patient_zero": None,
        "earliest_observed": analysis.get("earliest_observed"),
        "claim_dna": analysis.get("claim_dna"),
        "relationship_note": analysis.get("relationship_note"),
        "top_amplifier": analysis.get("top_amplifier"),
        "timeline": analysis.get("timeline", []),
        "analysis": analysis,
        **({"narrative_evolution": evolution} if evolution is not None else {}),
    }
