"""Versioned narrative fingerprints and explainable candidate links.

A text match is a lead to investigate, never proof of fact or transmission.
Unicode-aware lexical matching works offline. Semantic embeddings are optional.
"""
from __future__ import annotations

import hashlib
import re
import unicodedata
from typing import Any, Literal

from app.services import semantic_embeddings as semantic

SEMANTIC_THRESHOLD = 0.85
LEXICAL_THRESHOLD = 0.35
MAX_VARIANTS_COMPARED = 100
DnaMode = Literal["auto", "semantic", "lexical"]


def normalize(text: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", text).casefold().split())


def tokens(text: str) -> set[str]:
    # Keep combining marks in Indic scripts instead of ASCII-only tokenization.
    normalized = normalize(text)
    return {word for word in "".join(c if unicodedata.category(c)[0] in "LMN" else " " for c in normalized).split() if word}


def fingerprint(text: str) -> str:
    return "dna-v1:" + hashlib.sha256(normalize(text).encode("utf-8")).hexdigest()[:24]


def script_profile(text: str) -> str:
    scripts = set()
    for char in text:
        if unicodedata.category(char).startswith("L"):
            name = unicodedata.name(char, "")
            if name.startswith("LATIN"):
                scripts.add("Latin")
            elif name.startswith("DEVANAGARI"):
                scripts.add("Devanagari")
            else:
                scripts.add("Other")
    return "+".join(sorted(scripts)) or "Unknown"


def _normalize_digits(text: str) -> str:
    return "".join(str(unicodedata.decimal(c)) if unicodedata.category(c) == "Nd" else c for c in normalize(text))


def compare_claims(a: str, b: str) -> dict[str, Any]:
    left, right = tokens(a), tokens(b)
    common = left & right
    score = len(common) / len(left | right) if left and right else 0.0
    nums_a, nums_b = set(re.findall(r"\d+(?:[.,]\d+)?", _normalize_digits(a))), set(re.findall(r"\d+(?:[.,]\d+)?", _normalize_digits(b)))
    negations = {"not", "no", "never", "false", "नहीं", "नही", "नाही", "नसल्याचे", "नसेल", "नसणार", "नको", "ना"}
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


def build_claim_dna(
    events: list[dict[str, Any]], threshold: float = LEXICAL_THRESHOLD,
    mode: DnaMode = "auto",
) -> dict[str, Any]:
    if mode not in {"auto", "semantic", "lexical"}:
        raise ValueError("Unknown comparison mode")
    variants: dict[str, dict[str, Any]] = {}
    for event in events:
        text = str(event.get("claim_text") or "").strip()
        if not text:
            continue
        key = fingerprint(text)
        if key not in variants:
            variants[key] = {"id": key, "text": text, "occurrences": 0,
                             "source_event_ids": [], "script_profile": script_profile(text)}
        variants[key]["occurrences"] += 1
        if event.get("event_id"):
            variants[key]["source_event_ids"].append(str(event["event_id"]))
    nodes = list(variants.values())
    considered = nodes[:MAX_VARIANTS_COMPARED]
    embeddings = None
    status = "not_requested" if mode == "lexical" else "not_configured"
    warning = None
    if mode == "semantic" or (mode == "auto" and semantic.model_configured()):
        try:
            embeddings = semantic.embed_texts([node["text"] for node in considered])
            if len(embeddings.vectors) != len(considered):
                raise semantic.SemanticUnavailable("Model returned incomplete results.")
            status = "ready"
        except semantic.SemanticUnavailable:
            if mode == "semantic":
                raise
            status = "unavailable"
            warning = "Semantic inference unavailable. Only lexical relationships were evaluated."
    elif mode == "auto":
        warning = "Local semantic model not configured. Only lexical relationships were evaluated."

    links = []
    cross_script_links = 0
    pairs_scored = 0
    semantic_pairs_scored = 0
    for i, left in enumerate(considered):
        for j in range(i + 1, len(considered)):
            right = considered[j]
            comparison = compare_claims(left["text"], right["text"])
            lexical_score = comparison["similarity"]
            embedding_score = None
            truncated = embeddings is not None and (i in embeddings.truncated_indices or j in embeddings.truncated_indices)
            if embeddings is not None and not truncated:
                try:
                    embedding_score = round(semantic.cosine_similarity(embeddings.vectors[i], embeddings.vectors[j]), 4)
                    semantic_pairs_scored += 1
                except ValueError:
                    # Do not silently evaluate corrupted vectors as real model scores.
                    if mode == "semantic":
                        raise semantic.SemanticUnavailable("Local model produced invalid embedding vectors.")
                    status = "partial"
                    warning = "Some semantic pairs could not be evaluated. Check pair-level coverage."
            pairs_scored += 1
            semantic_match = embedding_score is not None and embedding_score >= SEMANTIC_THRESHOLD
            lexical_match = lexical_score >= threshold and mode != "semantic"
            if not (semantic_match or lexical_match):
                continue
            cross_script = left["script_profile"] != right["script_profile"] and "Unknown" not in {left["script_profile"], right["script_profile"]}
            if cross_script:
                cross_script_links += 1
            candidate_basis = "semantic_and_lexical" if semantic_match and lexical_match else "semantic" if semantic_match else "lexical"
            links.append({
                **comparison,
                "source": left["id"], "target": right["id"],
                "relationship": "semantic_related_candidate" if semantic_match else "similar_text_candidate",
                "method": "e5_cosine_similarity" if semantic_match else "unicode_token_jaccard",
                "similarity": embedding_score if semantic_match else lexical_score,
                "semantic_similarity": embedding_score, "lexical_similarity": lexical_score,
                "candidate_basis": candidate_basis, "cross_script": cross_script,
                "semantic_input_truncated": bool(truncated),
            })
    # Compare only within the same method for ranking; prioritize semantic candidates.
    links.sort(key=lambda link: (link["relationship"] == "semantic_related_candidate", link["similarity"]), reverse=True)
    return {
        "version": "dna-v2", "method": "e5_cosine_and_lexical" if embeddings is not None and mode == "auto"
        else "e5_cosine_similarity" if embeddings is not None else "unicode_token_jaccard",
        "requested_mode": mode,
        "semantic": {
            "status": status,
            "model": embeddings.model if embeddings is not None else semantic.MODEL_ID,
            "revision": embeddings.revision if embeddings is not None else None,
            "threshold": SEMANTIC_THRESHOLD,
            "truncated_variant_ids": [considered[i]["id"] for i in sorted(embeddings.truncated_indices)] if embeddings is not None else [],
            "warning": warning,
        },
        "thresholds": {"lexical": threshold, "semantic": SEMANTIC_THRESHOLD},
        "variants": nodes, "candidate_links": links[:100],
        "coverage": {"variants_compared": len(considered), "total_variants": len(nodes),
                     "candidate_links_returned": min(len(links), 100),
                     "candidate_links_total": len(links), "pairs_evaluated": pairs_scored,
                     "semantic_pairs_evaluated": semantic_pairs_scored,
                     "cross_script_candidate_links": cross_script_links},
        "limitation": "Cosine similarity measures related meaning; lexical overlap and numeric/negation cues are investigation leads. Neither proves equivalence, contradiction, truth, origin or transmission. Script is not language identification. Long semantic inputs are excluded from relationship scoring.",
    }
