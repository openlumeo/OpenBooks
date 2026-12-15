"""Check folder-driver outcome drift and the model identities recorded in released receipts."""
from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from decimal import Decimal, InvalidOperation
from fractions import Fraction
from pathlib import Path

from openbooks.core.guard import DOC_EXT

OUTCOMES = {"released": "released", "refused": "refused", "error": "errors", "skipped": "skipped"}
MODEL_KEYS = ("weights_sha256", "calibration_sha256")
SUMMARY_MODEL_KEYS = ("models/roles_head.pt", "models/roles_calibration.json")
SHA256 = re.compile(r"[0-9a-f]{64}")


def valid_hash(value: object) -> bool:
    return isinstance(value, str) and SHA256.fullmatch(value) is not None


def model_identity(value: object, keys: tuple[str, str]) -> tuple[str, str]:
    if not isinstance(value, dict) or set(value) != set(keys) or not all(map(valid_hash, value.values())):
        raise ValueError("invalid model identity")
    return value[keys[0]], value[keys[1]]


def load_summary(path: Path) -> tuple[dict, Counter, Counter, set[tuple[str, str]]]:
    summary = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(summary, dict) or not isinstance(summary.get("files"), list):
        raise ValueError("summary must contain a files list")
    counts, cohort = Counter(), Counter()
    names, models = set(), set()
    for file in summary["files"]:
        if not isinstance(file, dict) or not isinstance(name := file.get("name"), str) or not name or name in names:
            raise ValueError("file names must be nonempty and unique")
        names.add(name)
        status = file.get("status")
        if status not in OUTCOMES:
            raise ValueError("invalid file status")
        counts[status] += 1
        digest = file.get("sha256_input")
        if not valid_hash(digest) and not (status == "error" and digest is None):
            raise ValueError("invalid input SHA-256")
        if status != "skipped":
            cohort[Path(name).suffix.lower(), digest] += 1
        if "model" in file:
            if status != "released":
                raise ValueError("only released files can report a model identity")
            models.add(model_identity(file["model"], MODEL_KEYS))
    expected = {summary_key: counts[status] for status, summary_key in OUTCOMES.items()}
    expected["files_total"] = len(names)
    for key, count in expected.items():
        value = summary.get(key, 0 if key == "errors" else None)
        if type(value) is not int or value != count:
            raise ValueError(f"file entries disagree with {key}")
    refusals = summary.get("refusal_codes")
    if (not isinstance(refusals, dict) or any(not key or type(count) is not int or count <= 0
                                             for key, count in refusals.items())
            or sum(refusals.values()) != counts["refused"]):
        raise ValueError("refusal codes disagree with refused count")
    if "model_hashes" in summary:
        aggregate = model_identity(summary["model_hashes"], SUMMARY_MODEL_KEYS)
        if models and models != {aggregate}:
            raise ValueError("file identities disagree with summary model hashes")
    if not cohort:
        raise ValueError("no attempted files")
    mix = Counter({status: counts[status] for status in OUTCOMES if status != "skipped"})
    mix.update({f"refusal:{code}": count for code, count in refusals.items()})
    return summary, mix, cohort, models


def fraction_pp(value: str) -> Fraction:
    try:
        amount = Decimal(value)
    except InvalidOperation as error:
        raise argparse.ArgumentTypeError("expected a percentage-point limit between 0 and 100") from error
    if not amount.is_finite() or not 0 <= amount <= 100 or amount.as_tuple().exponent < -9:
        raise argparse.ArgumentTypeError("expected a limit between 0 and 100 with up to nine decimal places")
    return Fraction(amount)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("current", type=Path)
    parser.add_argument("--max-delta-pp", required=True, type=fraction_pp)
    parser.add_argument("--historical", action="store_true", help="compare different input cohorts over time")
    model = parser.add_mutually_exclusive_group(required=True)
    model.add_argument("--expected-model", nargs=2, metavar=("WEIGHTS_SHA256", "CALIBRATION_SHA256"))
    model.add_argument("--expect-no-model", action="store_true")
    args = parser.parse_args(argv)
    if args.expected_model and not all(map(valid_hash, args.expected_model)):
        parser.error("--expected-model requires two lowercase SHA-256 digests")
    try:
        _, baseline_mix, baseline_cohort, _ = load_summary(args.baseline)
        current, current_mix, current_cohort, current_models = load_summary(args.current)
    except (OSError, TypeError, ValueError) as error:
        parser.error(str(error))

    failures = []
    if not args.historical and (baseline_cohort != current_cohort or any(digest is None for _, digest in current_cohort)):
        failures.append("input cohorts are unequal or lack SHA-256 evidence")
    if args.expected_model:
        if current_models != {tuple(args.expected_model)}:
            failures.append("current released receipts do not report exactly the expected model identity")
        if any(file["status"] == "released" and Path(file["name"]).suffix.lower() in DOC_EXT and "model" not in file
               for file in current["files"]):
            failures.append("current released documents are missing model identities")
    elif current_models or "model_hashes" in current:
        failures.append("current summary reports a model identity")

    baseline_n, current_n = sum(baseline_cohort.values()), sum(current_cohort.values())
    delta = {}
    for outcome in sorted(baseline_mix.keys() | current_mix.keys()):
        change = 100 * (Fraction(current_mix[outcome], current_n) - Fraction(baseline_mix[outcome], baseline_n))
        delta[outcome] = float(change)
        if abs(change) > args.max_delta_pp:
            failures.append(f"{outcome} changed by {float(change):+.6g} percentage points")
    print(json.dumps({"ok": not failures, "cohort_mode": "historical" if args.historical else "matched",
                      "baseline_attempted": baseline_n, "current_attempted": current_n,
                      "delta_pp": delta, "failures": failures}, indent=2))
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(main())
