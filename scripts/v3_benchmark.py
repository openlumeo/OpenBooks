"""Run isolated PDF extraction before reading any transaction labels."""

import argparse
import hashlib
import json
from importlib.resources import files

import jsonschema
import v3_positive as positive
import math
import time
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime
from decimal import Decimal

from v3_eval import MANIFEST, ROOT, snapshot


def extract(job):
    root, name, digest = job
    import cv2

    from openbooks.perception.document import verify_pdf

    cv2.setNumThreads(1)
    source = (root / name).with_suffix(".pdf").read_bytes()
    start = time.perf_counter()
    result = verify_pdf(source, enabled=True)
    if result["document_hash"] != digest:
        raise ValueError("extracted source hash mismatch")
    secs = time.perf_counter() - start
    return name, secs, result


def minor(value):
    amount = Decimal(str(value)) * 100
    if amount != amount.to_integral_value():
        raise ValueError("unsupported scale")
    return str(int(amount))


def expected(name):
    truth = json.loads(
        (ROOT / name).with_suffix(".json").read_text(), parse_float=Decimal
    )
    rows = []
    for t in truth["transactions"]:
        raw = t["date"][:10]
        date = (
            datetime.strptime(raw, "%Y-%m-%d" if "-" in raw else "%d/%m/%Y")
            .date()
            .isoformat()
        )
        if t["failed"]:
            direction = "failed"
            delta = None
        else:
            credit = t.get("cr_dr") == "CR" if "cr_dr" in t else t["credit"] is not None
            direction = "credit" if credit else "debit"
            amount = t.get("transaction_amount", t.get(direction))
            delta = minor(amount if credit else -amount)
        rows.append(
            dict(
                date=date,
                direction=direction,
                delta_minor=delta,
                balance_minor=minor(t.get("balance", t.get("available_balance"))),
            )
        )
    return dict(
        currency=truth["currency"],
        opening_minor=minor(truth["opening_balance"]),
        closing_minor=minor(truth["closing_balance"]),
        rows=rows,
    )


def audit(truth):
    previous = int(truth["opening_minor"])
    total = previous
    conflicts = []
    for n, row in enumerate(truth["rows"], 1):
        delta = int(row["delta_minor"] or 0)
        total += delta
        if previous + delta != int(row["balance_minor"]):
            conflicts.append(n)
        previous = int(row["balance_minor"])
    return dict(
        conflict_rows=conflicts,
        closing_minus_net_minor=int(truth["closing_minor"]) - total,
    )


