"""Traceable, snippet-level evidence leads. No browsing, persistence or truth inference."""
from __future__ import annotations

import hashlib
import ipaddress
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from app.services.claim_dna import build_claim_dna, fingerprint, normalize, tokens, compare_claims

MAX_ARTICLES = 30
MAX_VARIANTS = 12
STOPWORDS = set("a an the and or of to in on at by for from is are was were will be has have had that it with as tomorrow today के का की में को से है हैं पर और कल च्या चे ची मध्ये आहे आहेत आणि उद्या वर".split())
SUPPORT_CUES = ("confirmed", "confirms", "announced", "officially", "verified", "पुष्टि", "घोषणा", "जाहीर", "पुष्टी")
CHALLENGE_CUES = ("false", "hoax", "debunked", "denied", "denies", "not true", "no evidence", "refuted", "misleading", "अफवाह", "गलत", "खंडन", "अफवा", "खोटा", "खोटी")
SIGNALS = ("support_cue", "challenge_cue", "mixed_cues", "related", "unmatched")


def _id(prefix: str, value: str) -> str:
    return f"{prefix}:" + hashlib.sha256(value.encode("utf-8")).hexdigest()[:20]


def _text(value: Any, limit: int = 2000) -> str:
    return " ".join(str(value or "").split())[:limit]


def citation_url(value: Any) -> str | None:
    """Only allow public-looking HTTP(S) citations; never fetch the URL."""
    raw = str(value or "").strip()
    if len(raw) > 2000 or any(c.isspace() or ord(c) < 32 for c in raw) or "\\" in raw:
        return None
    try:
        parsed = urlsplit(raw)
        host = (parsed.hostname or "").lower().rstrip(".")
        if parsed.scheme not in {"http", "https"} or not host or parsed.username or parsed.password:
            return None
        if parsed.port not in {None, 80, 443} or "." not in host or host.endswith((".local", ".internal", ".localhost")):
            return None
        try:
            if not ipaddress.ip_address(host).is_global:
                return None
        except ValueError:
            pass
        return urlunsplit((parsed.scheme, parsed.netloc, parsed.path, parsed.query, ""))
    except ValueError:
        return None


def _canonical(url: str | None) -> str:
    if not url:
        return ""
    parsed = urlsplit(url)
    host = (parsed.hostname or "").casefold().removeprefix("www.")
    # Remove known tracking keys only: arbitrary query parameters may identify distinct articles.
    params = sorted((k, v) for k, v in parse_qsl(parsed.query, keep_blank_values=True)
                    if not k.casefold().startswith("utm_") and k.casefold() not in {"fbclid", "gclid"})
    return urlunsplit(("", host, parsed.path or "/", urlencode(params), ""))


