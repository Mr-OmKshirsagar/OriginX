# OriginX — National hackathon readiness
## Milestone 1: trust and evidence-native investigations

### Implemented
- Explicit unavailable, insufficient, limited, conflicting, supported and contradicted evidence states.
- No synthetic production fallback scores or platform metrics; X, Facebook and Instagram are visibly unconnected.
- Directional evidence index, not a calibrated truth probability. Relevant snippet stance from distinct recognized publishers forms a conservative heuristic; independent corroboration is still unverified.
- Six-hour cache reuse for new verdict schema only; legacy verdicts require re-analysis.
- Recorded parent/reply graph links, timestamp-aware earliest observed event, and explicit caveats. A reply does not prove influence, endorsement or the claim's origin.
- Claim DNA Lab at `/claim-dna`: stable normalized Unicode text fingerprint, exact duplicate counting, explainable candidate comparisons, changed-number and negation indicators. Paste observed variants or load explicitly fictional synthetic demo data. This runs without provider credentials or a database and never persists the input. A separate panel displays DNA candidates from collected Reddit events.
- Private/stateless verification by default; shared demo history requires explicit opt-in and a synthetic-only Supabase project. Anonymous direct table access is removed by SQL migration. This is not full user authentication or per-user persistence.
- Diagnostic endpoints require a configured token; URL investigator blocks local/raw IP/unsafe schemes, disables direct web page fetches and validates all resolved IPs before opening a TLS connection to a selected public IP. Dedicated isolated crawling is still required.
- Backend regression tests, frontend production build and CI workflow.

### Demo run (local)
```bash
cd backend
python -m venv .venv
# activate .venv using your platform's command
pip install -r requirements.txt -r requirements-dev.txt
python -m pytest -q
uvicorn app.main:app --port 8000
```
In another terminal:
```bash
cd frontend
npm ci
npm run dev
```
Open http://localhost:5173/claim-dna and select **Load synthetic demo**, then **Compare variants**. Show changed quantities, negation and related text. Call the search and propagation integrations only when a valid authorized provider is configured. An unavailable integration must be shown honestly. No credentials are required for the lab.

For optional demo persistence in a separate synthetic-data database, apply `backend/sql/init_supabase.sql`, set the backend-only `SUPABASE_KEY` to the service-role key, configure the URL and set `ORIGINX_SHARED_DEMO_HISTORY=true`. Never use real users' claims in this configuration. Do not expose keys in the frontend, and do not apply the schema to an existing production DB without backup and review.

### Milestone 2: semantic Claim DNA (Phase 1 implemented)

- Optional pinned local multilingual E5 embeddings, CPU inference, explicit fallback or strict semantic mode, separate lexical overlap and semantic cosine scores.
- Cross-script candidate filtering and English/Hindi/Marathi fictional demo, with numerical digit normalization and heuristic negation signals.
- Reproducible 36-pair fictional benchmark (12 calibration, 24 held out). Semantic candidate retrieval at the preconfigured 0.85 threshold finds 12/12 related evaluation pairs, with five unrelated false positives; it is not factual equivalence.
- [Installation, measured benchmark, and limitations](CLAIM_DNA_SEMANTIC.md).

### Milestone 3: evidence intelligence graph (Phase 2 implemented)

- Interactive graph and timeline at `/evidence-graph`, also integrated into Verify Claim using original provider snippets without re-querying.
- Passage-local support/challenge word cues with explicit limitations, conflicting cues, citation links and unknown date states.
- Deduplicated observations and possible shared-reporting groups, including near-identical cross-publisher snippet grouping; counts are not independent corroboration.
- Explicit synthetic demo and JSON export. NewsAPI failure returns no invented articles.
- [Feature scope and reproducible demo](EVIDENCE_INTELLIGENCE_GRAPH.md).

### Milestone 4: narrative evolution and spread intelligence (Phase 3 implemented)

- Timestamped observation replay and distinct variant fingerprints, with duplicate and conflicting ID handling and unknown timestamp disclosure.
- Similarity / mutation candidates separate from explicit recorded parent references; sample-only platform and reply counts.
- Fictional demonstration, authorized JSON import, and bounded Reddit collection with partial/unavailable state; Verify Claim reuses the collected Reddit sample and Claim DNA.
- [Method, limitations and demonstration](NARRATIVE_EVOLUTION.md).

### Milestone 5: risk alerts and walk-forward replay (Phase 4 implemented)

- Fixed-window declared-coverage validation; missing, partial and conflicting windows cannot establish a rate baseline.
- Explainable rolling median/MAD surge thresholds, reference-relative wording-cue bursts and conditional rising-count extrapolation (not a truth risk or calibrated prediction).
- Three explicitly fictional replays, authorized monitoring-window JSON import, per-window audit and full JSON report export at `/risk-alerts`.
- Walk-forward comparison on issued forecasts: fictional surge MAE 4.00 vs persistence 3.75. Real-world predictive capability is unvalidated; no monitoring scheduler or notifications.
- [Reproducible demo, rules, API and limitations](RISK_ALERTS.md).

### Next milestones (not implemented)
1. Evidence sentence-level semantic entailment: distinguish topic similarity from contradiction, expand to independently labeled realistic EN/HI/MR cases, measure precision/recall and source independence.
2. Documented evidence provenance beyond provider snippets and conservative grouping, including authorized full-text retrieval.
3. Persistent monitored narratives and campaign-risk baselines across authorized sources; no unverified attribution to people.
4. User authentication, per-user case ownership, access controls, retention/deletion and provider cost controls.
5. Multimedia provenance, isolation of active URL analysis, and end-to-end performance/security testing.
6. Judge demo: reproducible benchmark, clear 3-minute story, limitations, measurable improvement vs the March baseline.

Do not describe the project as a verified misinformation oracle, deepfake detector or complete cross-platform intelligence tool until those capabilities have been demonstrated.