def compare_evidence(truth, result):
    # Independent diagnostic on refused as well as verified results. No feedback to extraction.
    from openbooks.perception.scan import number

    cells = result.get("evidence", [])

    def value(c):
        try:
            return str(number(c["raw"]))
        except (ValueError, OverflowError):
            return None

    anchors = len(cells) >= 2 and [value(cells[0]), value(cells[1])] == [
        truth["opening_minor"],
        truth["closing_minor"],
    ]
    matching = 0
    for n, expected_row in enumerate(truth["rows"]):
        group = cells[2 + n * 4 : 6 + n * 4]
        if len(group) != 4:
            break
        date, left, right, balance = group
        try:
            when = (
                datetime.strptime(
                    date["raw"], "%d-%m-%Y" if result["layout"] == 1 else "%d/%m/%Y"
                )
                .date()
                .isoformat()
            )
        except ValueError:
            continue
        if result["layout"] == 1:
            if left["raw"] and right["raw"]:
                continue
            is_debit = bool(left["raw"])
            amount = left if is_debit else right
        else:
            is_debit = left["raw"] == "DR"
            amount = right
        direction = "debit" if is_debit else "credit"
        if not amount["raw"] and right.get("failed_marker", 0) >= 0.75:
            direction = "failed"
            delta = None
        else:
            raw = value(amount)
            if not raw or int(raw) <= 0:
                continue
            delta = str(-int(raw)) if is_debit else raw
        matching += (
            dict(
                date=when,
                direction=direction,
                delta_minor=delta,
                balance_minor=value(balance),
            )
            == expected_row
        )
    return dict(
        matching_rows=matching,
        extracted_rows=max(0, (len(cells) - 2) // 4),
        anchors_exact=anchors,
        projection_exact=anchors
        and matching == len(truth["rows"])
        and len(cells) == 4 * matching + 2,
    )


def evaluate(name, secs, result, truth):
    info = dict(
        name=name,
        document_hash=result["document_hash"],
        pages=result.get("pages"),
        seconds=secs,
        status=result["status"],
        code=result.get("code"),
        retries=result["retry_count"],
        truth_rows=len(truth["rows"]),
        affected=result.get("affected", []),
    )
    info.update(
        audit(truth),
        **compare_evidence(truth, result),
        retry_code=result.get("retry_code"),
        rereads=sum("reread" in c for c in result.get("evidence", [])),
    )
    if result["status"] == "verified":
        rows = [
            {k: r[k] for k in ("date", "direction", "delta_minor", "balance_minor")}
            for r in result["rows"]
        ]
        matching = sum(a == b for a, b in zip(rows, truth["rows"]))
        actual = {k: result[k] for k in ("currency", "opening_minor", "closing_minor")}
        info.update(
            exact=dict(actual, rows=rows) == truth,
            matching_rows=matching,
            returned_rows=len(rows),
        )
    return info


def positive_snapshot():
    return {
        name: {
            ext: hashlib.sha256(
                (positive.ROOT / name).with_suffix(ext).read_bytes()
            ).hexdigest()
            for ext in (".pdf", ".json")
        }
        for name in positive.IDS
    }


def gate(positive_set, observations):
    if len(observations) != 20 or len({r["name"] for r in observations}) != 20:
        return False
    if positive_set:
        releases = [r for r in observations if r["status"] == "verified"]
        return len(releases) >= 16 and all(r["exact"] for r in releases)
    return all(
        r["status"] == "refused"
        and r["code"] in {"BALANCE_MISMATCH", "AMBIGUOUS_VALUE"}
        and r["closing_minus_net_minor"]
        and r["retries"]
        for r in observations
    )


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("--cohort", choices=("positive", "refusal"), default="refusal")
    cohort = cli.parse_args().cohort
    pos = cohort == "positive"
    root, manifest, check = (
        (positive.ROOT, positive.MANIFEST, positive_snapshot)
        if pos
        else (ROOT, MANIFEST, snapshot)
    )
    roster = json.loads(manifest.read_text())
    if check() != roster:
        raise ValueError("holdout drift")
    with ProcessPoolExecutor(max_workers=3) as pool:
        results = list(
            pool.map(
                extract, [(root, name, entry[".pdf"]) for name, entry in roster.items()]
            )
        )
    if check() != roster:
        raise ValueError("holdout drift")
    validator = jsonschema.Draft202012Validator(
        json.loads(
            files("openbooks.perception")
            .joinpath("statement.v3.schema.json")
            .read_text()
        )
    )
    observations = []
    for name, seconds, result in results:
        validator.validate(result)
        if pos:
            truth = json.loads((root / name).with_suffix(".json").read_bytes())
            positive.reconcile(truth)
        else:
            truth = expected(name)
        observations.append(evaluate(name, seconds, result, truth))
    passed = gate(pos, observations)
    released = [r for r in observations if r["status"] == "verified"]
    wrong = sum(not r["exact"] for r in released)
    times = sorted(r["seconds"] for r in observations)
    print(
        json.dumps(
            dict(
                cohort=cohort,
                passed=passed,
                population="generated synthetic controls"
                if pos
                else "fixed synthetic refusal fixtures",
                scoring="ordered posting dates, signed amounts, failed markers, balances and INR anchors",
                exact_projections=sum(r["projection_exact"] for r in observations),
                exact_rows=sum(r["matching_rows"] for r in observations),
                total_rows=sum(r["truth_rows"] for r in observations),
                inconsistent_documents=sum(
                    bool(r["closing_minus_net_minor"]) for r in observations
                ),
                conflicting_transitions=sum(
                    len(r["conflict_rows"]) for r in observations
                ),
                documents=len(times),
                releases=len(released),
                wrong=wrong,
                false_release_rate=wrong / len(released) if released else None,
                p50=times[math.ceil(0.5 * len(times)) - 1],
                p95=times[math.ceil(0.95 * len(times)) - 1],
                observations=observations,
            ),
            indent=2,
        )
    )
    if not passed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
