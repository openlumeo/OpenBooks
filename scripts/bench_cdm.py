"""Compare the local parser with optional ScaleDown fallback on synthetic PDFs only."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import platform
import statistics
import sys
import tempfile
from pathlib import Path
from time import perf_counter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "packages/py/openbooks/tests/statements"))
from pdfmaker import statement_pdf

from openbooks.core.params import Params
from openbooks.core.process import dumps, process
from openbooks.statements import cdm


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if not 1 <= args.runs <= 20:
        parser.error("--runs must be between 1 and 20 (live API calls incur usage)")
    if not os.environ.get("OPENROUTER_API_KEY"):
        parser.error("Export OPENROUTER_API_KEY first")
    rows = [("13/01/2026", "Salary", "", "500.00", "1500.00"),
            ("14/01/2026", "Rent", "200.00", "", "1300.00")]
    tampered = [rows[0], (*rows[1][:-1], "1300.01")]
    fixtures = {"recognized": statement_pdf(rows, closing="1300.00"),
                "headerless": statement_pdf(rows, header=False, closing="1300.00"),
                "tampered_headerless": statement_pdf(tampered, header=False, closing="1300.01")}
    results = []
    original = cdm.urlopen_transport
    calls = []

    def recorded(request):
        response = original(request)
        usage = {}
        exact_roles = False
        if response.status == 200:
            result = json.loads(response.body)
            usage = result.get("usage", {})
            try:
                roles = ({k: v["choice"] for k, v in result["answers"].items()} if "answers" in result else
                         json.loads(result["choices"][0]["message"]["tool_calls"][0]["function"]["arguments"]))
                exact_roles = roles == {"r0_t0": "credit", "r0_t1": "balance", "r1_t0": "debit", "r1_t1": "balance"}
            except (KeyError, IndexError, TypeError, ValueError):
                pass
        calls.append({"status": response.status, "usage": usage, "exact_roles": exact_roles})
        return response

    cdm.urlopen_transport = recorded
    previous = {k: os.environ.get(k) for k in ("OPENBOOKS_CDM", "OPENBOOKS_ALLOW_REMOTE_OCR")}
    try:
        os.environ["OPENBOOKS_ALLOW_REMOTE_OCR"] = "1"
        with tempfile.TemporaryDirectory() as folder:
            paths = {}
            for name, content in fixtures.items():
                path = Path(folder) / f"{name}.pdf"
                path.write_bytes(content)
                paths[name] = path
            os.environ.pop("OPENBOOKS_CDM", None)
            process(paths["recognized"], Params(ocr=False), strict=True)
            for backend in ("off", "classify", "toolcall"):
                if backend == "off":
                    os.environ.pop("OPENBOOKS_CDM", None)
                else:
                    os.environ["OPENBOOKS_CDM"] = backend
                for name, path in paths.items():
                    samples, outcomes, count = [], [], len(calls)
                    for _ in range(args.runs):
                        start = perf_counter()
                        try:
                            doc = process(path, Params(ocr=False), strict=True)
                            dumps(doc)
                            outcomes.append({"status": doc["status"], "code": doc.get("error", {}).get("code"),
                                             "message": doc.get("error", {}).get("message"),
                                             "exact_transactions": doc["status"] == "ok" and [
                                                 (t["date"], t["direction"], t["amount"]["amount"], t["balance_after"]["amount"])
                                                 for t in doc["data"]["transactions"]] == [
                                                     ("2026-01-13", "credit", "500.00", "1500.00"),
                                                     ("2026-01-14", "debit", "200.00", "1300.00")]})
                        except Exception as error:
                            outcomes.append({"status": "engine_fault", "error_type": type(error).__name__})
                        samples.append((perf_counter() - start) * 1000)
                    item = {"backend": backend, "fixture": name, "sha256": hashlib.sha256(fixtures[name]).hexdigest(),
                            "runs": args.runs, "p50_ms": statistics.median(samples), "max_ms": max(samples),
                            "samples_ms": samples, "outcomes": outcomes, "api_calls": calls[count:]}
                    results.append(item)
                    print(f"{backend}/{name}: p50={item['p50_ms']:.2f} ms; {outcomes[0]['status']}", flush=True)
    finally:
        cdm.urlopen_transport = original
        for k, v in previous.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps({"platform": platform.platform(), "python": platform.python_version(),
                                    "models": cdm.MODELS, "synthetic_only": True, "results": results}, indent=2) + "\n")


if __name__ == "__main__":
    main()
