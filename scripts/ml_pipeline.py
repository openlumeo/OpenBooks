from __future__ import annotations

import argparse
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

from openbooks.core.guard import MAX_BYTES
from openbooks.core.output import write_atomic
from openbooks.core.params import Params
from openbooks.core.process import dumps, process

REPO_ROOT = Path(__file__).resolve().parent.parent
MODEL_FILES = ("models/roles_head.pt", "models/roles_calibration.json")
SUPPORTED_SUFFIXES = frozenset({".pdf", ".csv", ".xlsx"})
DATE_ORDERS = {"day-first": "dmy", "month-first": "mdy"}
HASH_CHUNK_BYTES = 1 << 20
ENGINE_RELEASED = "ok"
RELEASED = "released"
REFUSED = "refused"
SKIPPED = "skipped"
USAGE_ERROR = 2


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(HASH_CHUNK_BYTES):
            digest.update(chunk)
    return digest.hexdigest()


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="ml_pipeline", description="Run the openbooks pipeline over every supported file in a folder.")
    parser.add_argument("input_dir", type=Path)
    parser.add_argument("--out", type=Path, default=Path("out"), help="folder for receipts and run_summary.json")
    parser.add_argument("--model", action="store_true", help="typed-head cross-check on PDFs/scans (needs the model assets)")
    parser.add_argument("--date-order", choices=tuple(DATE_ORDERS), help="day/month order of numeric dates; inferred from the file when omitted")
    return parser.parse_args(argv)


def model_hashes() -> dict[str, str]:
    return {name: sha256_of(REPO_ROOT / name) for name in MODEL_FILES}


def entry_for(path: Path, status: str) -> dict[str, str]:
    return {"name": path.name, "sha256_input": sha256_of(path), "status": status}


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if not args.input_dir.is_dir():
        print(f"ml_pipeline: not a folder: {args.input_dir}", file=sys.stderr)
        return USAGE_ERROR
    summary_hashes = model_hashes() if args.model else None
    args.out.mkdir(parents=True, exist_ok=True)
    params = Params(model=args.model, date_order=DATE_ORDERS.get(args.date_order))

    entries: list[dict[str, str]] = []
    refusal_codes: Counter[str] = Counter()
    for path in sorted(p for p in args.input_dir.iterdir() if p.is_file()):
        if path.suffix.lower() not in SUPPORTED_SUFFIXES:
            entries.append(entry_for(path, SKIPPED))
            continue
        doc = process(path, params, strict=True, max_bytes=MAX_BYTES)
        write_atomic(args.out / f"{path.stem}.receipt.json", dumps(doc))
        if doc["status"] == ENGINE_RELEASED:
            entries.append(entry_for(path, RELEASED))
        else:
            refusal_codes[doc["error"]["code"]] += 1
            entries.append(entry_for(path, REFUSED))

    summary: dict[str, object] = {
        "files_total": len(entries),
        "released": sum(e["status"] == RELEASED for e in entries),
        "refused": sum(e["status"] == REFUSED for e in entries),
        "skipped": sum(e["status"] == SKIPPED for e in entries),
        "refusal_codes": dict(refusal_codes),
        "files": entries,
    }
    if summary_hashes is not None:
        summary["model_hashes"] = summary_hashes
    write_atomic(args.out / "run_summary.json", json.dumps(summary, indent=2, sort_keys=True) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
