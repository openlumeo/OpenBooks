#!/usr/bin/env python3
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENV = dict(os.environ)
ENV["PYTHONPATH"] = os.pathsep.join([str(ROOT / "packages/py/openbooks/src"), str(ROOT / "packages/py/openbooks-lab/src")])
ENV["PYTHONDONTWRITEBYTECODE"] = "1"
PY = "packages/py/openbooks/tests"
MT940 = ROOT / "packages/py/openbooks/tests/fixtures/shared/mt940_balanced.sta"
GATES = "packages/py/openbooks/src/openbooks/core/gates.py"
REGISTRY = "packages/py/openbooks/src/openbooks/core/registry.py"
REFUSAL_CODES = "packages/py/openbooks/src/openbooks/core/refusal_codes.py"
REPORT = "packages/py/openbooks/src/openbooks/core/report.py"
FLOAT_FILES = ["packages/py/openbooks/src/openbooks/core/normalise.py", GATES, "packages/py/openbooks/src/openbooks/core/export.py"]
JS_CLI = "packages/js/cli"
ROOT_PACKAGE_JSONS = ["packages/js/cli/package.json", "packages/js/package.json"] + [f"packages/js/openbooks-{t}/package.json" for t in ("darwin-arm64", "darwin-x64", "linux-arm64", "linux-x64", "win32-x64")]
CARGO = ["packages/rust/openbooks-ml/Cargo.toml", "packages/rust/openbooks-verify/Cargo.toml"]
LICENSE_DOCS = ["README.md", "LICENSE.md", "docs/OPEN_SOURCE.md", "docs/PYTHONOPENBOOKSPACKAGES.md"]
DOC_FILES = sorted((ROOT / "web/content/docs").glob("*.mdx"))
FORMATS_DOC = ROOT / "web/content/docs/formats.mdx"


def pytest_run(ids):
    result = subprocess.run([sys.executable, "-m", "pytest", "-p", "no:cacheprovider", "-q", "--no-header", "-o", "addopts=", *ids],
                            cwd=ROOT, env=ENV, capture_output=True, text=True)
    lines = [line for line in result.stdout.splitlines() if line.strip()]
    summary = lines[-1] if lines else result.stderr.strip()[-200:]
    return result.returncode == 0, summary


def probe(code):
    result = subprocess.run([sys.executable, "-c", code], cwd=ROOT, env=ENV, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip().splitlines()[-1] if result.stderr.strip() else "probe failed")
    return json.loads(result.stdout.strip().splitlines()[-1])


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def engine_origin():
    info = probe("import json, openbooks, openbooks_lab; print(json.dumps({'ob': openbooks.__file__, 'lab': list(openbooks_lab.__path__)}))")
    inside = str(ROOT) in info["ob"] and bool(info["lab"]) and str(ROOT) in info["lab"][0]
    return inside, info


def claim_balance():
    ids = [f"{PY}/core/test_gates_edge.py::test_require_balance_accepts_passing_independent_evidence",
           f"{PY}/core/test_gates_edge.py::test_exact_decimal_arithmetic_has_no_float_drift",
           "tests/test_on_stage.py::test_balance_mismatch_stops_after_normalise",
           f"{PY}/statements/test_statement_variants.py::test_dropping_a_row_in_the_middle_is_caught_by_the_balance_chain",
           f"{PY}/core/test_batch5_release_coverage.py::test_ofx_batch_with_printed_opening_and_tampered_closing_is_refused_on_the_sum"]
    ok, summary = pytest_run(ids)
    rule = "opening + sum(txns) = closing" in read(GATES)
    verdict = "PASS" if ok and rule else "FAIL"
    return verdict, f"pytest: {summary}; gates.py sum rule present: {rule}"


def claim_unknown_layout():
    ids = [f"{PY}/core/test_registry.py::test_header_beyond_the_scan_window_is_unknown",
           f"{PY}/statements/test_bank_csv_signed.py::test_ambiguous_headers_are_refused_as_unknown_layout",
           f"{PY}/statements/test_xlsx_input.py::test_a_workbook_with_no_statement_sheet_is_unknown_layout",
           "tests/test_on_stage.py::test_unknown_layout_stops_before_detect_completes"]
    ok, summary = pytest_run(ids)
    raised = 'Refusal("UNKNOWN_LAYOUT"' in read(REGISTRY)
    coded = '"UNKNOWN_LAYOUT"' in read(REFUSAL_CODES)
    verdict = "PASS" if ok and raised and coded else "FAIL"
    return verdict, f"pytest: {summary}; registry.py raises UNKNOWN_LAYOUT: {raised}; typed code listed: {coded}"


