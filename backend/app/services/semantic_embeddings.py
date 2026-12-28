"""Local, opt-in multilingual E5 inference. No download or external API at request time."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from threading import Lock
from typing import Sequence
import json
import math
import os

MODEL_ID = "intfloat/multilingual-e5-small"
MODEL_REVISION = "614241f622f53c4eeff9890bdc4f31cfecc418b3"
MAX_MODEL_TOKENS = 512
BATCH_SIZE = 8
DIMENSIONS = 384
_MODEL_LOCK = Lock()
_INFERENCE_LOCK = Lock()
_MODEL = None
_MODEL_PATH = None


class SemanticUnavailable(RuntimeError):
    """An explicit semantic request cannot be performed."""


@dataclass(frozen=True)
class EmbeddingBatch:
    vectors: Sequence[Sequence[float]]
    truncated_indices: frozenset[int] = frozenset()
    model: str = MODEL_ID
    revision: str = MODEL_REVISION


def model_configured() -> bool:
    return bool(os.environ.get("CLAIM_DNA_MODEL_DIR", "").strip())


def _load_model():
    global _MODEL, _MODEL_PATH
    path = os.environ.get("CLAIM_DNA_MODEL_DIR", "").strip()
    if not path:
        raise SemanticUnavailable("Semantic model is not configured. Set CLAIM_DNA_MODEL_DIR after model provisioning.")
    directory = Path(path).expanduser().resolve()
    with _MODEL_LOCK:
        if _MODEL is not None and _MODEL_PATH == directory:
            return _MODEL
        try:
            manifest = json.loads((directory / "originx-model.json").read_text(encoding="utf-8"))
            if manifest.get("model") != MODEL_ID or manifest.get("revision") != MODEL_REVISION:
                raise ValueError("Unexpected local model revision")
            if not (directory / "model.safetensors").is_file():
                raise ValueError("Safetensors weights missing")
            from transformers import AutoModel, AutoTokenizer
            tokenizer = AutoTokenizer.from_pretrained(
                str(directory), local_files_only=True, trust_remote_code=False,
            )
            model = AutoModel.from_pretrained(
                str(directory), local_files_only=True, trust_remote_code=False, use_safetensors=True,
            ).to("cpu").eval()
            if int(model.config.hidden_size) != DIMENSIONS:
                raise ValueError("Unexpected embedding dimension")
        except Exception as exc:
            raise SemanticUnavailable("Local semantic model could not be loaded. Check installation and provisioned weights.") from exc
        _MODEL, _MODEL_PATH = (tokenizer, model), directory
        return _MODEL


def embed_texts(texts: Sequence[str]) -> EmbeddingBatch:
    """Encode with the same query prefix on both sides (symmetric similarity).

    The attention-mask mean-pooling and L2 normalization follow the E5 model card.
    Long inputs are explicitly reported as truncated; they are not used as exact
    translation or factual-equivalence evidence.
    """
    if not texts:
        return EmbeddingBatch([])
    if len(texts) > 100 or any(len(text) > 10000 for text in texts):
        raise SemanticUnavailable("Semantic input exceeds the bounded batch size.")
    tokenizer, model = _load_model()
    truncated: set[int] = set()
    vectors: list[list[float]] = []
    try:
        import torch
        # Bound concurrent CPU memory use; avoid unlimited queued inference calls.
        if not _INFERENCE_LOCK.acquire(timeout=2):
            raise SemanticUnavailable("Semantic engine is busy. Retry shortly.")
        try:
            with torch.inference_mode():
                for offset in range(0, len(texts), BATCH_SIZE):
                    inputs = ["query: " + text for text in texts[offset:offset + BATCH_SIZE]]
                    token_lengths = tokenizer(inputs, add_special_tokens=True, truncation=False)["input_ids"]
                    truncated.update(offset + i for i, ids in enumerate(token_lengths) if len(ids) > MAX_MODEL_TOKENS)
                    encoded = tokenizer(inputs, max_length=MAX_MODEL_TOKENS, truncation=True,
                                        padding=True, return_tensors="pt")
                    outputs = model(**encoded).last_hidden_state
                    mask = encoded["attention_mask"].unsqueeze(-1).to(outputs.dtype)
                    pooled = (outputs * mask).sum(dim=1) / mask.sum(dim=1).clamp(min=1)
                    normalized = torch.nn.functional.normalize(pooled, p=2, dim=1)
                    for row in normalized.tolist():
                        if len(row) != DIMENSIONS or not all(math.isfinite(value) for value in row):
                            raise ValueError("Invalid embedding output")
                        vectors.append(row)
        finally:
            _INFERENCE_LOCK.release()
    except SemanticUnavailable:
        raise
    except Exception as exc:
        raise SemanticUnavailable("Local semantic inference failed. No semantic score was generated.") from exc
    return EmbeddingBatch(vectors, frozenset(truncated))


def cosine_similarity(left: Sequence[float], right: Sequence[float]) -> float:
    if not left or len(left) != len(right):
        raise ValueError("Embedding vector dimensions do not match")
    dot = sum(a * b for a, b in zip(left, right))
    norms = math.sqrt(sum(a * a for a in left)) * math.sqrt(sum(b * b for b in right))
    if not norms or not math.isfinite(dot) or not math.isfinite(norms):
        raise ValueError("Invalid embedding vector")
    return min(1.0, max(-1.0, dot / norms))
