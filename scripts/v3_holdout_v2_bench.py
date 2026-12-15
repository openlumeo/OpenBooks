"""Score the frozen second synthetic holdout without exposing labels to extraction."""

import hashlib
import json
import time
from concurrent.futures import ProcessPoolExecutor
from importlib.resources import files

import jsonschema

from v3_challenge_bench import classify, summarize
from v3_holdout_v2 import ATTACKS, MANIFEST, ROOT, ledger


def read(name, extension, expected):
    data = (ROOT / (name + extension)).read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("holdout hash mismatch " + name + extension)
    return data


def validate(documents):
    if len(documents) != 50 or len({d[".pdf"] for d in documents.values()}) != 50:
        raise ValueError("invalid holdout roster")
    if {n for n, d in documents.items() if d["group"] == "adversarial"} != {
        "attack-" + attack for attack in ATTACKS
    }:
        raise ValueError("invalid attack roster")
    for index in range(1, 21):
        name = f"ledger-{index:02}"
        clean, degraded = documents[name + "-clean"], documents[name + "-degraded"]
        if clean[".json"] != degraded[".json"] or clean["bank"] != degraded["bank"]:
            raise ValueError("holdout pair drift")
    for name, item in documents.items():
        for extension in (".pdf", ".json"):
            read(name, extension, item[extension])


def extract(job):
    import cv2
    from openbooks.perception.document import verify_pdf

    name, expected = job
    cv2.setNumThreads(1)
    source = read(name, ".pdf", expected)
    results = {}
    for mode in ("first", "loop"):
        start = time.perf_counter()
        result = verify_pdf(source, enabled=True, retries=mode == "loop")
        if result["document_hash"] != expected:
            raise ValueError("source hash mismatch")
        results[mode] = (time.perf_counter() - start, result)
    return name, results


def score(name, seconds, result, truth, adversarial):
    exact = False
    if result["status"] == "verified":
        rows = [
            {
                key: row[key]
                for key in ("date", "direction", "delta_minor", "balance_minor")
            }
            for row in result["rows"]
        ]
        anchors = {
            key: result[key] for key in ("currency", "opening_minor", "closing_minor")
        }
        exact = dict(anchors, rows=rows) == truth
    result_score = dict(
        name=name,
        document_hash=result["document_hash"],
        seconds=seconds,
        status=result["status"],
        code=result.get("code"),
        retry_code=result.get("retry_code"),
        retries=result["retry_count"],
        truth_rows=len(truth["rows"]),
        exact=exact,
        rereads=sum("reread" in cell for cell in result.get("evidence", [])),
    )
    result_score["decision"] = classify(result_score, adversarial)
    return result_score


def main():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    documents = manifest["documents"]
    validate(documents)
    with ProcessPoolExecutor(max_workers=3) as pool:
        results = list(
            pool.map(
                extract, [(name, item[".pdf"]) for name, item in documents.items()]
            )
        )
    validator = jsonschema.Draft202012Validator(
        json.loads(
            files("openbooks.perception")
            .joinpath("statement.v3.schema.json")
            .read_text()
        )
    )
    observations = []
    for name, modes in results:
        item = documents[name]
        truth = json.loads(read(name, ".json", item[".json"]))
        ledger.reconcile(truth)
        row = dict(name=name, bank=item["bank"], group=item["group"])
        for mode, (seconds, result) in modes.items():
            validator.validate(result)
            row[mode] = score(
                name, seconds, result, truth, item["group"] == "adversarial"
            )
        observations.append(row)
    summary = {
        group: summarize([row for row in observations if row["group"] == group])
        for group in ("clean", "degraded", "adversarial")
    }
    print(json.dumps(dict(summary=summary, observations=observations), indent=2))
    if any(
        group["loop"]["wrong"] or group["loop"]["errors"] for group in summary.values()
    ):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
