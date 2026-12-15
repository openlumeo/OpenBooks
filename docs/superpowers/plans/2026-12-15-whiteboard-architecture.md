# Whiteboard architecture: gaps and slices (2026-12-15)

Paths are under `packages/py/openbooks/src/openbooks/` unless noted. Collaborator libraries and benchmark numbers are unverified and need no slice below.

## 1. Gap table

| Whiteboard box | State | Where |
|---|---|---|
| Format detection | exists | `core/registry.py` detect, `core/process.py` _extract, `core/frontends/xlsx.py` |
| LiteParse + OCRia-nano | exists (nano-1) | `statements/pdf_front.py`, extra `ocria` (liteparse==2.21.5) |
| OCRia-nano-1.5 | missing, blocked | weight licence unreviewed |
| Post-trained VLM in hybrid OCR | missing | none |
| Tiered cloud (LlamaParse Agentic Plus, OCRia-1) | partial | `statements/ocr_providers.py`, `statements/ocr_cloud.py` (opt-in providers file); no LlamaParse or OCRia-1 adapter |
| Native parsers | exists | `statements/parsers.py`, `gateways/parsers.py`, `tax/parsers.py` |
| RoleNet / pattern recognition | exists | `statements/roles.py`, `packages/rust/openbooks-ml/src/role_onnx.rs` |
| Financial normalisation | exists | `core/normalise.py`, `core/iso4217.py` |
| Exact decimals | exists | `core/schema/openbooks.v1.schema.json` money pattern |
| Running balance, settlement equations | exists | `core/gates.py` _running_rules, _settlement_rules |
| Independent evidence, assertions, coverage | exists | `core/gates.py` release_eligible, run_gate, coverage |
| Schema gate, typed refusal | exists | `core/schema.py` validate_output, refusal_doc; `core/refusal_codes.py` |
| Decision engine | exists (Python) | `core/gates.py` require_balance |
| Rules engine in Rust | partial | `openbooks-ml/src/balance.rs`; authoritative gates are Python |
| v3 table/column perception | partial, uncommitted | `perception/{document,pdf_guard,scan,table}.py` |
| Output JSON | exists | `core/process.py` dumps |
| Output Markdown, tables, Excel | missing | none |
| Output charts | missing | none (defer) |
| Verified JSON fed back as input | missing | no re-verification of a saved document |
| Multi-language adapter | missing | only dmy/mdy date order (`core/params.py`) |
| Benchmarks | partial | `docs/v3-*.md`, `scripts/v3_*.py`; no public reproducible suite |
| Post-training framework | partial | `packages/py/openbooks-lab`, `openbooks-ml/src/training` |
| Licence | exists (core) | Apache-2.0 `pyproject.toml`; model weights unreviewed |
| SOC 2 Type II | missing | organisational; `docs/SECURITY_AUDIT.md`, `deploy/RETENTION_HANDOFF.md` are inputs |

## 2. Ordered slices and release gates

1. Re-verified export (md, csv, xlsx). Gate: new tests pass; tampered or refused documents export nothing; `test_cli_inputs.py` and `test_schema_contract.py` still pass.
2. Land the uncommitted v3 perception work. Owner decision. Gate: both v3 tests pass; frozen challenge v1 still 0 wrong and all ten integrity negatives refused; flag stays off.
3. Multi-language header adapter: label tables for column headers in `statements/table_header.py` (Hindi, Bengali first). Gate: new synthetic positive and refusal fixtures per language; 0 false releases on frozen challenge; no training on the 20 frozen scans.
4. Rust gate parity: differential test of `core/gates.run_gate` against `balance.rs` on every fixture. Python stays authoritative. Gate: zero mismatches before Rust may decide anything.
5. OCRia-nano-1.5: only after the weight licence is cleared. Shadow beside nano-1. Gate: 0 false releases, no regression on positive cohort.
6. Cloud tier adapter (LlamaParse or OCRia-1): opt-in providers file only, never in tests or defaults. Gate: user consent and DPA; no financial data leaves the host by default.
7. Charts from the slice 1 rows; VLM post-training needs consented real statements. SOC 2 is a process track, not code.

## 3. Slice 1 (for the builder)

No code comments of any kind. No new dependency (`openpyxl` is already a base dependency). Do not touch `perception/`, `web/` or any uncommitted file. No commits.

### New file `core/export.py`

Constants:
- `COLUMNS = ("id", "batch_id", "account_id", "date", "direction", "kind", "amount", "balance_after", "gross", "fee", "tax", "net", "currency", "description", "reference")`
- `MONEY = ("amount", "balance_after", "gross", "fee", "tax", "net")`
- `TEXT = ("id", "batch_id", "account_id", "kind", "description", "reference")`

