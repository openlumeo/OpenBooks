"""Run from repository root. Frozen labels never enter the parser."""

import hashlib
import json
import sys
import time
from collections import Counter
from pathlib import Path

from openbooks.core import Params, process

ROOT = Path("data/raw/agami_indian_bank_statements/train")
OUT = Path("docs/evidence")
MANIFEST = OUT / "v3-holdout.json"


def snapshot():
    ids = json.loads((OUT / "ocr_compare_20_scans_2026-11-25.json").read_text())[
        "documents"
    ]
    if len(set(ids)) != 20 or len(ids) != 20:
        raise ValueError("invalid roster")
    return {
        i: {
            ext: hashlib.sha256((ROOT / i).with_suffix(ext).read_bytes()).hexdigest()
            for ext in [".pdf", ".json"]
        }
        for i in ids
    }


def main():
    files = snapshot()
    if sys.argv[1:] == ["--freeze"]:
        with MANIFEST.open("x") as f:
            print(json.dumps(files, indent=2), file=f)
        return
    if files != json.loads(MANIFEST.read_text()):
        raise ValueError("holdout drift")
    results = []
    for name in files:
        start = time.perf_counter()
        doc = process((ROOT / name).with_suffix(".pdf"), Params(ocr=False))
        elapsed = time.perf_counter() - start
        results.append(
            dict(
                name=name,
                seconds=elapsed,
                status=doc["status"],
                code=(doc.get("error") or {}).get("code"),
            )
        )
    times = sorted(r["seconds"] for r in results)
    print(
        json.dumps(
            dict(
                mode="v1-native",
                counts=Counter(r["status"] for r in results),
                p50_s=times[9],
                p95_s=times[18],
                results=results,
            ),
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
