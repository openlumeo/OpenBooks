"""Run the opt-in v3 verifier locally, without changing the v1 command."""

import argparse
import json
import os
from pathlib import Path

from ..core.params import Params


def verify_file(path, currency=None, date_order=None):
    if os.environ.get("OPENBOOKS_V3") != "1":
        return {"status": "refused", "code": "DISABLED"}
    if path.suffix.lower() == ".csv":
        from ..perception.native import verify_native

        return verify_native(path, Params(currency=currency, date_order=date_order))
    if path.suffix.lower() != ".pdf" or currency not in (None, "INR"):
        return {"status": "refused", "code": "UNSUPPORTED_INPUT"}
    from ..perception.document import verify_pdf
    from ..perception.pdf_guard import _MAX_BYTES

    with path.open("rb") as handle:
        return verify_pdf(handle.read(_MAX_BYTES + 1), enabled=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("file", type=Path)
    parser.add_argument("--currency")
    parser.add_argument("--date-order", choices=("dmy", "mdy"))
    args = parser.parse_args()
    try:
        result = verify_file(args.file, args.currency, args.date_order)
    except (ImportError, OSError):
        result = {"status": "refused", "code": "INPUT_OR_RUNTIME_UNAVAILABLE"}
    print(json.dumps(result, allow_nan=False))
    return 0 if result["status"] == "verified" else 1


if __name__ == "__main__":
    raise SystemExit(main())
