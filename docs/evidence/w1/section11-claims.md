# Section 11 marketing claims: evidence

Date: 2026-12-20. Branch: ship/w1-p0-core. HEAD: 79c9047. Runner: `python scripts/verify_section11.py` (about 70 s; exits 1 while any FAIL stands).

Result at time of run: 4 PASS, 4 FAIL, 1 GAP. Exit code 1.

## Source of the claims

"Open Books Marketing Brain.md" was not found. `Glob *Marketing*Brain*.md` under C:\Desktop\Lumeo returned no files. C:\Users\sohom\OneDrive\Desktop\Lumeo does not exist. A grep of the repo `docs/` tree for "marketing brain" and "Section 11" returned nothing. A whole-tree `find` for `*brain*` was moved to background and its result was not read. The nine claims below are the verbatim text from the brief.

## Environment

- A bare `python` resolves `openbooks` and `openbooks_lab` to the sibling checkout C:\Desktop\Lumeo\openbooks (editable install). The script puts this checkout's `packages/py/openbooks/src` and `packages/py/openbooks-lab/src` first on PYTHONPATH and prints `engine from this checkout: True` after checking module origins.
- Python 3.13.5, pytest 8.4.2. Node v22.19.0 and npm 11.4.2 are installed, but `packages/js/cli` has no `node_modules/` and no `dist/`.
- Test runs used `PYTHONDONTWRITEBYTECODE=1` and `-p no:cacheprovider`. One early bare `python -c "import openbooks"` ran without the flag and may have written bytecode into the sibling checkout.

## Results

| # | Claim (short) | Verdict | Evidence |
|---|---|---|---|
| 1 | Opening + transactions = closing enforced | PASS | gates.py:57-70, :130; 5 focused tests pass |
| 2 | Unknown layouts refused, typed, never guessed | PASS | registry.py:164-175; refusal_codes.py:6; 9 focused tests pass |
| 3 | Every figure links to its page and row | FAIL | MT940 release: 6 of 6 evidence entries have neither page nor row |
| 4 | Cross-file duplicates flagged | PASS | report.py:32 (byte-identical scope); 2 tests pass |
| 5 | Exact decimal math, zero float rounding | PASS | 12 focused tests pass; 0 `float(` in normalise, gates, export |
| 6 | All-or-nothing batch processing | FAIL | cli.py:99-114 writes each file; test asserts refused and released outputs both written |
| 7 | MCP server live and smoke-tested | GAP | smoke tests exist; not run (no node_modules or dist; needs npm and network) |
| 8 | Supported list accurate and in docs | FAIL | `bank_csv_signed.v1` in code (registry.py:106-107) but absent from web docs |
| 9 | License identical across README, package.json, Cargo.toml, docs | FAIL | Cargo.toml and several package.json files have no license field |

## Claim 1: balance check. PASS

- Rule: `packages/py/openbooks/src/openbooks/core/gates.py:130` adds `opening + sum(txns) = closing` per statement (`_statement_rules`, gates.py:122).
- Refusal: `gates.py:57-70` (`require_balance`) raises `BALANCE_MISMATCH` on any failed assertion, and when independent coverage is missing.
- Caveat: a caller-supplied or derived opening is checked but is not independent evidence (gates.py:23-24, :49-53). My probe on a CSV with a caller opening was refused with "insufficient independent evidence". A release needs a statement that prints its opening.
- Tests (pass): `packages/py/openbooks/tests/core/test_gates_edge.py::test_require_balance_accepts_passing_independent_evidence`, `...::test_exact_decimal_arithmetic_has_no_float_drift`, `tests/test_on_stage.py::test_balance_mismatch_stops_after_normalise`, `packages/py/openbooks/tests/statements/test_statement_variants.py::test_dropping_a_row_in_the_middle_is_caught_by_the_balance_chain`, `packages/py/openbooks/tests/core/test_batch5_release_coverage.py::test_ofx_batch_with_printed_opening_and_tampered_closing_is_refused_on_the_sum`.

