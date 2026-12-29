"""Reproducible synthetic pair evaluation; no external requests during inference."""
import argparse
import json
import platform
from importlib.metadata import version
from dotenv import load_dotenv
import time
from pathlib import Path

from app.services import semantic_embeddings as semantic
from app.services.claim_dna import compare_claims, LEXICAL_THRESHOLD, SEMANTIC_THRESHOLD


def metrics(rows, predict):
    counts = {"tp": 0, "fp": 0, "fn": 0, "tn": 0}
    for row in rows:
        hit = predict(row)
        counts["tp" if row["related"] and hit else "fn" if row["related"] else "fp" if hit else "tn"] += 1
    tp, fp, fn = counts["tp"], counts["fp"], counts["fn"]
    precision = tp / (tp + fp) if tp + fp else 0
    recall = tp / (tp + fn) if tp + fn else 0
    return {**counts, "precision": round(precision, 4), "recall": round(recall, 4),
            "f1": round(2 * precision * recall / (precision + recall), 4) if precision + recall else 0.0}


def evaluate(rows, threshold):
    return {
        "lexical": metrics(rows, lambda r: r["lexical"] >= LEXICAL_THRESHOLD),
        "semantic": metrics(rows, lambda r: r["semantic"] >= threshold),
        "hybrid": metrics(rows, lambda r: r["semantic"] >= threshold or r["lexical"] >= LEXICAL_THRESHOLD),
        "cross_language": {
            "lexical": metrics([r for r in rows if r["languages"][:2] != r["languages"][3:]], lambda r: r["lexical"] >= LEXICAL_THRESHOLD),
            "semantic": metrics([r for r in rows if r["languages"][:2] != r["languages"][3:]], lambda r: r["semantic"] >= threshold),
        },
    }


def main():
    load_dotenv()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    data = json.loads((Path(__file__).resolve().parents[1] / "benchmarks/claim_dna_pairs.json").read_text(encoding="utf-8"))
    texts = list(dict.fromkeys(t for split in ("calibration", "evaluation") for row in data[split] for t in row[2:]))
    start = time.perf_counter()
    batch = semantic.embed_texts(texts)
    seconds = time.perf_counter() - start
    if batch.truncated_indices:
        raise RuntimeError("Benchmark inputs unexpectedly truncated")
    embedding = dict(zip(texts, batch.vectors))
    scored = {split: [{"languages": langs, "related": label, "a": a, "b": b,
                      "lexical": compare_claims(a, b)["similarity"],
                      "semantic": round(semantic.cosine_similarity(embedding[a], embedding[b]), 4)}
                     for langs, label, a, b in data[split]]
              for split in ("calibration", "evaluation")}
    # Only calibration labels select threshold. Prefer higher precision, then the lower threshold on ties.
    candidates = [v / 100 for v in range(75, 100)]
    def rank(t):
        m = evaluate(scored["calibration"], t)["semantic"]
        return (m["f1"], m["precision"], -t)
    selected = max(candidates, key=rank)
    report = {"model": batch.model, "revision": batch.revision, "synthetic": True,
              "calibration_pairs": len(scored["calibration"]), "evaluation_pairs": len(scored["evaluation"]),
              "calibration_selected_threshold": selected, "configured_semantic_threshold": SEMANTIC_THRESHOLD,
              "lexical_threshold": LEXICAL_THRESHOLD,
              "cold_inference_seconds": round(seconds, 3), "unique_texts": len(texts),
              "platform": platform.platform(),
              "dependencies": {name: version(name) for name in ("torch", "transformers", "huggingface-hub")},
              "calibration": evaluate(scored["calibration"], selected),
              "evaluation": evaluate(scored["evaluation"], selected),
              "configured_threshold_evaluation": evaluate(scored["evaluation"], SEMANTIC_THRESHOLD),
              "pairs": scored,
              "limitation": "Small fictional, manually labeled sample; not a general accuracy or factual verification estimate."}
    if args.output:
        args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "pairs"}, indent=2))


if __name__ == "__main__":
    main()