def claim_page_row():
    ids = ["tests/test_schema.py::test_located_evidence_needs_page_and_bbox",
           "tests/test_pipeline.py::test_ok_output_has_evidence_and_decimal_strings",
           f"{PY}/statements/test_pdf_backend.py::test_a_text_pdf_statement_is_released_with_page_and_box_evidence"]
    ok, summary = pytest_run(ids)
    code = ("import json\n"
            "from openbooks.pipeline import Params, process\n"
            f"doc = process({str(MT940)!r}, Params())\n"
            "ev = doc.get('evidence', {})\n"
            "bare = sorted(k for k, v in ev.items() if v.get('page') is None and v.get('row') is None)\n"
            "print(json.dumps({'status': doc['status'], 'total': len(ev), 'bare': bare}))\n")
    probed = probe(code)
    verdict = "PASS" if ok and probed["status"] == "ok" and not probed["bare"] else "FAIL"
    first = probed["bare"][0] if probed["bare"] else "none"
    return verdict, (f"pytest: {summary}; MT940 release: {len(probed['bare'])} of {probed['total']} evidence entries have "
                     f"neither page nor row (e.g. {first})")


def claim_duplicates():
    ids = [f"{PY}/core/test_cli_inputs.py::test_report_lists_a_repeated_file_as_a_duplicate_once",
           "tests/test_pipeline.py::test_cli_dedupes_by_sha"]
    ok, summary = pytest_run(ids)
    flagged = "same bytes as an earlier file" in read(REPORT)
    verdict = "PASS" if ok and flagged else "FAIL"
    return verdict, f"pytest: {summary}; report.py flags byte-identical repeats: {flagged}"


def claim_decimal():
    ids = [f"{PY}/core/test_gates_edge.py::test_exact_decimal_arithmetic_has_no_float_drift",
           f"{PY}/core/test_decimal_exactness.py",
           f"{PY}/gateways/test_gateways.py::test_amounts_are_decimal_strings_never_floats",
           f"{PY}/statements/test_statement_variants.py::test_three_decimal_places_are_never_silently_rounded",
           "tests/test_normalise.py::test_extra_decimals_refuse_instead_of_rounding"]
    ok, summary = pytest_run(ids)
    floats = sum(read(f).count("float(") for f in FLOAT_FILES)
    verdict = "PASS" if ok and floats == 0 else "FAIL"
    return verdict, f"pytest: {summary}; float( calls in money files (normalise, gates, export): {floats}"


def claim_batch():
    preflight = f"{PY}/core/test_cli_inputs.py::test_one_bad_path_stops_the_whole_batch_before_anything_is_written"
    mixed = f"{PY}/core/test_cli_inputs.py::test_mixed_batch_writes_no_documents"
    ok_pre, sum_pre = pytest_run([preflight])
    ok_mix, sum_mix = pytest_run([mixed])
    verdict = "PASS" if ok_pre and ok_mix else "FAIL"
    return verdict, f"bad input path test: {sum_pre}; refusal+release batch test: {sum_mix}"


def claim_mcp():
    workspace = ROOT / "packages/js"
    env = {**ENV, "OPENBOOKS_PYTHON": sys.executable}
    commands = [
        ["node", "node_modules/typescript/bin/tsc", "-b"],
        ["node", "node_modules/vitest/vitest.mjs", "run", "cli/test/mcp/cli.test.ts", "-t", "stdio end to end", "--reporter=json"],
    ]
    for command in commands:
        try:
            result = subprocess.run(command, cwd=workspace, env=env, capture_output=True, text=True, timeout=180)
        except (OSError, subprocess.TimeoutExpired) as exc:
            return "FAIL", f"MCP {command[1]}: {exc}"
        if result.returncode:
            return "FAIL", f"MCP {command[1]} exited {result.returncode}: {(result.stderr or result.stdout)[-400:]}"
    try:
        report = json.loads(result.stdout)
        cases = [case for suite in report["testResults"] for case in suite["assertionResults"]
                 if "stdio end to end" in case["ancestorTitles"]]
        total = len(cases)
        passed = sum(case["status"] == "passed" for case in cases)
    except (ValueError, KeyError, TypeError):
        return "FAIL", "MCP smoke returned an invalid test report"
    return ("PASS" if passed == total and total >= 3 else "FAIL"), f"MCP CLI smoke: {passed}/{total} passed"