## Claim 2: unknown layouts. PASS

- `packages/py/openbooks/src/openbooks/core/registry.py:175` raises `Refusal("UNKNOWN_LAYOUT", "no known layout matches this file")`. The `detect` docstring at :163 says unknown layouts are refused, never guessed.
- Typed code: `core/refusal_codes.py:6`. Other raise sites: `core/frontends/xlsx.py:334,337`, `statements/parsers.py:98`, `statements/pdf_front.py:492`.
- Tests (pass): `packages/py/openbooks/tests/core/test_registry.py::test_header_beyond_the_scan_window_is_unknown`, `packages/py/openbooks/tests/statements/test_bank_csv_signed.py::test_ambiguous_headers_are_refused_as_unknown_layout`, `packages/py/openbooks/tests/statements/test_xlsx_input.py::test_a_workbook_with_no_statement_sheet_is_unknown_layout`, `tests/test_on_stage.py::test_unknown_layout_stops_before_detect_completes`.

## Claim 3: page and row links. FAIL

- Model: `packages/py/openbooks/src/openbooks/core/evidence.py:7-10` stores `page`, `bbox`, `row`, `raw_text`, `method` per figure.
- MT940 (`packages/py/openbooks/tests/fixtures/shared/mt940_balanced.sta`, released with status ok): all 6 entries have `page=None`, `row=None`, `bbox=None`. Only `raw_text` links them, for example `batch-1.opening` to `C260101INR1000,00`. The script reports this.
- Golden bank CSV (caller-supplied opening, released, from `openbooks_lab.golden`): 27 of 29 entries carry a row. `batch-1.opening` and `batch-1.date_order` carry neither. This probe was run by hand and is not in the script.
- Opening evidence gets a page or row only when the parser supplies `opening_loc`: `core/builders.py:76-79` and `:91-93`.
- PDF: `tests/test_schema.py::test_located_evidence_needs_page_and_bbox` and `packages/py/openbooks/tests/statements/test_pdf_backend.py::test_a_text_pdf_statement_is_released_with_page_and_box_evidence` pass. Located sources do link to page and box.
- Verdict: the literal claim fails for text formats and for opening figures.

## Claim 4: cross-file duplicates. PASS (byte-identical scope)

- `core/report.py:32` marks a file `status: duplicate`, message "same bytes as an earlier file".
- Output is named by file SHA (`core/cli.py:100-104`), so repeated bytes map to one output.
- Tests (pass): `packages/py/openbooks/tests/core/test_cli_inputs.py::test_report_lists_a_repeated_file_as_a_duplicate_once`, `tests/test_pipeline.py::test_cli_dedupes_by_sha`.
- Not checked: two files that hold overlapping transactions but different bytes. No rule for that was found.

## Claim 5: exact decimal. PASS

- Tests (pass, 12): `test_gates_edge.py::test_exact_decimal_arithmetic_has_no_float_drift`, all of `packages/py/openbooks/tests/core/test_decimal_exactness.py`, `packages/py/openbooks/tests/gateways/test_gateways.py::test_amounts_are_decimal_strings_never_floats`, `packages/py/openbooks/tests/statements/test_statement_variants.py::test_three_decimal_places_are_never_silently_rounded`, `tests/test_normalise.py::test_extra_decimals_refuse_instead_of_rounding`.
- Static: zero `float(` calls in `core/normalise.py`, `core/gates.py`, `core/export.py`.
- Scope limit: the float scan covers three files only. No repo-wide float audit was done.

## Claim 6: all-or-nothing batch. FAIL