def _date(value: Any) -> dict[str, str | None]:
    raw = _text(value, 100)
    if not raw:
        return {"published_at": None, "date_precision": None, "date_raw": None}
    try:
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", raw):
            return {"published_at": datetime.fromisoformat(raw).date().isoformat(), "date_precision": "date", "date_raw": raw}
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is not None:
            return {"published_at": dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z"), "date_precision": "timestamp", "date_raw": raw}
    except ValueError:
        pass
    return {"published_at": None, "date_precision": None, "date_raw": raw}


def _cues(passage: str, words: tuple[str, ...]) -> list[str]:
    # Token sequence matching avoids the substring trap (e.g. "unconfirmed").
    normalized = normalize(passage)
    return [word for word in words if re.search(r"(?<!\w)" + re.escape(word) + r"(?!\w)", normalized)]


def matching_passages(claim: str, title: str, description: str) -> dict[str, Any]:
    claim_terms = tokens(claim) - STOPWORDS
    # Keep title and description separate; don't borrow a cue from a different sentence.
    candidates = []
    seen = set()
    for field, content in (("title", title), ("description", description)):
        for passage in re.split(r"(?<=[.!?।])\s+|\n+", content):
            passage = passage.strip()
            if not passage or normalize(passage) in seen:
                continue
            seen.add(normalize(passage))
            terms = tokens(passage) - STOPWORDS
            shared = claim_terms & terms
            recall = len(shared) / len(claim_terms) if claim_terms else 0.0
            eligible = len(shared) >= 2 and recall >= 0.60
            cues_for = _cues(passage, SUPPORT_CUES) if eligible else []
            cues_against = _cues(passage, CHALLENGE_CUES) if eligible else []
            signals = compare_claims(claim, passage)["mutation_signals"] if eligible else []
            candidates.append({"field": field, "text": passage, "lexical_recall": round(recall, 4),
                               "shared_terms": sorted(shared)[:20], "support_cues": cues_for,
                               "challenge_cues": cues_against, "mutation_signals": signals,
                               "eligible": eligible})
    eligible_rows = [p for p in candidates if p["eligible"]]
    support = any(p["support_cues"] for p in eligible_rows)
    challenge = any(p["challenge_cues"] for p in eligible_rows)
    signal = "mixed_cues" if support and challenge else "challenge_cue" if challenge else "support_cue" if support else "related" if eligible_rows else "unmatched"
    # Keep all cue-bearing/matching passages ahead of unmatched passages, including conflicting cues.
    candidates.sort(key=lambda p: (bool(p["support_cues"] or p["challenge_cues"]), p["eligible"], p["lexical_recall"]), reverse=True)
    return {"signal": signal, "passages": candidates[:12], "passages_total": len(candidates),
            "relevance": max((p["lexical_recall"] for p in candidates), default=0.0)}


def _dependency_groups(articles: list[dict[str, Any]]) -> list[dict[str, Any]]:
    parent = list(range(len(articles)))
    reasons: list[tuple[int, int, list[str]]] = []

    def root(i: int) -> int:
        while i != parent[i]:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i, a in enumerate(articles):
        for j in range(i + 1, len(articles)):
            b = articles[j]
            common = []
            if a["publisher_key"] and a["publisher_key"] == b["publisher_key"]:
                common.append("same_reported_publisher")
            if a["domain"] and a["domain"] == b["domain"]:
                common.append("same_domain")
            if a["canonical_url"] and a["canonical_url"] == b["canonical_url"]:
                common.append("same_canonical_url")
            left, right = tokens(a["description"]), tokens(b["description"])
            if min(len(left), len(right)) >= 6 and len(left & right) / len(left | right) >= 0.85:
                common.append("near_identical_snippet")
            if common:
                parent[root(j)] = root(i)
                reasons.append((i, j, common))

    groups: dict[int, list[int]] = defaultdict(list)
    for index in range(len(articles)):
        groups[root(index)].append(index)
    output = []
    for members in groups.values():
        ids = sorted(articles[i]["id"] for i in members)
        gid = _id("group", "|".join(ids))
        links = [{"a": articles[i]["id"], "b": articles[j]["id"], "reasons": why}
                 for i, j, why in reasons if i in members and j in members]
        for i in members:
            articles[i]["group_id"] = gid
        output.append({"id": gid, "article_ids": ids, "links": links,
                       "status": "possible_shared_provenance" if len(ids) > 1 else "independence_not_verified"})
    return output


def build_evidence_graph(claim: str, articles: list[dict[str, Any]], *, provenance: str,
                         variants: list[str] | None = None, retrieved_at: str | None = None,
                         provider_status: str = "available") -> dict[str, Any]:
    """Build graph from provider-returned material, not from inferred sources."""
    primary_id = fingerprint(claim)
    nodes = [{"id": primary_id, "kind": "claim", "label": claim, "text": claim}]
    edges: list[dict[str, Any]] = []
    collected: dict[str, dict[str, Any]] = {}
    sources: dict[str, dict[str, Any]] = {}
    for raw in articles[:MAX_ARTICLES]:
        if not isinstance(raw, dict):
            continue
        title = _text(raw.get("title"), 500)
        snippet = _text(raw.get("description"))
        text_truncated = len(_text(raw.get("title"), 100000)) > 500 or len(_text(raw.get("description"), 100000)) > 2000
        if not title and not snippet:
            continue
        url = citation_url(raw.get("url"))
        canonical = _canonical(url)
        source = _text(raw.get("source"), 150) or "Unknown publisher"
        publisher_key = normalize(source) if source.casefold() not in {"unknown", "unknown publisher", "[removed]"} else ""
        day = _date(raw.get("published_at") or raw.get("publishedAt"))
        domain = (urlsplit(url).hostname or "").lower().removeprefix("www.") if url else ""
        # Identical content at the same URL/source/date is one observation, not corroboration.
        key = "|".join((canonical, publisher_key, normalize(title), normalize(snippet), day["date_raw"] or ""))
        article_id = _id("article", key)
        if article_id in collected:
            collected[article_id]["duplicate_observations"] += 1
            continue
        source_id = _id("source", publisher_key or f"unknown:{article_id}")
        if source_id not in sources:
            sources[source_id] = {"id": source_id, "kind": "source", "label": source, "reported_publisher": source,
                                  "domain": domain or None}
        result = matching_passages(claim, title, snippet)
        collected[article_id] = {
            "id": article_id, "kind": "article", "label": title or snippet[:120], "title": title,
            "description": snippet, "url": url if provenance != "synthetic" else None,
            "canonical_url": canonical, "domain": domain, "publisher": source, "publisher_key": publisher_key,
            "source_id": source_id, "duplicate_observations": 1, "text_truncated": text_truncated, **day, **result,
        }
    records = list(collected.values())
    groups = _dependency_groups(records)
    for record in records:
        edges.append({"source": record["id"], "target": primary_id, "kind": record["signal"]})
        edges.append({"source": record["source_id"], "target": record["id"], "kind": "reported_publisher"})
        # Internal normalization fields aren't needed by the browser.
        del record["publisher_key"], record["canonical_url"]
    nodes.extend(records)
    nodes.extend(sources.values())
    for group in groups:
        if len(group["article_ids"]) > 1:
            nodes.append({"id": group["id"], "kind": "group", "label": "Possible shared provenance"})
            edges.extend({"source": group["id"], "target": aid, "kind": "possible_dependence"} for aid in group["article_ids"])
    dna = None
    if variants:
        dna = build_claim_dna([{"claim_text": t} for t in [claim, *variants[:MAX_VARIANTS]]])
        for variant in dna["variants"]:
            if variant["id"] != primary_id:
                nodes.append({"id": variant["id"], "kind": "variant", "label": variant["text"], "text": variant["text"]})
        for link in dna["candidate_links"]:
            edges.append({"source": link["source"], "target": link["target"], "kind": "narrative_candidate",
                          "semantic_similarity": link["semantic_similarity"], "lexical_similarity": link["lexical_similarity"],
                          "mutation_signals": link["mutation_signals"], "candidate_basis": link["candidate_basis"]})
    counts = Counter(a["signal"] for a in records)
    # Co-reporting groups do not prove independence. Count each group once per cue direction,
    # and keep conflicts visible even where the same group contains both directions.
    support_groups = {a["group_id"] for a in records if a["signal"] in {"support_cue", "mixed_cues"}}
    challenge_groups = {a["group_id"] for a in records if a["signal"] in {"challenge_cue", "mixed_cues"}}
    review_state = ("provider_unavailable" if provider_status == "unavailable" else
                    "conflicting_cues" if support_groups and challenge_groups else
                    "one_sided_cues" if support_groups or challenge_groups else
                    "no_directional_cues")
    timeline = sorted((a["id"] for a in records if a["published_at"]),
                      key=lambda aid: (collected[aid]["published_at"], aid))
    return {
        "version": "evidence-graph-v1", "claim_id": primary_id, "provenance": provenance,
        "provider_status": provider_status, "retrieved_at": retrieved_at,
        "generated_at": datetime.now(timezone.utc).isoformat(), "nodes": nodes, "edges": edges,
        "groups": groups, "timeline": timeline, "claim_dna": dna,
        "review": {"state": review_state, "groups_with_support_cues": len(support_groups),
                   "groups_with_challenge_cues": len(challenge_groups), "groups_with_both": len(support_groups & challenge_groups)},
        "coverage": {"input_records": len(articles), "records_examined": min(len(articles), MAX_ARTICLES),
                     "unique_articles": len(records), "duplicate_observations": sum(a["duplicate_observations"] - 1 for a in records),
                     "reported_publishers": len({normalize(a["publisher"]) for a in records if a["publisher"].casefold() not in {"unknown", "unknown publisher", "[removed]"}}),
                     "possible_dependence_groups": sum(len(g["article_ids"]) > 1 for g in groups),
                     "dated_articles": len(timeline), "citable_articles": sum(bool(a["url"]) for a in records),
                     "signals": {s: counts[s] for s in SIGNALS}},
        "limitations": [
            "Cue detection uses sentence-level token overlap and explicit words, not natural-language inference, stance verification or truth classification.",
            "Articles are provider-reported titles/descriptions, not full-text or independently verified citations. Missing dates remain unknown.",
            "Shared publisher, domain, URL or near-identical snippet suggests possible dependence; singleton groups do not prove independence.",
            "Publication dates are not the origin or transmission time of the claim. Variant links are similarity candidates, not causal paths.",
            "No evidence is transferred from the primary claim to related variants.",
            "Group cue counts are review prioritization only. They do not establish independent confirmation.",
        ],
    }


def synthetic_evidence_graph() -> dict[str, Any]:
    """Explicit fictional case with copied reporting, competing cues and missing dates."""
    claim = "Metro service will be suspended for 24 hours tomorrow for maintenance."
    copied = "Transit officials confirmed metro service will be suspended for 24 hours tomorrow for maintenance."
    return build_evidence_graph(claim, [
        {"source": "Demo Transit Bulletin", "title": "Metro maintenance notice", "description": copied, "url": "https://transit.example.invalid/notice", "published_at": "2026-06-12T08:00:00+05:30"},
        {"source": "Demo City Wire", "title": "Metro maintenance update", "description": copied, "url": "https://citywire.example.invalid/story", "published_at": "2026-06-12T04:00:00Z"},
        {"source": "Demo Transit Bulletin", "title": "Metro maintenance notice", "description": copied, "url": "https://transit.example.invalid/notice?utm_source=demo", "published_at": "2026-06-12T08:00:00+05:30"},
        {"source": "Demo Transport Desk", "title": "Metro closure rumour challenged", "description": "The transport desk denied that metro service will be suspended for 24 hours tomorrow for maintenance. Metro maintenance is scheduled for 2 hours tomorrow.", "url": "https://transport.example.invalid/report", "published_at": "2026-06-12T06:00:00Z"},
        {"source": "Demo Community Bulletin", "title": "Metro service and maintenance schedule", "description": "Metro service will be suspended for 2 hours tomorrow for maintenance.", "published_at": None},
        {"source": "Demo Cultural Desk", "title": "Library exhibition confirmed", "description": "Officials confirmed a new art display opens next week.", "published_at": "2026-06-11"},
    ], provenance="synthetic", variants=[
        "Metro service will be suspended for 2 hours tomorrow for maintenance.",
        "रखरखाव के लिए कल मेट्रो सेवा 2 घंटे बंद रहेगी।",
        "देखभालीसाठी उद्या मेट्रो सेवा २ तास बंद राहील.",
    ], provider_status="synthetic")
