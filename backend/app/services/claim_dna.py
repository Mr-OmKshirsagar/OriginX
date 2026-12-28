"""Versioned narrative fingerprints and explainable candidate links.

A text match is a lead to investigate, never proof of fact or transmission.
Unicode-aware lexical matching works offline. Semantic embeddings are optional.
"""
from __future__ import annotations

import hashlib
import re
import unicodedata
from typing import Any


def normalize(text: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", text).casefold().split())


def tokens(text: str) -> set[str]:
    # Keep combining marks in Indic scripts instead of ASCII-only tokenization.
    normalized = normalize(text)
    return {word for word in "".join(c if unicodedata.category(c)[0] in "LMN" else " " for c in normalized).split() if word}


def fingerprint(text: str) -> str:
    return "dna-v1:" + hashlib.sha256(normalize(text).encode("utf-8")).hexdigest()[:24]


def compare_claims(a: str, b: str) -> dict[str, Any]:
    left, right = tokens(a), tokens(b)
    common = left & right
    score = len(common) / len(left | right) if left and right else 0.0
    nums_a, nums_b = set(re.findall(r"\d+(?:[.,]\d+)?", a)), set(re.findall(r"\d+(?:[.,]\d+)?", b))
    negations = {"not", "no", "never", "false", "नहीं", "नही", "नाही", "नसल्याचे"}
    signals = []
    if nums_a != nums_b and (nums_a or nums_b):
        signals.append("numeric_context_changed")
    if bool(left & negations) != bool(right & negations):
        signals.append("negation_changed")
    return {
        "method": "unicode_token_jaccard",
        "similarity": round(score, 4),
        "shared_terms": sorted(common)[:20],
        "added_terms": sorted(right - left)[:20],
        "removed_terms": sorted(left - right)[:20],
        "mutation_signals": signals,
    }


def build_claim_dna(events: list[dict[str, Any]], threshold: float = 0.35) -> dict[str, Any]:
    variants: dict[str, dict[str, Any]] = {}
    for event in events:
        text = str(event.get("claim_text") or "").strip()
        if not text:
            continue
        key = fingerprint(text)
        if key not in variants:
            variants[key] = {"id": key, "text": text, "occurrences": 0, "source_event_ids": []}
        variants[key]["occurrences"] += 1
        if event.get("event_id"):
            variants[key]["source_event_ids"].append(str(event["event_id"]))
    nodes = list(variants.values())
    links = []
    # Bound pair scoring to the first 100 unique variants and explicitly label coverage.
    for i, left in enumerate(nodes[:100]):
        for right in nodes[i + 1:100]:
            comparison = compare_claims(left["text"], right["text"])
            if comparison["similarity"] >= threshold:
                links.append({"source": left["id"], "target": right["id"],
                              "relationship": "similar_text_candidate", **comparison})
    links.sort(key=lambda link: link["similarity"], reverse=True)
    return {"version": "dna-v1", "method": "unicode_token_jaccard", "variants": nodes,
            "candidate_links": links[:100], "coverage": {"variants_compared": min(len(nodes), 100),
              "total_variants": len(nodes), "candidate_links_returned": min(len(links), 100)},
            "limitation": "Text similarity and mutation signals are investigation leads, not proof of truth, translation equivalence, origin or transmission."}
