from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
import re
from typing import Any

import networkx as nx

from app.services.claim_dna import tokens, build_claim_dna


def _tokenize(text: str) -> set[str]:
    return tokens(text)


def _jaccard_similarity(a: str, b: str) -> float:
    a_tokens = _tokenize(a)
    b_tokens = _tokenize(b)
    if not a_tokens or not b_tokens:
        return 0.0
    intersection = len(a_tokens.intersection(b_tokens))
    union = len(a_tokens.union(b_tokens))
    return intersection / union if union else 0.0


def _parse_timestamp(value: Any) -> datetime | None:
    try:
        parsed = value if isinstance(value, datetime) else datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return parsed.astimezone(timezone.utc) if parsed.tzinfo is not None else None
    except (ValueError, TypeError, OverflowError):
        return None


def _sort_time(event: dict[str, Any]) -> datetime:
    return _parse_timestamp(event.get("timestamp")) or datetime.max.replace(tzinfo=timezone.utc)


def cluster_narratives(events: list[dict[str, Any]], threshold: float = 0.35) -> list[dict[str, Any]]:
    clusters: list[dict[str, Any]] = []
    for event in events:
        claim_text = str(event.get("claim_text", "")).strip()
        if not claim_text:
            continue

        assigned = False
        for cluster in clusters:
            if _jaccard_similarity(claim_text, cluster["prototype_text"]) >= threshold:
                cluster["events"].append(event)
                assigned = True
                break

        if not assigned:
            clusters.append(
                {
                    "cluster_id": f"cluster_{len(clusters) + 1}",
                    "prototype_text": claim_text,
                    "events": [event],
                }
            )

    return clusters


def generate_propagation_graph(events: list[dict[str, Any]]) -> nx.DiGraph:
    """Only link recorded parent/reply events; chronology is not transmission."""
    graph = nx.DiGraph()
    by_id = {str(event["event_id"]): event for event in events if event.get("event_id")}
    for event in sorted(events, key=_sort_time):
        user = str(event.get("user_id") or "").strip()
        if user:
            graph.add_node(user)
    for event in events:
        parent = by_id.get(str(event.get("parent_event_id") or ""))
        if not parent:
            continue
        parent_time = _parse_timestamp(parent.get("timestamp"))
        child_time = _parse_timestamp(event.get("timestamp"))
        if parent_time is None or child_time is None or parent_time > child_time:
            continue
        src, dst = str(parent.get("user_id") or ""), str(event.get("user_id") or "")
        if not src or not dst or src == dst:
            continue
        weight = graph.get_edge_data(src, dst, {}).get("weight", 0) + 1
        graph.add_edge(src, dst, weight=weight, relationship="recorded_reply")
    return graph


def earliest_observation(events: list[dict[str, Any]]) -> dict[str, Any] | None:
    valid = [event for event in events if _parse_timestamp(event.get("timestamp")) is not None]
    if not valid:
        return None
    first = min(valid, key=_sort_time)
    return {"user_id": first.get("user_id"), "timestamp": first.get("timestamp"),
            "event_id": first.get("event_id"), "permalink": first.get("permalink"),
            "scope": "earliest timestamp in the collected sample; not the actual origin"}


def estimate_patient_zero(events: list[dict[str, Any]]) -> str | None:
    # Kept for backwards compatibility; actual origin is not established.
    return None


def _timeline_colors(index: int) -> tuple[str, str]:
    palette = [
        ("#FF4500", "#FF4500"),
        ("#FFB366", "#FFB366"),
        ("#FF8A5B", "#FF8A5B"),
        ("#FBBF24", "#FBBF24"),
    ]
    return palette[min(index, len(palette) - 1)]


def build_timeline(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    sorted_events = sorted(events, key=_sort_time)
    if not sorted_events:
        return []

    unique_accounts = 0
    seen_accounts: set[str] = set()
    timeline: list[dict[str, Any]] = []

    for index, event in enumerate(sorted_events):
        user_id = str(event.get("user_id", "")).strip() or "unknown"
        claim_text = str(event.get("claim_text", "")).strip() or "Propagation event recorded"
        timestamp = event.get("timestamp")
        if user_id not in seen_accounts:
            seen_accounts.add(user_id)
            unique_accounts += 1

        dot_color, line_color = _timeline_colors(index)
        timeline.append(
            {
                "title": user_id,
                "detail": claim_text,
                "time": timestamp,
                "metric": f"{unique_accounts} node{'s' if unique_accounts != 1 else ''} tracked",
                "dot_color": dot_color,
                "line_color": line_color,
            }
        )

    return timeline


def analyze_propagation(events: list[dict[str, Any]], *, claim_dna: dict | None = None) -> dict[str, Any]:
    graph = generate_propagation_graph(events)
    observation = earliest_observation(events)
    patient_zero = None

    top_amplifier: str | None = None
    if graph.number_of_edges() > 0:
        top_amplifier = max(graph.out_degree, key=lambda item: item[1])[0]

    clusters = cluster_narratives(events)
    nodes = [
        {
            "id": str(node),
            "label": str(node),
            "event_count": sum(1 for event in events if str(event.get("user_id", "")).strip() == str(node)),
            "is_patient_zero": False,
            "is_earliest_observed": bool(observation and str(node) == observation.get("user_id")),
            "is_top_amplifier": str(node) == top_amplifier,
        }
        for node in graph.nodes()
    ]
    edges = [
        {"source": src, "target": dst, "weight": attrs.get("weight", 1), "relationship": "recorded_reply"}
        for src, dst, attrs in graph.edges(data=True)
    ]
    timeline = build_timeline(events)

    return {
        "patient_zero": patient_zero,
        "earliest_observed": observation,
        "relationship_note": "Recorded replies are not verified transmission or endorsement. Unlinked nodes are independent observations.",
        "claim_dna": claim_dna if claim_dna is not None else build_claim_dna(events),
        "top_amplifier": top_amplifier,
        "events_captured": len(events),
        "nodes": nodes,
        "edges": edges,
        "timeline": timeline,
        "spread_nodes": graph.number_of_nodes(),
        "super_spreader": top_amplifier,
        "clusters": [{"cluster_id": c["cluster_id"], "event_count": len(c["events"])} for c in clusters],
        "graph": {
            "nodes": list(graph.nodes()),
            "edges": edges,
        },
    }
