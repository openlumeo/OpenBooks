import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

CSV_DIR = Path(__file__).resolve().parent
REPO = CSV_DIR.parents[2]
ORACLE_SRC = REPO / "packages" / "py" / "openbooks" / "src"
REPORT = REPO / "docs" / "evidence" / "native-engine" / "csv-parity.txt"
NOT_PORTED_EXIT = 5

for entry in (str(ORACLE_SRC), str(CSV_DIR)):
    if entry not in sys.path:
        sys.path.insert(0, entry)

from openbooks.core.process import process
from oracle_dump import params_from_flags, project


def binary_path():
    for rel in ("packages/rust/openbooks-verify/target/release/openbooks-verify.exe", "packages/rust/openbooks-verify/target/debug/openbooks-verify.exe"):
        candidate = REPO / rel
        if candidate.is_file():
            return candidate
    return None


def normalise(value):
    return json.loads(json.dumps(value, sort_keys=True, ensure_ascii=False))


def oracle_outcome(csv_path, flags):
    doc = process(csv_path, params_from_flags(flags))
    projection = normalise(project(doc))
    return {"status": doc["status"], "code": projection.get("code"), "projection": projection}


def project_rust(doc):
    if doc.get("status") == "ok":
        return {"status": "ok", "code": None, "data": doc.get("data"), "assertions": doc.get("assertions"),
                "verification": doc.get("verification"), "coverage": doc.get("coverage")}
    return {"status": doc.get("status"), "code": (doc.get("error") or {}).get("code")}


def rust_outcome(binary, csv_path, flags):
    proc = subprocess.run([str(binary), str(csv_path), *flags], capture_output=True, timeout=300)
    text = proc.stdout.decode("utf-8", errors="replace")
    try:
        doc = json.loads(text)
    except ValueError:
        detail = proc.stderr.decode("utf-8", errors="replace").strip()[:200]
        return {"kind": "ERROR", "status": None, "code": None, "projection": None,
                "detail": f"exit {proc.returncode}, stdout not JSON: {detail}"}
    status = doc.get("status")
    if proc.returncode == NOT_PORTED_EXIT or status == "not_ported":
        return {"kind": "NOT_PORTED", "status": "not_ported", "code": None, "projection": None, "detail": ""}
    if status is None:
        return {"kind": "ERROR", "status": None, "code": None, "projection": None, "detail": "no status key"}
    projection = normalise(project_rust(doc))
    return {"kind": "PROJECTED", "status": status, "code": projection.get("code"), "projection": projection,
            "detail": ""}


def first_diff(a, b, path="$"):
    if isinstance(a, dict) and isinstance(b, dict):
        for key in sorted(set(a) | set(b)):
            if key not in a:
                return f"{path}.{key} (missing in oracle)"
            if key not in b:
                return f"{path}.{key} (missing in rust)"
            found = first_diff(a[key], b[key], f"{path}.{key}")
            if found:
                return found
        return None
    if isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            return f"{path} (length {len(a)} vs {len(b)})"
        for i, (x, y) in enumerate(zip(a, b)):
            found = first_diff(x, y, f"{path}[{i}]")
            if found:
                return found
        return None
    if a != b or type(a) is not type(b):
        return f"{path} (oracle={json.dumps(a, ensure_ascii=False)[:120]} rust={json.dumps(b, ensure_ascii=False)[:120]})"
    return None


def compare_case(csv_path, flags, binary):
    oracle = oracle_outcome(csv_path, flags)
    if binary is None:
        return {"verdict": "NOT_BUILT", "oracle": oracle, "rust": None, "first_diff": None}
    rust = rust_outcome(binary, csv_path, flags)
    if rust["kind"] == "NOT_PORTED":
        return {"verdict": "NOT_PORTED", "oracle": oracle, "rust": rust, "first_diff": None}
    if rust["kind"] == "ERROR":
        return {"verdict": "ERROR", "oracle": oracle, "rust": rust, "first_diff": rust["detail"]}
    diff = first_diff(oracle["projection"], rust["projection"])
    return {"verdict": "MATCH" if diff is None else "MISMATCH", "oracle": oracle, "rust": rust, "first_diff": diff}


def load_cases():
    return json.loads((CSV_DIR / "cases.json").read_text(encoding="utf-8"))


def main():
    binary = binary_path()
    cases = load_cases()
    results = []
    for case in cases:
        outcome = compare_case(CSV_DIR / case["file"], case["flags"], binary)
        outcome.update({"id": case["id"], "file": case["file"], "flags": case["flags"],
                        "expected_status": case["expected_status"], "expected_code": case["expected_code"]})
        oracle_ok = outcome["oracle"]["status"] == case["expected_status"] and outcome["oracle"]["code"] == case["expected_code"]
        outcome["oracle_matches_expectation"] = oracle_ok
        results.append(outcome)
        label = outcome["verdict"]
        rust_text = "-" if outcome["rust"] is None else (outcome["rust"]["status"] or "-")
        if outcome["rust"] is not None and outcome["rust"].get("code"):
            rust_text += f"/{outcome['rust']['code']}"
        line = (f"{case['id']} {label:<11} {case['file']:<28} oracle={outcome['oracle']['status']}"
                f"/{outcome['oracle']['code'] or '-'} rust={rust_text}"
                f" expectation={'ok' if oracle_ok else 'DIFFERS'}")
        print(line)
        if outcome["first_diff"] and label in ("MISMATCH", "ERROR"):
            print(f"    first difference: {outcome['first_diff']}")
    if binary is None:
        print("NOT_BUILT: openbooks-verify.exe not found under target/release or target/debug; Rust side skipped")
    counts = {}
    for r in results:
        counts[r["verdict"]] = counts.get(r["verdict"], 0) + 1
    print("summary:", json.dumps(counts, sort_keys=True), f"total={len(results)}")
    write_report(results, binary, counts)


def write_report(results, binary, counts):
    lines = [
        "native-engine CSV parity report",
        f"generated: {datetime.now(timezone.utc).isoformat()}",
        f"binary: {binary if binary else 'NOT_BUILT'}",
        f"cases: {len(results)}",
        "counts: " + ", ".join(f"{k}={counts[k]}" for k in sorted(counts)),
        "",
    ]
    mismatches = [r for r in results if r["verdict"] in ("MISMATCH", "ERROR")]
    lines.append(f"mismatches: {len(mismatches)}")
    for r in mismatches:
        lines.append(f"  {r['id']} {r['file']}: {r['verdict']}; first differing key: {r['first_diff']}")
    lines.append("")
    lines.append("per case:")
    for r in results:
        rust = "-" if r["rust"] is None else f"{r['rust']['status']}/{r['rust']['code'] or '-'}"
        lines.append(f"  {r['id']} {r['verdict']} {r['file']} flags={' '.join(r['flags'])} "
                     f"oracle={r['oracle']['status']}/{r['oracle']['code'] or '-'} rust={rust} "
                     f"oracle_matches_expectation={r['oracle_matches_expectation']}")
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    print(f"report: {REPORT}")


if __name__ == "__main__":
    main()
