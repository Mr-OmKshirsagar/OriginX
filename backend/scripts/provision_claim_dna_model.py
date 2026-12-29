"""Download only the pinned E5 configuration/tokenizer and safe tensor weights.

Run explicitly at setup time, never from an analysis endpoint.
"""
import argparse
import json
from pathlib import Path
from huggingface_hub import snapshot_download

MODEL_ID = "intfloat/multilingual-e5-small"
MODEL_REVISION = "614241f622f53c4eeff9890bdc4f31cfecc418b3"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    directory = args.output.expanduser().resolve()
    directory.mkdir(parents=True, exist_ok=True)
    snapshot_download(
        repo_id=MODEL_ID, revision=MODEL_REVISION, local_dir=directory,
        allow_patterns=["config.json", "model.safetensors", "tokenizer.json",
                        "tokenizer_config.json", "special_tokens_map.json",
                        "sentencepiece.bpe.model", "README.md"],
        max_workers=2,
    )
    if not (directory / "model.safetensors").is_file() or not (directory / "config.json").is_file():
        raise RuntimeError("The required safe model files were not downloaded.")
    (directory / "originx-model.json").write_text(
        json.dumps({"model": MODEL_ID, "revision": MODEL_REVISION}, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Model provisioned: {directory}")
    print(f"Set CLAIM_DNA_MODEL_DIR={directory}")


if __name__ == "__main__":
    main()
