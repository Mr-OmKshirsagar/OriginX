"""Sample-scoped narrative evolution, with separate temporal and recorded links.

No invented events, global reach estimates, culprit attribution, or persistence.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime, timezone, timedelta
import hashlib
import math
from typing import Any

from app.services.claim_dna import build_claim_dna, compare_claims, fingerprint, normalize
from app.services.evidence_graph import citation_url

MAX_EVENTS = 200
MAX_BUCKETS = 60
UNKNOWN_ACTORS = {"unknown", "anonymous", "[deleted]", "[removed]", "deleted", "removed", ""}
EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)


def _hash(prefix: str, text: str) -> str:
    return f"{prefix}:" + hashlib.sha256(text.encode("utf-8")).hexdigest()[:24]


def _timestamp(value: Any) -> datetime | None:
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            return None
        utc = dt.astimezone(timezone.utc)
        return utc if 1970 <= utc.year <= 2100 else None
    except (TypeError, ValueError, OverflowError):
        return None


def _iso(dt: datetime | None) -> str | None:
    return dt.isoformat().replace("+00:00", "Z") if dt is not None else None


def _actor(event: dict) -> str | None:
    value = str(event.get("user_id") or "").strip()
    if value.casefold() in UNKNOWN_ACTORS:
        return None
    return value.casefold() if event["platform"] == "reddit" else value


def _stable_key(platform: str, provider_id: str) -> tuple[str, str]:
    return platform, provider_id


def _prepare(events: list[dict], provenance: str) -> tuple[list[dict], dict]:
    """Exact identified duplicates collapse; conflicting versions of one ID are quarantined."""
    grouped: dict[tuple[str, str], list[dict]] = defaultdict(list)
    unidentified: list[dict] = []
    empty = 0
    oversized = 0
    for row_no, raw in enumerate(events[:MAX_EVENTS], 1):
        text = str(raw.get("claim_text") or "").strip()
        if not text:
            empty += 1
            continue
        if len(text) > 10000:
            oversized += 1
            continue
        # Provider scope is authoritative for collected Reddit events; submitted labels are not.
        platform = "reddit" if provenance == "reddit" else str(raw.get("platform") or "submitted").strip().casefold()[:40]
        platform = platform or "submitted"
        external = str(raw.get("event_id") or "").strip()[:200]
        parent = str(raw.get("parent_event_id") or "").strip()[:200]
        date = _timestamp(raw.get("timestamp"))
        record = {
            "id": _hash("evt", f"{platform}\0{external}") if external else _hash("row", f"{platform}\0{row_no}"),
            "platform": platform, "external_id": external or None, "parent_external_id": parent or None,
            "user_id": str(raw.get("user_id") or "").strip()[:200],
            "claim_text": text,
            "timestamp": _iso(date), "timestamp_raw": str(raw.get("timestamp") or "")[:100] or None,
            "permalink": citation_url(raw.get("permalink")) if provenance != "synthetic" else None,
            "variant_id": fingerprint(text), "observations": 1, "_dt": date,
        }
        record["account_id"] = _hash("account", f"{platform}\0{_actor(record)}") if _actor(record) else None
        if external:
            grouped[_stable_key(platform, external)].append(record)
        else:
            unidentified.append(record)
    duplicates = 0
    conflicting_rows = 0
    conflicts = []
    valid = list(unidentified)
    for (platform, external), rows in sorted(grouped.items()):
        # Exact normalized content, actor, timestamp and parent are required for deduplication.
        signatures = {(r["variant_id"], r["account_id"], r["timestamp"] or r["timestamp_raw"],
                       r["parent_external_id"]) for r in rows}
        if len(signatures) > 1:
            conflicting_rows += len(rows)
            conflicts.append({"platform": platform, "external_id": external, "records_excluded": len(rows)})
            continue
        # Choose a deterministic representative; keep a usable permalink if supplied.
        representative = min(rows, key=lambda r: (not bool(r["permalink"]), r["permalink"] or "", r["claim_text"], r["user_id"], r["timestamp_raw"] or ""))
        representative["observations"] = len(rows)
        duplicates += len(rows) - 1
        valid.append(representative)
    valid.sort(key=lambda r: (r["_dt"] is None, r["_dt"] or EPOCH, r["platform"], r["id"]))
    return valid, {"input_records": len(events), "records_examined": min(len(events), MAX_EVENTS),
                   "records_excluded_by_limit": max(0, len(events) - MAX_EVENTS),
                   "duplicate_records_collapsed": duplicates, "conflicting_records_excluded": conflicting_rows,
                   "conflicting_ids": conflicts, "blank_records_excluded": empty, "oversized_records_excluded": oversized,
                   "unidentified_records_retained": len(unidentified)}


def _buckets(events: list[dict]) -> dict:
    dated = [r for r in events if r["_dt"] is not None]
    if not dated:
        return {"bucket_seconds": None, "buckets": [], "scope": "No usable timezone-aware timestamps."}
    first = int((dated[0]["_dt"] - EPOCH).total_seconds())
    last = int((dated[-1]["_dt"] - EPOCH).total_seconds())
    # UTC-aligned intervals, progressively coarser until bounded. Zero means no recorded rows.
    width = next((w for w in (3600, 21600, 86400, 604800, 2592000)
                  if last // w - first // w + 1 <= MAX_BUCKETS), None)
    if width is None:
        width = math.ceil((last - first + 1) / (MAX_BUCKETS - 1) / 86400) * 86400
    start = first // width * width
    slots: list[list[dict]] = [[] for _ in range(last // width - first // width + 1)]
    for row in dated:
        offset = int((row["_dt"] - EPOCH).total_seconds())
        slots[(offset - start) // width].append(row)
    seen_variants: set[str] = set()
    seen_accounts: set[str] = set()
    cumulative = 0
    output = []
    for i, rows in enumerate(slots):
        left = EPOCH + timedelta(seconds=start + i * width)
        right = left + timedelta(seconds=width)
        variants = {r["variant_id"] for r in rows}
        accounts = {r["account_id"] for r in rows if r["account_id"]}
        new_variants = variants - seen_variants
        cumulative += len(rows)
        seen_variants.update(variants)
        seen_accounts.update(accounts)
        output.append({"start": _iso(left), "end_exclusive": _iso(right), "observations": len(rows),
                       "active_accounts": len(accounts), "new_variants": len(new_variants),
                       "cumulative_observations": cumulative, "cumulative_variants": len(seen_variants),
                       "cumulative_accounts": len(seen_accounts), "event_ids": [r["id"] for r in rows]})
    return {"bucket_seconds": width, "buckets": output,
            "scope": "Counts are dated observations in the sample only; empty buckets do not prove no real-world activity."}


def build_narrative_evolution(events: list[dict], *, provenance: str,
                              comparison: str = "auto", provider_status: str = "available",
                              collection: dict | None = None) -> dict:
    rows, coverage = _prepare(events, provenance)
    by_id = {r["id"]: r for r in rows}
    identified = {_stable_key(r["platform"], r["external_id"]): r for r in rows if r["external_id"]}
    conflict_keys = {(r["platform"], r["external_id"]) for r in coverage["conflicting_ids"]}
    groups: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        groups[row["variant_id"]].append(row)
    variants = []
    for vid, observations in groups.items():
        dated = [r for r in observations if r["_dt"] is not None]
        first = dated[0]["_dt"] if dated else None
        variants.append({"id": vid, "text": observations[0]["claim_text"], "observations": len(observations),
                         "dated_observations": len(dated), "accounts": len({r["account_id"] for r in observations if r["account_id"]}),
                         "platforms": sorted({r["platform"] for r in observations}),
                         "first_observed": _iso(first), "last_observed": _iso(dated[-1]["_dt"] if dated else None),
                         "first_event_ids": [r["id"] for r in dated if r["_dt"] == first],
                         "event_ids": [r["id"] for r in observations]})
    variant_map = {r["id"]: r for r in variants}
    # No model load for empty/single-variant samples; comparison has no pairs in that case.
    dna = build_claim_dna([{"event_id": r["id"], "claim_text": r["claim_text"]} for r in rows],
                          mode=comparison if len(variants) > 1 else "lexical")
    relations = []
    pair_index: dict[frozenset, dict] = {}
    for link in dna["candidate_links"]:
        left, right = variant_map[link["source"]], variant_map[link["target"]]
        a, b = _timestamp(left["first_observed"]), _timestamp(right["first_observed"])
        earlier = later = None
        time_relation = "unknown" if a is None or b is None else "tied" if a == b else "ordered"
        gap = None
        if time_relation == "ordered":
            earlier, later = (left, right) if a < b else (right, left)
            gap = abs((b - a).total_seconds())
        comparison_details = compare_claims(earlier["text"], later["text"]) if earlier and later else None
        item = {
            "source": left["id"], "target": right["id"], "kind": "similarity_candidate",
            "temporal_relation": time_relation, "earlier_variant": earlier["id"] if earlier else None,
            "later_variant": later["id"] if later else None, "gap_seconds": gap,
            "candidate_basis": link["candidate_basis"], "semantic_similarity": link["semantic_similarity"],
            "lexical_similarity": link["lexical_similarity"], "cross_script": link["cross_script"],
            "mutation_signals": link["mutation_signals"],
            # Only directionally label changed tokens where ordering is established.
            "added_terms": comparison_details["added_terms"] if comparison_details else [],
            "removed_terms": comparison_details["removed_terms"] if comparison_details else [],
        }
        pair_index[frozenset((left["id"], right["id"]))] = item
        relations.append(item)
    edges = []
    rejections = Counter()
    for row in rows:
        parent_id = row["parent_external_id"]
        row["parent_status"] = "not_supplied"
        if not parent_id:
            continue
        key = _stable_key(row["platform"], parent_id)
        parent = identified.get(key)
        reason = ("parent_conflict" if key in conflict_keys else
                  "parent_not_in_sample" if parent is None else
                  "self_reference" if parent["id"] == row["id"] else
                  "unknown_timestamp" if parent["_dt"] is None or row["_dt"] is None else
                  "tied_timestamp" if parent["_dt"] == row["_dt"] else
                  "parent_later_than_child" if parent["_dt"] > row["_dt"] else None)
        if reason:
            row["parent_status"] = reason
            rejections[reason] += 1
            continue
        row["parent_status"] = "recorded_reference"
        row["parent_id"] = parent["id"]
        same = parent["variant_id"] == row["variant_id"]
        candidate = pair_index.get(frozenset((parent["variant_id"], row["variant_id"])))
        edges.append({"source": parent["id"], "target": row["id"], "kind": "recorded_parent_reference",
                      "elapsed_seconds": (row["_dt"] - parent["_dt"]).total_seconds(),
                      "variant_relation": "same_variant" if same else "related_candidate" if candidate else "different_or_unassessed",
                      "mutation_signals": candidate["mutation_signals"] if candidate else [],
                      "cross_account": bool(parent["account_id"] and row["account_id"] and parent["account_id"] != row["account_id"])})
    # A reported reply is an observed interaction, not evidence of reach, agreement or dissemination.
    account_rows = defaultdict(list)
    for r in rows:
        if r["account_id"]:
            account_rows[r["account_id"]].append(r)
    incoming = defaultdict(list)
    for edge in edges:
        parent = by_id[edge["source"]]
        if parent["account_id"]:
            incoming[parent["account_id"]].append(edge)
    activity = []
    for aid, items in account_rows.items():
        replies = incoming[aid]
        if not replies:
            continue
        distinct = {by_id[e["target"]]["account_id"] for e in replies if e["cross_account"]}
        activity.append({"account_id": aid, "user_id": items[0]["user_id"], "platform": items[0]["platform"],
                         "observations": len(items), "recorded_replies": len(replies),
                         "distinct_other_replying_accounts": len(distinct)})
    activity.sort(key=lambda x: (-x["recorded_replies"], -x["distinct_other_replying_accounts"], x["account_id"]))
    platforms = []
    for platform in sorted({r["platform"] for r in rows}):
        subset = [r for r in rows if r["platform"] == platform]
        platforms.append({"platform": platform, "observations": len(subset),
                          "dated_observations": sum(r["_dt"] is not None for r in subset),
                          "unique_accounts": len({r["account_id"] for r in subset if r["account_id"]}),
                          "variants": len({r["variant_id"] for r in subset})})
    dated = [r for r in rows if r["_dt"] is not None]
    earliest = dated[0]["_dt"] if dated else None
    coverage.update({"unique_observations": len(rows), "dated_observations": len(dated),
                     "undated_observations": len(rows) - len(dated),
                     "unknown_account_observations": sum(r["account_id"] is None for r in rows),
                     "distinct_platform_accounts": len(account_rows), "unique_variants": len(variants),
                     "variants_compared": dna["coverage"]["variants_compared"],
                     "possible_relationships_returned": len(relations),
                     "possible_relationships_total": dna["coverage"]["candidate_links_total"],
                     "mutation_candidates": sum(bool(r["mutation_signals"]) for r in relations),
                     "recorded_parent_links": len(edges),
                     "parent_references_unresolved": sum(rejections.values()),
                     "parent_rejection_reasons": dict(rejections)})
    timeline = _buckets(rows)
    for row in rows:
        del row["_dt"]
    return {
        "version": "narrative-evolution-v1", "provenance": provenance, "provider_status": provider_status,
        "collection": collection, "coverage": coverage, "events": rows, "variants": variants,
        "claim_dna": dna, "candidate_relationships": relations, "recorded_links": edges,
        "platforms": platforms, "reply_activity": activity[:20],
        "reply_activity_total_accounts": len(activity), "timeline": timeline,
        "earliest_observed": {"timestamp": _iso(earliest), "event_ids": [r["id"] for r in dated if r["timestamp"] == _iso(earliest)]} if earliest else None,
        "limitations": [
            "Earliest observed means earliest usable timestamp in this sample, not the true origin. Ties are preserved.",
            "Similarity and numeric/negation cues are review candidates, not proof of equivalence, contradiction, truth, copying or transmission.",
            "Only supplied same-platform parent references with strictly earlier known timestamps are shown as recorded links. They do not prove endorsement or influence.",
            "Records without stable IDs are retained separately; conflicting versions of the same platform ID and oversized text records are excluded. Unknown actors are not counted as known accounts.",
            "Account counts are platform-scoped identifiers, not people; no account risk or bot attribution is inferred.",
            "Buckets count observed records, not total reach, impressions, shares or real-world activity. Sample collection may be incomplete.",
            "Claim DNA comparison and returned relationships are bounded; not all variants or pairs may be evaluated.",
        ],
    }


def synthetic_narrative_evolution(comparison: str = "auto") -> dict:
    """A fixed, explicitly fictional sample with documented links and uncertainty cases."""
    base = "Metro service will be suspended for 2 hours tomorrow for maintenance."
    longer = "Metro service will be suspended for 24 hours tomorrow for maintenance."
    denied = "Metro service will not be suspended tomorrow for maintenance."
    hindi = "रखरखाव के लिए कल मेट्रो सेवा 2 घंटे बंद रहेगी।"
    marathi = "देखभालीसाठी उद्या मेट्रो सेवा २ तास बंद राहील."
    def event(platform, eid, account, text, stamp, parent=None):
        return {"platform": platform, "event_id": eid, "user_id": account, "claim_text": text,
                "timestamp": stamp, "parent_event_id": parent}
    records = [
        event("demo-forum", "p1", "demo-alex", base, "2026-06-12T08:00:00+05:30"),
        event("demo-forum", "p2", "demo-bela", longer, "2026-06-12T03:10:00Z", "p1"),
        event("demo-forum", "p3", "demo-chin", longer, "2026-06-12T03:30:00Z", "p2"),
        event("demo-forum", "p4", "demo-diya", denied, "2026-06-12T04:15:00Z", "p2"),
        event("demo-messages", "p1", "demo-alex", hindi, "2026-06-12T04:40:00Z"),
        event("demo-messages", "p5", "demo-esha", marathi, "2026-06-12T04:40:00Z"),
        event("demo-forum", "p6", "demo-farhan", base, "2026-06-12T05:10:00Z", "p1"),
        event("demo-forum", "p7", "[deleted]", longer, None, "p2"),
        event("demo-messages", "p8", "demo-gita", "A new library exhibition opens next week.", "2026-06-12T05:45:00Z"),
        event("demo-messages", "p9", "demo-hari", longer, "2026-06-12T06:10:00Z", "p2"),
        event("demo-forum", "p10", "demo-bela", longer, "2026-06-12T06:20:00Z", "p3"),
        event("demo-forum", "p11", "demo-ivan", base, "2026-06-12T06:40:00Z"),
    ]
    records.append(dict(records[1]))
    return build_narrative_evolution(records, provenance="synthetic", comparison=comparison,
                                      provider_status="synthetic", collection={"scope": "fixed fictional case; no provider queried"})
