"""Measure uncached local file-to-serialized-receipt latency."""
from __future__ import annotations

import argparse
import json
import math
import platform
from collections import Counter
from pathlib import Path
from time import perf_counter_ns

from openbooks.core.params import Params
from openbooks.core.process import dumps, process


def measure(path: Path, params: Params) -> tuple[float, dict]:
    started = perf_counter_ns()
    receipt = process(path, params, strict=True)
    dumps(receipt)
    return (perf_counter_ns() - started) / 1_000_000, receipt


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="+", type=Path)
    parser.add_argument("--runs", type=int, default=20)
    parser.add_argument("--currency")
    parser.add_argument("--date-order", choices=("dmy", "mdy"))
    parser.add_argument("--model", action="store_true")
    parser.add_argument("--gate-native", action="store_true", help="Require release of every warm file via native PDF parsing")
    args = parser.parse_args()
    if args.runs < 1:
        parser.error("--runs must be positive")
    params = Params(currency=args.currency, date_order=args.date_order, model=args.model)

    first_ms, _ = measure(args.files[0], params)
    for path in args.files[1:]:
        measure(path, params)
    samples: list[float] = []
    outcomes: Counter[str] = Counter()
    for _ in range(args.runs):
        for path in args.files:
            elapsed, receipt = measure(path, params)
            samples.append(elapsed)
            if receipt["status"] == "ok":
                outcomes[receipt["file"]["method"]] += 1
            else:
                outcomes[receipt["error"]["code"]] += 1

    samples.sort()
    p50, p95, p99 = (samples[math.ceil(q * len(samples)) - 1] for q in (0.5, 0.95, 0.99))
    native = sum(outcomes[method] for method in ("pdf_text", "pdf_text+model"))
    passed = native == len(samples) and p50 <= 15 and samples[-1] <= 120
    print(json.dumps({
        "platform": platform.platform(),
        "python": platform.python_version(),
        "model_requested": args.model,
        "first_file_ms": first_ms,
        "warm_files": len(args.files),
        "warm_samples": len(samples),
        "warm_ms": {"p50": p50, "p95": p95, "p99": p99, "max": samples[-1]},
        "outcomes": dict(outcomes),
        "native_gate_passed": passed if args.gate_native else None,
    }, indent=2))
    return int(args.gate_native and not passed)


if __name__ == "__main__":
    raise SystemExit(main())
