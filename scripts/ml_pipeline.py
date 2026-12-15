from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path

from openbooks.core.errors import EngineFault
from openbooks.core.evidence import sha256_file
from openbooks.core.guard import DOC_EXT, MAX_BYTES
from openbooks.core.output import write_atomic
from openbooks.core.params import Params
from openbooks.core.process import dumps, process

SUPPORTED_SUFFIXES = frozenset(DOC_EXT | {".csv", ".xlsx"})
DATE_ORDERS = {"day-first": "dmy", "month-first": "mdy"}
ENGINE_RELEASED = "ok"
RELEASED = "released"
REFUSED = "refused"
SKIPPED = "skipped"
ERROR = "error"
USAGE_ERROR = 2
ENGINE_ERROR = 3
SUMMARY_NAME = "run_summary.json"
RECEIPT_SUFFIX = ".receipt.json"


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="ml_pipeline", description="Run the openbooks pipeline over every supported file in a folder.")
    parser.add_argument("input_dir", type=Path)
    parser.add_argument("--out", type=Path, default=Path("out"),
                        help="folder for receipts and run_summary.json (these names are reserved if also used as input)")
    parser.add_argument("--model", action="store_true", help="typed-head cross-check on PDFs/scans (needs the model assets)")
    parser.add_argument("--currency", help="three-letter currency code for statements that omit one")
    parser.add_argument("--date-order", choices=tuple(DATE_ORDERS), help="day/month order of numeric dates; inferred from the file when omitted")
    args = parser.parse_args(argv)
    if args.currency is not None:
        if not re.fullmatch(r"[A-Za-z]{3}", args.currency.strip()):
            parser.error("--currency must be a three-letter code like INR")
        args.currency = args.currency.strip().upper()
    return args


def receipt_name(path: Path, name_counts: Counter[str]) -> str:
    # Leave room for the receipt suffix and the atomic writer's temporary filename.
    name_bytes = path.name.encode("utf-8", errors="surrogatepass")
    if name_counts[path.name.casefold()] > 1 or len(name_bytes) > 220:
        return f"receipt-{hashlib.sha256(name_bytes).hexdigest()}{RECEIPT_SUFFIX}"
    return path.name + RECEIPT_SUFFIX


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if not args.input_dir.is_dir():
        print(f"ml_pipeline: not a folder: {args.input_dir}", file=sys.stderr)
        return USAGE_ERROR
    try:
        args.out.mkdir(parents=True, exist_ok=True)
        in_place = args.input_dir.resolve() == args.out.resolve()
        files = sorted(path for path in args.input_dir.iterdir() if path.is_file()
                       and not (in_place and (path.name.casefold() == SUMMARY_NAME
                                             or path.name.casefold().endswith(RECEIPT_SUFFIX))))
    except OSError as error:
        print(f"ml_pipeline: {type(error).__name__}: {error}", file=sys.stderr)
        return ENGINE_ERROR
    params = Params(currency=args.currency, model=args.model, date_order=DATE_ORDERS.get(args.date_order))

    entries: list[dict] = []
    refusal_codes: Counter[str] = Counter()
    models: set[tuple[str, str]] = set()
    name_counts = Counter(path.name.casefold() for path in files)
    for path in files:
        entry = {"name": path.name}
        entries.append(entry)
        try:
            if path.suffix.lower() not in SUPPORTED_SUFFIXES:
                entry.update(sha256_input=sha256_file(path), status=SKIPPED)
                continue
            doc = process(path, params, strict=True, max_bytes=MAX_BYTES)
            name = receipt_name(path, name_counts)
            write_atomic(args.out / name, dumps(doc))
        except (EngineFault, OSError, MemoryError) as error:
            entry.update(status=ERROR, engine_error=type(error).__name__)
            print(f"ml_pipeline: {path.name}: {type(error).__name__}: {error}", file=sys.stderr)
            continue
        entry["receipt"] = name
        if doc["status"] == ENGINE_RELEASED:
            entry.update(sha256_input=doc["file"]["sha256"], status=RELEASED)
            if model := doc["file"].get("model"):
                entry["model"] = model
                models.add((model["weights_sha256"], model["calibration_sha256"]))
        else:
            refusal_codes[doc["error"]["code"]] += 1
            entry.update(sha256_input=doc["error"]["file_sha256"], status=REFUSED)

    counts = Counter(entry["status"] for entry in entries)
    summary: dict[str, object] = {
        "files_total": len(entries),
        "released": counts[RELEASED],
        "refused": counts[REFUSED],
        "skipped": counts[SKIPPED],
        "errors": counts[ERROR],
        "refusal_codes": dict(refusal_codes),
        "files": entries,
    }
    if len(models) == 1:
        weights, calibration = next(iter(models))
        summary["model_hashes"] = {"models/roles_head.pt": weights, "models/roles_calibration.json": calibration}
    try:
        write_atomic(args.out / SUMMARY_NAME, json.dumps(summary, indent=2, sort_keys=True) + "\n")
    except OSError as error:
        print(f"ml_pipeline: {type(error).__name__}: {error}", file=sys.stderr)
        return ENGINE_ERROR
    return ENGINE_ERROR if counts[ERROR] else 0


if __name__ == "__main__":
    sys.exit(main())
