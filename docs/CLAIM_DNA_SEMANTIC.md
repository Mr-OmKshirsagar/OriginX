# Claim DNA v2 — multilingual candidate retrieval

## What is implemented

- SHA-256 normalized Unicode exact fingerprint remains stable from v1. Identical variants count as repeated observations, not independent corroboration.
- Semantic retrieval uses [intfloat/multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small), revision `614241f622f53c4eeff9890bdc4f31cfecc418b3`. Both inputs use the query prefix, mask-weighted mean pooling and normalized 384-dimensional embeddings. Cosine is a raw similarity score, **not a probability**.
- A separate Unicode token Jaccard baseline detects lexical overlap; changed numeric tokens (including Devanagari digits) and negation cues are heuristic investigation signals. Word differences across scripts do not establish factual mutations.
- The API admits candidates at cosine >= 0.85 and/or token Jaccard >= 0.35 according to selected mode. There is no claim of equivalence, contradiction, truth, causal influence, language identity or exact origin. English/Hindi/Marathi examples are tested; script profiles are not language detection.
- Up to 100 variants and 100 returned links; total and returned counts, pair coverage and 512-token truncation exclusions are visible. Semantic inference is bounded in batches of eight, CPU only, serialized per worker. There is no request-time model download or external inference API. User-submitted lab input is not persisted.

## Install the optional local model

Use the existing virtual environment. Run from `backend/`:
```bash
python -m pip install torch --index-url https://download.pytorch.org/whl/cpu
python -m pip install -r requirements-semantic.txt
python scripts/provision_claim_dna_model.py --output models/multilingual-e5-small
```

Provisioning requires network access once and approximately 471 MiB for weights/tokenizer, plus runtime dependencies and RAM. In backend `.env`, set `CLAIM_DNA_MODEL_DIR` to the absolute provisioned directory (or export it in the shell). Startup/inference does not download missing weights. Model weights are excluded from Git. CPU latency and memory depend on host; use a dedicated resource-bounded worker before public deployment. A GPU is not required. For a modest CPU, setting `OMP_NUM_THREADS=2` and `MKL_NUM_THREADS=2` may avoid oversubscription.

```bash
uvicorn app.main:app --port 8000
```

Open the existing frontend at `/claim-dna`. Load the explicitly fictional demo and choose Semantic mode. Compare the English/Hindi/Marathi metro story, its changed duration and negated variant. Switch to Lexical mode to demonstrate why keyword overlap alone misses cross-script relationships.

- **Auto:** semantic + lexical when configured, otherwise an explicit lexical-only warning.
- **Semantic:** local semantic model required; unavailable model returns HTTP 503, never a fake semantic score.
- **Lexical:** no model call, even if weights are installed.

API example:
```json
{"mode":"semantic","events":[{"user_id":"demo","claim_text":"The library closes on Monday."},{"user_id":"demo","claim_text":"पुस्तकालय सोमवार को बंद रहेगा।"}]}
```
POST to `/analysis/claim-dna`.

## Measured benchmark, not a marketing claim

Dataset: [claim_dna_pairs.json](../backend/benchmarks/claim_dna_pairs.json). All 36 pairs are fictional, authored for this prototype: 12 calibration and 24 held-out evaluation pairs (12 related, 12 unrelated). Related labels include changed numbers and negations about the same event. Hard negatives include different events with nearly identical wording. Report: [claim_dna_observed.json](../backend/benchmarks/claim_dna_observed.json), including per-pair observed scores.

Held-out results using **preconfigured** thresholds:

| Metric | Lexical v1 (0.35) | Semantic v2 (0.85) |
|---|---:|---:|
| Precision | 57.14% | 70.59% |
| Recall | 33.33% | 100% |
| F1 | 0.4211 | 0.8276 |
| Related pairs retrieved | 4/12 | 12/12 |
| Unrelated pairs incorrectly retrieved | 3/12 | 5/12 |
| Cross-language related pairs retrieved | 0/7 | 7/7 |

The model's cold encoding run took 8.816 seconds for 71 unique inputs on the test CPU with two OpenMP/MKL threads; this is not a production endpoint latency guarantee. The separately calibration-selected threshold of 0.92 achieved held-out F1 0.6667, with 8/12 related pairs and 4 false positives; its cross-language recall was 3/7. The existing 0.85 candidate-retrieval threshold is deliberately kept as originally configured, with broad recall and explicit human review; the evaluation was not used to optimize a new threshold.

Reproduce:
```bash
# from backend/ with CLAIM_DNA_MODEL_DIR set
python -m scripts.benchmark_claim_dna --output benchmarks/local_result.json
```

The small synthetic sample is not enough to estimate real-world accuracy. The model confuses same-topic but different events, and detects denials as related narratives without understanding whether the assertion is true. The next major innovation should attach dated, independent source evidence and sentence-level stance to each narrative candidate. Benchmark on substantially larger independently labeled, real-world licensed/authorized material before claiming reliable classification.

## Verification and deployment boundaries

Standard CI intentionally uses optional-model contract tests and does not download weights. Actual CPU model inference and the observed benchmark are run separately. Provision and warm the model on the intended demo host before the event. No claim of production hosting capacity, cross-platform origin attribution or automated truth detection is made.
