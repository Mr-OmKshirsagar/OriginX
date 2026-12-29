# Phase 3 — Narrative Evolution & Spread Intelligence

## Demonstration

Open `/narrative-evolution` in the local frontend. Select **Fictional demo** and **Run fictional demo**. This case is explicitly invented with 13 input rows; no provider is contacted. It has the following expected results regardless of model configuration:

| Metric | Expected |
|---|---:|
| Analyzed observations | 12 |
| Duplicate identified rows collapsed | 1 |
| Dated observations | 11 |
| Undated observations | 1 |
| Distinct normalized text variants | 6 |
| Known platform account identifiers | 10 |
| Recorded same-platform parent references | 5 |
| Unresolved parent references | 2 |

Press Play or drag the replay slider. The five one-hour UTC bins contain 1, 2, 3, 2, and 3 dated records. In Variant relationships, filter to mutation cues to compare the fictional 2-hour and 24-hour versions or the negated version. The Claim DNA semantic model, if provisioned, supplies additional cross-script candidates. Model-free lexical mode still produces three candidate relationships with mutation cues. Select Parent references to see the documented fictional references separately, and Reply activity to inspect counts receiving replies. Export JSON to retain an explicitly labeled report.

## Source modes

- **Fictional demo:** only the fixed sample. No real identities, providers or external URLs.
- **Live Reddit sample:** queries existing Reddit public search endpoint, bounded to 1–10 posts and 0–10 top-level comments per post. Search and comment failure states are explicit; incomplete observations do not imply no activity. Search results are not verified to express the claim. This is not exhaustive monitoring or live access to Instagram, X, Facebook, private messaging or any other platforms.
- **Import JSON:** up to 200 authorized observations, 10,000 characters of claim text per row. Import platform labels are user-supplied, not provider-verified. The endpoint does not persist user data or send imported data to external inference services. Use pseudonymous identifiers. Exported reports contain the submitted content; treat them accordingly.

Example POST `/analysis/narrative-evolution` JSON:

```json
{
  "mode": "submitted",
  "comparison": "auto",
  "events": [
    {
      "platform": "forum",
      "event_id": "p1",
      "user_id": "pseudonym-A",
      "claim_text": "Metro service closes for 2 hours.",
      "timestamp": "2026-06-12T08:00:00+05:30"
    },
    {
      "platform": "forum",
      "event_id": "p2",
      "parent_event_id": "p1",
      "user_id": "pseudonym-B",
      "claim_text": "Metro service closes for 24 hours.",
      "timestamp": "2026-06-12T09:00:00+05:30"
    }
  ]
}
```

All fields except claim_text are optional. Missing stable event IDs remain unidentified rows, not deduplicated identities. Only safe public-looking HTTP(S) permalinks are linked (never fetched by this analysis). The existing Verify Claim Reddit tab requests the new report from the same provider sample, reusing its Claim DNA result rather than running embeddings twice.

## Method and guardrails

1. Deduplicate explicitly identified rows by platform and event ID, comparing normalized content, account, parent and timestamp. Conflicting representations are excluded and surfaced; missing IDs remain separate observations. Blank or oversized text is excluded. Analyze at most 200 sample rows; all counts are coverage-limited.
2. Normalize timezone-aware ISO timestamps to UTC, with accepted years 1970–2100. Invalid, naive or missing timestamps stay undated. Preserve ties for earliest observation and variant comparisons.
3. Group normalized text fingerprints and reuse Phase 1 DNA (up to 100 variants compared and 100 candidate links returned). Only similarity edges qualify as potential relationships. Numeric context and negation are heuristic mutation cues, not claims that a specific person altered a message. First-observed order is not a causal direction.
4. Keep a distinct recorded parent-reference edge only for an explicit same-platform parent ID in the sample, both known timestamps, and strictly earlier parent. Self references, parent conflicts, missing data, tied timestamps and parent later than child are disclosed as unresolved. A recorded reply may disagree or be unrelated.
5. Group dated records into UTC hour, six-hour, day, week, month-equivalent or wider aligned bins, at most 60. Zero counts mean no observations in the collected sample. The replay timeline uses the cutoff while other tabs explicitly analyze the full sample.
6. Count distinct known platform account identifiers, not people. Count recorded replies and distinct other known replying accounts, not followers, impressions, reshares, endorsement, bot likelihood or culpability. Cross-platform identity linkage is not attempted.

Phase 3 is an explainable observation-analysis prototype, not proof of true rumor origin or a full cross-platform social listening system. Actual semantic inference depends on the Phase 1 local model installation; no fake embeddings are substituted. Ongoing monitoring, prediction, licensed API access and persistent case ownership are future work.
