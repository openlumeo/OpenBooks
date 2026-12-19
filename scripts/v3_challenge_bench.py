"""Compare retry-disabled and full v3 on identical, hash-pinned raster inputs."""

import hashlib
import json
import time
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from importlib.resources import files

import jsonschema
from v3_benchmark import evaluate
from v3_challenge import MANIFEST, ROOT, ATTACKS, base


def read(name, ext, digest):
    data = (ROOT / (name + ext)).read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("fixture drift: " + name + ext)
    return data


def validate(roster):
    if len(roster) != 50 or len({v[".pdf"] for v in roster.values()}) != 50:
        raise ValueError("invalid roster")
    if {n for n, r in roster.items() if r["group"] == "adversarial"} != set(ATTACKS):
        raise ValueError("integrity roster")
    for i in range(101, 121):
        clean = roster[f"pair-{i}-clean"]
        other = roster[f"pair-{i}-degraded"]
        if clean[".json"] != other[".json"] or clean["layout"] != other["layout"]:
            raise ValueError("pair drift")
    for n, item in roster.items():
        for ext in [".pdf", ".json"]:
            read(n, ext, item[ext])


def run(job):
    import cv2
    from openbooks.perception.document import verify_pdf

    name, digest = job
    cv2.setNumThreads(1)
    data = read(name, ".pdf", digest)
    results = {}
    for mode in ("first", "loop"):
        start = time.perf_counter()
        answer = verify_pdf(data, enabled=True, retries=mode == "loop")
        results[mode] = (time.perf_counter() - start, answer)
        if answer["document_hash"] != digest:
            raise ValueError("wrong source")
    return name, results


def classify(score, adversarial):
    if score["status"] == "verified":
        return "wrong" if adversarial or not score["exact"] else "exact"
    if (
        score["code"] in {"EXTRACTION_ERROR", "DISABLED", "RETRY_UNAVAILABLE"}
        or score["retry_code"] == "RETRY_UNAVAILABLE"
    ):
        return "error"
    return "refused"


def summarize(rows):
    summary = {"documents": len(rows)}
    for mode in ("first", "loop"):
        results = [row[mode] for row in rows]
        counts = Counter(r["decision"] for r in results)
        releases = counts["exact"] + counts["wrong"]
        summary[mode] = dict(
            safe=counts["exact"],
            wrong=counts["wrong"],
            refused=counts["refused"],
            errors=counts["error"],
            wrong_per_release=counts["wrong"] / releases if releases else None,
            retry_documents=sum(r["retries"] for r in results),
            blind_reads=sum(r["rereads"] for r in results),
            codes=dict(Counter(r["code"] for r in results if r["code"])),
        )
    summary["recovered"] = sum(
        r["first"]["decision"] == "refused" and r["loop"]["decision"] == "exact"
        for r in rows
    )
    summary["lost"] = sum(
        r["first"]["decision"] == "exact" and r["loop"]["decision"] != "exact"
        for r in rows
    )
    return summary


def main():
    roster = json.loads(MANIFEST.read_text())
    validate(roster)
    with ProcessPoolExecutor(max_workers=3) as pool:
        outputs = list(pool.map(run, [(n, r[".pdf"]) for n, r in roster.items()]))
    validator = jsonschema.Draft202012Validator(
        json.loads(
            files("openbooks.perception")
            .joinpath("statement.v3.schema.json")
            .read_text()
        )
    )
    observations = []
    for name, results in outputs:
        meta = roster[name]
        truth = json.loads(read(name, ".json", meta[".json"]))
        base.reconcile(truth)
        group = meta["group"]
        if group != "adversarial":
            group = (
                "known-" if meta["layout"].startswith("known-") else "unseen-"
            ) + group
        row = dict(
            name=name, group=group, layout=meta["layout"], profile=meta["profile"]
        )
        for mode, (seconds, result) in results.items():
            validator.validate(result)
            score = evaluate(name, seconds, result, truth)
            score["decision"] = classify(score, group == "adversarial")
            row[mode] = score
        observations.append(row)
    summary = {
        g: summarize([r for r in observations if r["group"] == g])
        for g in sorted({r["group"] for r in observations})
    }
    print(json.dumps(dict(summary=summary, observations=observations), indent=2))
    if any(g["loop"]["wrong"] or g["loop"]["errors"] for g in summary.values()):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