def claim_docs():
    engine = probe("import json\n"
                   "from openbooks.core.registry import KNOWN_LAYOUTS, KNOWN_SNIFFERS\n"
                   "print(json.dumps(sorted(s.id for s in [*KNOWN_LAYOUTS, *KNOWN_SNIFFERS])))\n")
    published = "\n".join(path.read_text(encoding="utf-8") for path in DOC_FILES)
    missing = [layout for layout in engine if layout not in published]
    documented = set(re.findall(r"`([a-z0-9_]+\.v1)`", FORMATS_DOC.read_text(encoding="utf-8")))
    docs_only = sorted(documented - set(engine))
    ok, summary = pytest_run([f"{PY}/core/test_cli_inputs.py::test_engine_info_lists_every_known_layout_and_the_contract"])
    verdict = "PASS" if ok and not missing else "FAIL"
    return verdict, (f"pytest: {summary}; engine layouts: {len(engine)}; missing from published web docs: "
                     f"{', '.join(missing) or 'none'}; docs-only ids: {', '.join(docs_only) or 'none'}")


def license_of_json(rel):
    data = json.loads(read(rel))
    return data.get("license")


def license_of_cargo(rel):
    match = re.search(r'(?m)^license\s*=\s*"([^"]+)"', read(rel))
    return match.group(1) if match else None


def claim_license():
    declared = {}
    for rel in ROOT_PACKAGE_JSONS:
        declared[rel] = license_of_json(rel)
    for rel in CARGO:
        declared[rel] = license_of_cargo(rel)
    spellings = {}
    for rel in LICENSE_DOCS:
        spellings[rel] = sorted(set(re.findall(r"Apache-2\.0|Apache License,? (?:Version )?2\.0", read(rel))))
    lab = re.search(r'(?m)^license\s*=\s*"([^"]+)"', read("packages/py/openbooks-lab/pyproject.toml"))
    missing = [rel for rel, value in declared.items() if value is None]
    wrong = [f"{rel}={value}" for rel, value in declared.items() if value is not None and value != "Apache-2.0"]
    no_id = [rel for rel, found in spellings.items() if not found]
    verdict = "PASS" if not missing and not wrong and not no_id else "FAIL"
    reason = (f"no license field: {', '.join(missing) or 'none'}; other value: {', '.join(wrong) or 'none'}; "
              f"docs without Apache identifier: {', '.join(no_id) or 'none'}; "
              f"packages/py/openbooks-lab/pyproject.toml={lab.group(1) if lab else None}")
    return verdict, reason


def main():
    inside, info = engine_origin()
    checks = [
        ("1", "balance check", claim_balance),
        ("2", "typed unknown-layout refusal", claim_unknown_layout),
        ("3", "page and row links", claim_page_row),
        ("4", "cross-file duplicates", claim_duplicates),
        ("5", "exact decimal math", claim_decimal),
        ("6", "all-or-nothing batch", claim_batch),
        ("7", "MCP server + smoke test", claim_mcp),
        ("8", "supported list in docs", claim_docs),
        ("9", "license identical", claim_license),
    ]
    rows = []
    for num, label, fn in checks:
        verdict, evidence = fn()
        rows.append((num, label, verdict, evidence))
    width = max(len(row[1]) for row in rows)
    print(f"engine from this checkout: {inside}  ({info['ob']})")
    print(f"{'no':<2} {'claim':<{width}}  {'verdict':<7} evidence")
    for num, label, verdict, evidence in rows:
        print(f"{num:<2} {label:<{width}}  {verdict:<7} {evidence}")
    failed = [row for row in rows if row[2] == "FAIL"]
    print(f"FAIL: {len(failed)}  GAP: {sum(1 for row in rows if row[2] == 'GAP')}  PASS: {sum(1 for row in rows if row[2] == 'PASS')}")
    return 1 if failed or not inside else 0


if __name__ == "__main__":
    sys.exit(main())