Functions:
- `recheck(doc) -> None`. Raise `Refusal("OUTPUT_INVALID", "only a released openbooks.v1 document can be exported")` unless `doc` is a dict with `status == "ok"` and `schema_version == SCHEMA_VERSION`. Call `validate_output(doc)`. Compute `assertions = run_gate(data, default_registry().gates({b["kind"] for b in data["batches"]}))`; if `assertions != doc["assertions"]` raise `Refusal("OUTPUT_INVALID", "assertions do not match the data")`. Call `require_balance(data, assertions)`; if its result differs from `doc["verification"]` or `coverage(data) != doc["coverage"]`, raise `Refusal("OUTPUT_INVALID", "verification or coverage does not match the data")`.
- `_safe(value: str) -> str`: return `"'" + value` if `value[:1]` is one of `= + - @ \t \r`, else `value`.
- `rows(doc, safe: bool) -> list[list[str]]`: one row per `doc["data"]["transactions"]` in order, in `COLUMNS` order. Money keys give `t[k]["amount"]`; `currency` is the `currency` of the first money key present, else `""`; others `str(t.get(k, ""))`. When `safe`, apply `_safe` to `TEXT` columns only. Never convert amounts to float or Decimal.
- `to_markdown(doc) -> str`: `# {file.name}`, blank line, bullets `sha256`, `verification`, `assertions passed: N`, `transactions: N`, blank line, a pipe table of `COLUMNS` and `rows(doc, False)` with `|` escaped as `\|` and `\r`, `\n` replaced by a space. Ends with a newline.
- `to_csv(doc) -> str`: `csv.writer(io.StringIO(), lineterminator="\n")`, header `COLUMNS`, then `rows(doc, True)`.
- `write_xlsx(doc, path) -> None`: `openpyxl.Workbook()`, active sheet titled `transactions`, append `COLUMNS` then `rows(doc, True)` (all cells strings), save to `path.with_name(path.name + ".tmp")`, then `os.replace` onto `path`.
- `export_document(doc, fmt, out: Path) -> None`: call `recheck(doc)` first; then `md` -> `write_atomic(out, to_markdown(doc))`, `csv` -> `write_atomic(out, to_csv(doc))`, `xlsx` -> `write_xlsx(doc, out)`.

Imports reuse only: `core.errors.Refusal`, `core.schema.SCHEMA_VERSION, validate_output`, `core.gates.run_gate, require_balance, coverage`, `core.registry.default_registry`, `core.output.write_atomic`.

### Edit `core/cli.py`

- In `_build_parser`, after `engine-info`: `export` subparser with positional `doc`, `--format` (choices `md`, `csv`, `xlsx`, required), `--out` (required).
- New `_export(a) -> int`: if `_missing_files([a.doc])` is non-empty return `_unreadable(...)`; load JSON with `json.loads(Path(a.doc).read_text(encoding="utf-8"))`; call `export_document`; on `Refusal as r` write `openbooks: export refused {r.code}: {r.message}\n` to stderr and return `EXIT_REFUSED`; else `EXIT_OK`. Malformed JSON already maps to exit 2 in `main`.
- In `main`, before `return _run(ap, a)`: `if a.cmd == "export": return _export(a)`.

### Refusal cases (nothing written to `--out`)

Refused document; wrong or missing `schema_version`; schema or evidence failure; any amount, balance or date edited so recomputed assertions differ; edited `verification` or `coverage`.

### Test file `packages/py/openbooks/tests/core/test_export.py`

Reuse `GOOD`, `RUN` and the `needs_a_provider` mark pattern from `tests/core/test_cli_inputs.py` (copy them; do not import test modules). Fixture: write `GOOD` to `good.sta`, `doc = process(path, Params(currency="INR", date_order="dmy"))`, assert `doc["status"] == "ok"`. Tests:
1. Markdown contains the sha256, `100.00` and `50.00`; CLI `export --format md` returns 0.
2. CSV via `csv.reader`: header equals `COLUMNS`, two data rows, amount cells exactly `100.00` and `50.00`.
3. XLSX: CLI returns 0; `openpyxl.load_workbook` reads string `100.00` in the `amount` column.
4. A transaction `description` set to `=HYPERLINK("x")` exports as `'=HYPERLINK("x")` in CSV and XLSX and unchanged in Markdown.
5. Tampered `data.transactions[0].amount.amount = "100.01"`: `export_document` raises `Refusal` with code `OUTPUT_INVALID`; CLI returns 1 and `--out` does not exist.
6. `refusal_doc("BALANCE_MISMATCH", "x", "0"*64)` and a doc with `verification` changed to `"conditional"` are both refused with exit 1 and no file.

Command:
`cd C:/Desktop/Lumeo/openbooks && python -m pytest packages/py/openbooks/tests/core/test_export.py packages/py/openbooks/tests/core/test_cli_inputs.py packages/py/openbooks/tests/core/test_schema_contract.py -q`

Done when all pass, and `ruff check packages/py/openbooks/src/openbooks/core/export.py packages/py/openbooks/src/openbooks/core/cli.py` is clean. If the `GOOD` document is not released without `--opening`, pass `opening=Decimal("1000.00")` and expect `verification == "conditional"`; do not change any gate.
