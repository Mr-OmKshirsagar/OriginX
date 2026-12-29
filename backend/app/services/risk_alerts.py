"""Explainable, retrospective early-warning signals for a declared monitoring scope.

No provider queries, truth score, account attribution, persistence or notification.
Each decision uses only windows up to its decision time.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone
from math import ceil, floor
from statistics import median, mean

from app.services.claim_dna import compare_claims, fingerprint, LEXICAL_THRESHOLD
from app.services.narrative_evolution import _timestamp, _iso, EPOCH

BASELINE_WINDOWS = 6
MIN_BASELINE_OBSERVATIONS = 12
MAX_WINDOWS = 48
MAX_OBSERVATIONS = 200
WINDOW_MINUTES = (15, 30, 60)


def build_risk_alerts(*, scope: str, anchor: str, window_minutes: int,
                      windows: list[dict], provenance: str = "submitted",
                      now: datetime | None = None) -> dict:
    if not scope.strip() or not anchor.strip():
        raise ValueError("Provide a non-empty monitoring scope and reference claim.")
    if window_minutes not in WINDOW_MINUTES or not 1 <= len(windows) <= MAX_WINDOWS:
        raise ValueError("Use 1–48 windows of 15, 30 or 60 minutes.")
    if sum(len(w["events"]) for w in windows) > MAX_OBSERVATIONS:
        raise ValueError("At most 200 observations across all windows are supported.")
    width = timedelta(minutes=window_minutes)
    now = now or datetime.now(timezone.utc)
    starts = []
    for w in windows:
        start = _timestamp(w["start"])
        if start is None or (start - EPOCH) % width != timedelta(0):
            raise ValueError("Window starts must be timezone-aware and aligned to the selected interval in UTC.")
        if starts and start != starts[-1] + width:
            raise ValueError("Provide consecutive, ordered windows; insert explicit missing windows for gaps.")
        if start + width > now:
            raise ValueError("Only closed historical windows can be replayed.")
        if w["coverage"] not in {"complete", "partial", "missing"}:
            raise ValueError("Unknown window coverage.")
        if w["coverage"] == "missing" and w["events"]:
            raise ValueError("A missing window cannot contain observations; use partial instead.")
        starts.append(start)

    timeline: list[dict] = []
    seen_ids: set[str] = set()
    seen_variants = {fingerprint(anchor)}
    cue_cache: dict[str, dict] = {}
    for i, (w, start) in enumerate(zip(windows, starts)):
        end = start + width
        grouped = defaultdict(list)
        invalid = 0
        for event in w["events"]:
            eid = event["event_id"].strip()
            dt = _timestamp(event["timestamp"])
            claim = event["claim_text"].strip()
            if not eid or not claim or dt is None or not start <= dt < end:
                invalid += 1
                # A malformed row with an ID in this window makes that ID ambiguous.
                if eid:
                    grouped[eid].append(None)
                continue
            grouped[eid].append((dt, fingerprint(claim), claim))
        valid = []
        duplicates = conflicts = reused = 0
        for eid, rows in sorted(grouped.items()):
            if eid in seen_ids:
                reused += len(rows)
                continue
            if None in rows or len({(row[0], row[1]) for row in rows}) != 1:
                conflicts += len(rows)
                continue
            dt, vid, claim = min(rows, key=lambda row: row[2])
            duplicates += len(rows) - 1
            valid.append((eid, dt, vid, claim))
        # Never look at future windows to deduplicate prior records.
        seen_ids.update(grouped)
        reasons = []
        if w["coverage"] != "complete":
            reasons.append(f"Coverage is declared {w['coverage']}; it cannot establish a comparable rate.")
        if invalid or conflicts or reused:
            reasons.append("Invalid metadata, conflicting IDs or reused cross-window IDs prevent reliable counting.")
        eligible = not reasons
        count = len(valid)
        candidate_variants = {}
        for eid, _, vid, claim in valid:
            if vid in seen_variants:
                continue
            if vid not in cue_cache:
                cue_cache[vid] = compare_claims(anchor, claim)
            comparison = cue_cache[vid]
            if comparison["similarity"] >= LEXICAL_THRESHOLD and comparison["mutation_signals"]:
                item = candidate_variants.setdefault(vid, {
                    "variant_id": vid, "text": claim, "similarity": comparison["similarity"],
                    "signals": comparison["mutation_signals"], "event_ids": [],
                })
                item["event_ids"].append(eid)
        # Novelty is relative to observed valid records, including partial windows.
        seen_variants.update(row[2] for row in valid)
        row = {
            "start": _iso(start), "end_exclusive": _iso(end), "declared_coverage": w["coverage"],
            "eligible": eligible, "observed_records": count, "comparable_count": count if eligible else None,
            "input_records": len(w["events"]), "duplicates_collapsed": duplicates,
            "invalid_rows": invalid, "conflicting_rows": conflicts, "reused_rows": reused,
            "event_ids": [x[0] for x in valid], "new_mutation_candidates": list(candidate_variants.values()),
            "baseline": None, "projection": None, "state": "insufficient", "reasons": reasons,
        }
        previous = timeline[max(0, i - BASELINE_WINDOWS):i]
        if not eligible:
            pass
        elif len(previous) != BASELINE_WINDOWS or not all(p["eligible"] for p in previous):
            reasons.append("Six consecutive preceding complete, valid windows are required.")
        else:
            counts = [p["comparable_count"] for p in previous]
            if sum(counts) < MIN_BASELINE_OBSERVATIONS:
                reasons.append("Baseline requires at least 12 observed records across six windows.")
            else:
                center = median(counts)
                mad = median(abs(n - center) for n in counts)
                threshold = max(8, ceil(2 * center), ceil(center + 3 * 1.4826 * mad))
                row["baseline"] = {
                    "window_starts": [p["start"] for p in previous], "counts": counts,
                    "median": center, "mad": mad, "total": sum(counts), "surge_threshold": threshold,
                }
                # A short, conditional extrapolation, not an ML forecast or calibrated probability.
                delta1, delta2 = counts[-1] - counts[-2], count - counts[-1]
                if delta1 > 0 and delta2 > 0:
                    projected = floor(count + median([delta1, delta2]) + 0.5)
                    row["projection"] = {
                        "target_start": _iso(end), "target_end_exclusive": _iso(end + width),
                        "projected_count": projected, "persistence_count": count,
                        "recent_increments": [delta1, delta2], "reference_threshold": threshold,
                        "crosses_threshold": projected >= threshold,
                    }
                if count >= threshold:
                    row["state"] = "review_now"
                    reasons.append(f"{count} records meet the historical surge threshold of {threshold}.")
                elif row["projection"] and row["projection"]["crosses_threshold"]:
                    row["state"] = "watch"
                    reasons.append("Two consecutive increases project a threshold crossing if recent increments continue.")
                elif len(candidate_variants) >= 2:
                    row["state"] = "watch"
                    reasons.append("Two or more newly observed lexical variants contain number or negation changes relative to the reference.")
                else:
                    row["state"] = "routine"
                    reasons.append("No configured surge, rising threshold-crossing or variant-burst rule fired.")
        timeline.append(row)

    # Hold the threshold fixed at issue time. Only score against the immediate next eligible window.
    evaluated = []
    skipped = pending = 0
    for i, row in enumerate(timeline):
        projection = row["projection"]
        if projection is None:
            continue
        if i + 1 == len(timeline):
            pending += 1
            continue
        nxt = timeline[i + 1]
        if not nxt["eligible"]:
            skipped += 1
            continue
        actual = nxt["comparable_count"]
        crossed = actual >= projection["reference_threshold"]
        evaluated.append({
            "issued_at": row["end_exclusive"], "target_start": nxt["start"], "actual_count": actual,
            "projected_count": projection["projected_count"], "persistence_count": projection["persistence_count"],
            "reference_threshold": projection["reference_threshold"], "projected_crossing": projection["crosses_threshold"],
            "observed_crossing": crossed,
        })
    backtest = {
        "issued": sum(r["projection"] is not None for r in timeline), "evaluated": len(evaluated),
        "skipped_incomplete_next_window": skipped, "pending": pending,
        "projection_mae": round(mean(abs(r["actual_count"] - r["projected_count"]) for r in evaluated), 2) if evaluated else None,
        "persistence_mae": round(mean(abs(r["actual_count"] - r["persistence_count"]) for r in evaluated), 2) if evaluated else None,
        "crossing_hits": sum(r["projected_crossing"] and r["observed_crossing"] for r in evaluated),
        "false_crossing_alerts": sum(r["projected_crossing"] and not r["observed_crossing"] for r in evaluated),
        "missed_crossings": sum(not r["projected_crossing"] and r["observed_crossing"] for r in evaluated),
        "evaluations": evaluated,
    }
    return {
        "version": "risk-alerts-v1", "provenance": provenance,
        "scope": scope.strip(), "reference_claim": anchor.strip(), "window_minutes": window_minutes,
        "coverage_authority": "fixed fictional fixture" if provenance == "synthetic" else "submitter-declared; not independently verified",
        "rules": {"baseline_windows": BASELINE_WINDOWS, "minimum_baseline_records": MIN_BASELINE_OBSERVATIONS,
                  "minimum_surge_count": 8, "median_multiplier": 2, "mad_multiplier": 3 * 1.4826,
                  "mutation_similarity_threshold": LEXICAL_THRESHOLD, "mutation_watch_count": 2},
        "windows": timeline, "latest": timeline[-1], "backtest": backtest,
        "limitations": [
            "Historical replay only; no background monitoring, notifications, provider verification or persistence.",
            "Complete means complete within the declared collection scope, not all platform or real-world activity. Search samples and missing periods must not be marked complete.",
            "Alerts prioritize review of activity, not truth, harmfulness, population reach, causation or account risk. Routine does not mean safe or true.",
            "Scope relevance and consistent collection are submitter responsibilities. The lexical cues are reference-relative, not factual contradictions or cross-language entailment.",
            "The rising-count projection is conditional and uncalibrated; its error is compared with persistence only on issued projections with a valid next window. Fictional replay is not real-world validation.",
            "Novel variants are first seen in the provided records, not necessarily newly created. Nothing is inferred about missing intervals.",
        ],
    }


def synthetic_risk_alerts(scenario: str = "surge") -> dict:
    base = "Metro service will be suspended for 2 hours tomorrow for maintenance."
    counts = {
        "surge": [2, 3, 2, 3, 2, 3, 5, 7, 12, 13, 6, 3, 3, 3],
        "steady": [2, 3, 2, 3, 2, 3, 2, 3, 2, 3, 2, 3, 2, 3],
        "gap": [2, 3, 2, 3, 2, 3, 5, 0, 12, 13, 6, 3, 3, 3],
    }[scenario]
    origin = datetime(2026, 6, 12, tzinfo=timezone.utc)
    windows = []
    for i, count in enumerate(counts):
        start = origin + timedelta(hours=i)
        events = []
        for j in range(count):
            claim = base
            if scenario == "surge" and i >= 7:
                if j % 3 == 1:
                    claim = base.replace("2 hours", "24 hours")
                elif j % 3 == 2:
                    claim = base.replace("will be", "will not be")
            events.append({"event_id": f"demo-{i:02}-{j:02}", "timestamp": _iso(start + timedelta(minutes=j + 1)), "claim_text": claim})
        windows.append({"start": _iso(start), "coverage": "missing" if scenario == "gap" and i == 7 else "complete", "events": events})
    report = build_risk_alerts(scope=f"Fictional metro forum / fixed query / {scenario} replay", anchor=base,
                               window_minutes=60, windows=windows, provenance="synthetic",
                               now=origin + timedelta(hours=len(windows)))
    return {**report, "scenario": scenario}
