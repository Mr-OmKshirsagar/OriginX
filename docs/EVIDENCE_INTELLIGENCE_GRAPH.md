# Phase 2 — Evidence Intelligence Graph

## User workflow

- Open `/evidence-graph` (Evidence Intelligence in the sidebar).
- Type a primary claim and optionally up to 12 narrative variants. Live investigation queries the configured NewsAPI once, using the primary claim (English results). Variant texts stay in the local comparison engine.
- Click articles, publishers, related variants or possible shared-reporting groups in the graph, or select them through the inspector. Filter by passage-level cue; zoom and fit are available. The timeline uses reported publication metadata, including date-only precision and unknown dates.
- The existing Verify Claim UI requests the graph in the same original evidence response, without another provider lookup. Legacy callers can omit `include_evidence_graph`. Stored demo results are visibly marked cached.
- Export the returned graph as JSON. No investigation is persisted by this standalone endpoint. The optional existing shared-demo history still follows its separate opt-in settings.

## Evidence model

Nodes: primary claim, submitted variants, article records, reported publishers, possible shared-reporting groups.

Edges: article-to-primary passage cue, publisher-to-article attribution, group membership, similarity-based narrative candidate. Graph links are not proof of truth, publisher identity, copying, source independence, authorship or causal transmission.

Every cue is attached to an original, bounded title or description passage. A cue is eligible only when the same passage has at least two shared content terms and at least 60% claim-term recall. An explicit support or challenge word is still only a cue. Matching numbers and negation changes are heuristic review signals. We preserve conflicting cues instead of forcing a verdict. There is no claim of NLI entailment, multilingual stance accuracy, full article retrieval or reliable source ownership analysis.

Deduplication: same canonical URL, reported publisher, normalized title, description and date constitute an identical observation. Known tracking parameters are removed; arbitrary query parameters are preserved. Different snippets for the same URL remain separate observations. Shared publisher, domain, canonical URL or high token Jaccard (>=0.85, at least six distinct snippet tokens per article) groups records as **possible shared provenance**. This grouping is transitive and conservative; it may group genuinely distinct reporting. Singleton groups are explicitly not verified independent. Cue group counts are only leads, not votes.

Limits: 30 article records examined, each title up to 500 characters and description up to 2,000 characters; up to 12 returned passages per article; 12 submitted variants of up to 5,000 characters. Truncation and coverage are visible. Only safe public-looking HTTP(S) citations are linked, never fetched by the graph. This is URL syntax/safety filtering, not URL ownership, redirect or reachability verification. No invented publications or timestamps. URLs from the synthetic case are never clickable.

## Judge demo (works without provider credentials)

Select **Run fictional demo**. Six invented observations contain one exact duplicate, two outlets with copied wording, an opposing transport desk statement, a modified number, one unrelated title, and one undated record. The API produces:

| Metric | Result |
|---|---:|
| Raw observations | 6 |
| Unique article records | 5 |
| Duplicate observations collapsed | 1 |
| Possible shared-reporting groups | 1 |
| Articles containing support cues | 2 |
| Groups containing support cues | 1 |
| Articles containing challenge cues | 1 |
| Groups containing challenge cues | 1 |
| Dated articles | 4 |
| Review state | Conflicting cues |

This shows why two similar reports need not be independent confirmation. All names, dates and snippets are explicitly fictional. No external search is performed in demo mode. Claim DNA variant links use the Phase 1 optional local model; if it is missing, lexical-only results are disclosed.

## API contract

`POST /analysis/evidence-graph`

```json
{"mode":"synthetic"}
```

or

```json
{"mode":"live","claim":"A claim to investigate","variants":["Another wording"]}
```

A live search requires `NEWSAPI_KEY` in the backend environment. Provider failure returns explicit `provider_status: unavailable`, with zero article evidence. There is no automatic switch to fictional evidence. For verification results, send `include_evidence_graph: true` to `POST /verify-claim`.

## Verification and remaining risks

Run `python -m pytest -q` from backend and `npm run build` from frontend. Contract tests cover passage anchoring, mixed cues, copied snippets, deduplication, UTC and unknown dates, safe citations, provider failure, privacy of variants, graph integrity, coverage limits and cached provenance. Actual model inference is separately exercised on the fictional demo with the provisioned local Phase 1 E5 model.

Provider credentials must be configured for genuine live results. A full live provider check and real browser visual interaction test are separate deployment checks. Current methodology is an explainable **evidence candidate** graph and should not be sold as automated truth classification or validated entailment. Next: sentence-level semantic stance verified on independently annotated data, reliable evidence origin attribution when documented, and case monitoring.