- Only the input preflight is all-or-nothing. `core/cli.py:67-73` reports unreadable paths before processing. `packages/py/openbooks/tests/core/test_cli_inputs.py::test_one_bad_path_stops_the_whole_batch_before_anything_is_written` passes.
- Per-file outcomes are not atomic. `core/cli.py:99-114` processes each file, writes each output (`write_atomic` at :104), and sets `rc = EXIT_REFUSED` on a refusal without undoing other writes.
- `packages/py/openbooks/tests/core/test_cli_inputs.py::test_a_refusal_and_a_release_in_one_batch_exit_1_but_both_are_written` (lines 290-296) asserts that one release and one refusal both produce output. It passes.

## Claim 7: MCP server and smoke test. GAP

- Smoke tests exist: `packages/js/cli/test/mcp/cli.test.ts` (`describe("stdio end to end")` at line 94; spawns `dist/mcp/cli.js`, line 10) and `packages/js/cli/test/mcp/server.test.ts` (in-memory transport). Runner: `packages/js/cli/package.json` script `test: vitest run`; `vitest.config.ts:4` includes `test/**/*.test.ts`.
- Not run: `packages/js/cli` has no `node_modules/` and no `dist/`. Running needs `npm install` (npm registry, network) and a `tsc` build.
- Live endpoint: `web/app/api/agent/mcp/route.ts` exists. It was not probed because that needs network.

## Claim 8: supported list. FAIL

- Engine: 14 layouts = `KNOWN_LAYOUTS` (registry.py:95-109, 11 entries) plus `KNOWN_SNIFFERS` (ofx, mt940, camt053). `test_cli_inputs.py::test_engine_info_lists_every_known_layout_and_the_contract` (line 306) passes against that set.
- Published matrix: `web/content/docs/formats.mdx:10-26` omits `bank_csv_signed.v1`, which is registered at `registry.py:106-107` with priority 95. No file under `web/content/docs/` mentions it.
- Docs-only: `formats.mdx:16` lists `bank_statement_pdf.v1`, which is not in the engine's known-layout list. The engine emits `bank_statement_pdf.cdm.v1` or `bank_statement_pdf.v1` depending on model use (`statements/pdf_front.py:541`). The cdm variant is undocumented.

## Claim 9: license. FAIL

| File | Declared |
|---|---|
| README.md:243-245 | "Apache-2.0" |
| LICENSE.md:1-5 | "This is Lumeo's private repository"; "Apache License 2.0" for open packages |
| docs/OPEN_SOURCE.md:3 | "Apache-2.0" |
| docs/PYTHONOPENBOOKSPACKAGES.md:15 | "Apache License 2.0" (prose spelling differs) |
| packages/js/cli/package.json:29 | "Apache-2.0" |
| packages/py/openbooks/pyproject.toml:11 | "Apache-2.0" (not in the brief's list) |
| packages/js/package.json, web/package.json, video/hero-loop/package.json, video/hero-workspace/package.json | no license field (all `private: true`) |
| packages/rust/openbooks-ml/Cargo.toml | no license field (`publish = false`, lines 1-5) |
| packages/py/openbooks-lab/pyproject.toml:13 | "LicenseRef-Lumeo-Proprietary" (not in the brief's list) |

Published artifacts that declare a license agree on Apache-2.0. The claim as written does not hold: the Cargo manifest has no license, and openbooks-lab declares a proprietary license.

## Open items for the DA

1. Claim 3: reword to "PDF figures link to page and box; CSV transactions link to row" or add row or line links for MT940 and opening figures.
2. Claim 6: reword to "bad input paths stop the batch before any output" or make per-file writes atomic.
3. Claim 7: run `npm ci && npm run build && npx vitest run test/mcp` in `packages/js/cli` once the network is available. Probe the live `/api/agent/mcp` endpoint separately.
4. Claim 8: add `bank_csv_signed.v1` to `formats.mdx`; decide whether to document `bank_statement_pdf.cdm.v1`.
5. Claim 9: add a license to Cargo.toml or document `publish = false`; decide the license of `openbooks-lab`.
6. The brand brief file was not found. Confirm the claim wording against it.
