# Phase 4 — Risk Alerts & walk-forward replay

## What it does

OriginX evaluates **activity within one authorized, consistently collected monitoring scope**, not whether a narrative is false or harmful. The feature is a stateless replay tool, not an operational streaming system. It does not query platforms, subscribe to notifications, persist cases, infer account risk, or produce calibrated probabilities.

1. Open `/risk-alerts`. Choose **Fictional demo → Escalating activity** and **Run fictional replay**.
2. The replay initially opens the first review/watch window. At 08:00 UTC the fictional window just closed with 7 observed records and a threshold of 8. Two consecutive rises (+2, +2) give a conditional next-window count of 9. Two new reference-relative number/negation variants are also visible.
3. Advance once: 12 observed records meet the threshold. Inspect the baseline counts, exact cues, IDs, and reasoning. Subsequent windows show the decline.
4. End replay to see walk-forward errors, including failures. Export the full JSON report if needed.
5. Run **Steady activity** and **Collection gap** to demonstrate when the system correctly stays quiet or abstains. No provider/API key, model weights or database is required.

The fictional fixture does **not** demonstrate real-world prediction accuracy. The endpoint and UI use the same service.

## Deterministic results

| Fixed fictional case | Windows | Watch | Review now | Insufficient | Evaluated projections |
|---|---:|---:|---:|---:|---:|
| Escalating | 14 | 1 | 2 | 6 | 4 |
| Steady | 14 | 0 | 0 | 6 | 0 |
| Collection gap | 14 | 0 | 0 | 13 | 0 |

Escalating: projected 9, observed 12 in the next hour; the alert was issued one interval before the observed surge in this scripted example. Among four issued-and-evaluable rising-count projections: 2 threshold-crossing hits, 1 false crossing alert, 0 missed crossings and 1 correctly projected non-crossing. **Projection MAE = 4.00 records; persistence MAE = 3.75 records.** That is worse than persistence, not evidence of predictive superiority. The comparison is only on issued projections, not on all possible surge events.

Gap: one projection is skipped because the immediately following window is missing. A later large count remains unassessed until six consecutive valid preceding windows are available.

## Method (risk-alerts-v1)

- Fixed UTC-aligned 15, 30 or 60-minute closed windows. Input is ordered and consecutive; include explicit missing slots. No inference of coverage from timestamp span.
- Every import declares one source/query/method scope and a reference claim. Complete coverage is a **submitter assertion**, not a provider or OriginX verification. Empty complete windows count as a declared zero inside that scope. Partial/missing/invalid windows are not comparable; do not fill a partial window with zero. A Reddit search sample from Phase 3 does not qualify as a complete monitoring scope.
- Stable record IDs are scoped to this input. Same-window exact normalized claim and instant deduplicate; same-ID conflicting records, invalid times/empty metadata and later cross-window ID reuse invalidate that window for rate comparison. Exclusion categories may overlap. Decisions never inspect future rows to modify past windows.
- Six immediately preceding complete valid windows, totaling at least 12 observations, establish the baseline. Threshold = max(8, ceil(2 × median), ceil(median + 3 × 1.4826 × MAD)); MAD is median absolute deviation. These are fixed heuristics, not learned or validated parameters. No global reach or causality is inferred.
- Project only when the two latest consecutive count differences are strictly positive and a baseline is eligible: next count = current count + median of those increments, rounded half up. Persistence = current count. No confidence interval or probability is claimed.
- Review now: current count meets threshold. Watch: below threshold, but conditional projection crosses the issue-time threshold OR ≥2 newly observed lexical cue variants (Jaccard ≥0.35 relative to the reference and number/negation changes). Routine: no rule fired; not a safety or credibility verdict. Insufficient: invalid/incomplete window or baseline. Wording novelty means first seen in this submitted replay, including valid partial rows, not creation time.
- Projection evaluation compares against only the immediate next eligible window, holding the original threshold fixed. Missing outcomes are skipped, last-window outcomes pending. MAE is average absolute count error. No overall precision/recall is estimated from this small, selectively issued projection set.

## API and import

`POST /analysis/risk-alerts`, JSON:

```json
{"mode":"synthetic","scenario":"surge"}
```

Scenarios: `surge`, `steady`, `gap`. Fixed fictional cases only. For user-authorized historical data the frontend imports the object below (adds `"mode":"submitted"` for API requests); limit 48 windows and 200 total records. Source/query labels must be consistent throughout. Replace example records and labels with authorized data; the example itself is insufficient for an assessment.

```json
{
  "mode": "submitted",
  "scope": "Example fictional forum / same query / same collection method",
  "reference_claim": "A fictional service closes for 2 hours.",
  "window_minutes": 60,
  "windows": [
    {
      "start": "2026-06-12T00:00:00Z",
      "coverage": "partial",
      "events": [
        {"event_id":"obs-1","timestamp":"2026-06-12T00:10:00Z","claim_text":"A fictional service closes for 2 hours."}
      ]
    },
    {"start":"2026-06-12T01:00:00Z","coverage":"missing","events":[]}
  ]
}
```

Do not provide account names or other personal identifiers. Request bodies are not persisted by this service or sent to external inference providers. No direct conversion of an arbitrary Phase 3 search sample to complete windows is offered.

## What remains

For credible predictive deployment: authorized continuous collection with coverage logs and stable query/version identifiers, authenticated case ownership and retention, independently labeled rolling real-world evaluation (including non-alert windows), comparisons against stronger baselines, uncertainty calibration and cost/latency measurement. Then add opt-in notifications and safe triage workflows. Do not advertise this phase as a live, validated prediction engine.
