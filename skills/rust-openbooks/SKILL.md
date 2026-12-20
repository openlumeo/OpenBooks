---
name: rust-openbooks
description: >-
  Work on the openbooks-verify Rust crate, the native CSV path of Open Books. Covers exact decimal
  arithmetic, typed refusals and the not_ported exit code, the openbooks.v1 evidence contract, the
  Python parity harness, the gate commands, and how to add a bank layout. Use when editing
  packages/rust/openbooks-verify, porting a layout from the Python oracle, or checking native parity.
---

# Open Books: openbooks-verify (Rust)

Every fact here was read from branch `feat/native-engine` at commit `df5409d1180588ae59cd2fc29b640b619dc9128e`
with `git show` and `git grep`. Nothing was built or run to write this skill. Line numbers may drift; re-check
them after a change.

Crate: `packages/rust/openbooks-verify`. Cargo.toml: edition 2021, `rust-version = "1.80"`, `publish = false`.
Dependencies: regex, rust_decimal, serde_json, sha2.

## 1. Arithmetic is exact decimal

- Every amount is a `rust_decimal::Decimal` (Cargo.toml line 19 declares the dependency).
- `git grep -E "f64|f32|as f"` over `src/` finds nothing. Keep it that way. Parse amounts from text straight
  into `Decimal` and never round-trip through a float.
- Output formatting goes through `money::fmt` and `money::money` (money.rs lines 105 and 131).

## 2. Refuse, never guess

Exit codes (main.rs lines 11-14): 0 ok, 1 refused, 2 usage error, 5 not_ported.

| Situation | Output | Exit | Source |
|---|---|---|---|
| Header matches no known layout | `status: refused`, code `UNKNOWN_LAYOUT` | 1 | layout.rs 285-288 |
| Layout recognised but not ported (`stripe_balance.v1`, `razorpay_settlement.v1`, `paypal_activity.v1`, `wise_statement.v1`, `form_1099b.v1`, `tds_26as.v1`, `ais.v1`, `fira.v1`, `trial_balance.v1`) | `{"status": "not_ported", "reason": ...}` | 5 | process.rs 187-189, main.rs 79-83 |
| OFX, MT940 or camt.053 content | `not_ported` | 5 | layout.rs 265-273 |
| Extension outside the text list (PDF, PNG, JPG, JPEG, XLSX) | `not_ported` | 5 | process.rs 181-183 |
| Parser or gate failure (`PARSE_ERROR`, `AMBIGUOUS_DATE`, `BALANCE_MISMATCH`, `UNSUPPORTED_INPUT`) | `status: refused` with `error.file_sha256` | 1 | process.rs 36-43, 171-175 |

Do not describe unknown layouts as `not_ported`. The crate refuses an unmatched layout (exit 1) and reports a
recognised but unported one as `not_ported` (exit 5). The `not_ported` document has no `schema_version` key
(main.rs line 80), so it is not an openbooks.v1 document.

There is no fallback layout and no guessed date order. A numeric date with no proof and no declared order refuses
as `AMBIGUOUS_DATE`. PORTING.md section 4 lists the day and month proof rules.

## 3. Release needs independent proof

- `gates::run_gate` (gates.rs line 167) asserts that opening plus the sum of transactions equals closing, and
  that the running balance ties on every row.
- `gates::require_balance` (gates.rs lines 238-273) returns `independent` only when every transaction has
  independent coverage and at least one assertion is independent. Otherwise it refuses with `BALANCE_MISMATCH`
  and the text "insufficient independent evidence".
- A supplied (`--opening`) or derived opening is checked but is not independent evidence
  (gates.rs line 10, `OPENING_NOT_EVIDENCE`; bank.rs line 110).

## 4. Batches are all-or-nothing, and the caller enforces it

- `main.rs` lines 49-52 reject a second file argument with a usage error. The binary handles one file per call.
- No code in the crate combines results across files.
- The Python CLI writes one openbooks.v1 JSON per file (`docs/PYTHONOPENBOOKSPACKAGES.md` line 147), so it is
  not all-or-nothing either.
- Rule: a batch releases only when every file's document has `status: ok`. One refused or `not_ported` file
  blocks the whole batch. Implement and test this in the caller.

## 5. Evidence: a gap to close before claiming openbooks.v1

- The packaged schema `packages/py/openbooks/src/openbooks/core/schema/openbooks.v1.schema.json` lists
  `evidence` as required (lines 6-13). Line 119 says it is keyed by `<record_id>.<field_name>`.
- The Rust document has no `evidence` key. `process::run` (process.rs lines 201-215) emits only
  `schema_version`, `status`, `file`, `data`, `assertions`, `verification` and `coverage`.
- Transaction ids are sequence numbers (`txn-00001`, bank.rs line 269). The source row is kept in `Rec.row`
  (bank.rs lines 195 and 218) and dropped when `Txn` is built (bank.rs lines 24-32 and 265-276). A figure
  cannot be traced to its row from the output today.
- The contract requires every field to carry its evidence (PRODUCT.md line 19: page, bbox, row, raw text,
  method). For CSV the page and bbox do not apply, so row, raw cell text and method are the links to add.
- Until the Rust output carries evidence, call its output "parser output, not yet openbooks.v1" and do not
  release on it.

## 6. Parity harness must stay green

- Oracle: `packages/py/openbooks/src/openbooks/core/` (process.py, gates.py, normalise.py, registry.py,
  builders.py), as mapped in PORTING.md section 1.
- Cases: `tests/native-parity/csv/cases.json` holds 12 cases; their CSVs sit beside it.
- Monte Carlo: `tests/native-parity/csv/montecarlo.py`, with `DEFAULT_SEED = 20261220` (line 22) and
  `DEFAULT_COUNT = 500` (line 23).

Run from the repository root after building the crate. The harness looks for
`packages/rust/openbooks-verify/target/release/openbooks-verify.exe`, then `target/debug/`
(run_differential.py lines 21-26).

```
PYTHONPATH=packages/py/openbooks/src python tests/native-parity/csv/run_differential.py
python tests/native-parity/csv/montecarlo.py 20261220 500
```

Green means:
- `run_differential.py`: 12 `MATCH` lines and `mismatches: 0`. Branch evidence: `docs/evidence/native-engine/csv-parity.txt`.
- `montecarlo.py`: `parity matches: 500/500`, `mismatches (MISMATCH or ERROR): 0`, `not_ported: 0`. Branch evidence:
  `docs/evidence/native-engine/montecarlo-report.txt`, generated 2026-12-20T01:51:45 UTC.
- A `NOT_BUILT` line (run_differential.py line 128, montecarlo.py line 380) means the Rust side was skipped. That is not green.

The recorded results were not re-run for this skill.

## 7. Gate commands

Run in `packages/rust/openbooks-verify`, in this order:

```
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

PORTING.md section 5 records these as exit 0, exit 0 and "5 passed". `cargo test` runs the five tests in
`tests/differential_units.rs` (functions at lines 129, 148, 163, 177 and 198), which compare against
`tests/fixtures/unit.json`. Those results are the PORTING author's observations, not re-runs for this skill.

## 8. Distribution is not wired

No `package.json` on the branch declares `optionalDependencies`. `packages/js/cli/package.json` has no `os` or
`cpu` field. `docs/evidence/native-engine/packaging-release.txt` records both as absent. The crate is
`publish = false`. Do not describe the binary as shipped through npm optionalDependencies until a per-platform
package and its declarations exist.

## 9. Adding a bank layout in Rust

1. Pin the header signature in the Python oracle first (`packages/py/openbooks/src/openbooks/core/registry.py`).
   The oracle is the reference.
2. If the layout is new, add an id constant next to `BANK_CSV` and `BANK_CSV_SIGNED` (layout.rs lines 11-12).
3. Add an arm to `layout_matches` (layout.rs lines 139-219). Header names pass through `norm` (layout.rs line 74),
   which lowercases them and turns each run of non-alphanumeric characters into `_`.
4. Insert the id into `LAYOUT_ORDER` (layout.rs lines 221-233). `find_header` (layout.rs lines 241-255) scans the
   first `HEADER_SCAN_ROWS = 30` rows and takes the first id that matches. Order is a behaviour decision, so put
   the more specific layout first.
5. Let the layout past the gate in `process::run`. process.rs lines 187-189 admit only `BANK_CSV` and
   `BANK_CSV_SIGNED`. Add the column map and the parse. `parse_bank` (bank.rs line 291) picks the signed branch
   with `layout == BANK_CSV_SIGNED` (line 298). Column maps come from `bank_cols` (layout.rs line 92) or
   `signed_bank_cols` (layout.rs line 112). Rows are read by `parse_records` (bank.rs line 173).
6. Do not relax `run_gate` (gates.rs line 167) or `require_balance` (gates.rs line 238) for the new layout. A
   file that cannot prove itself is refused.
7. Use only the refusal codes in `error.rs` lines 4-12.
8. Add a CSV under `tests/native-parity/csv/` and an entry in `cases.json`. Make the oracle return the same status
   and code. Then run both harness commands and the three gate commands. `montecarlo.py` generates random CSVs;
   check whether it covers the new shape (not verified).
9. Update PORTING.md. Sections 1 to 4 list every mapping and deliberate difference, and section 2 states the
   case count.

## 10. Deliberate differences to keep (PORTING.md section 3)

- Unicode digits are refused. Amount and date checks are ASCII-only (money.rs lines 13-19 and 74; dates.rs lines
  65-69 and 177).
- Field size is counted in bytes against `FIELD_LIMIT = 131_072` (csvread.rs lines 3 and 86). The oracle's limit
  is not verified.
- Text-month dates parse (`dates::TEXT_FORMATS`, dates.rs lines 10-25).
- Settlement-only files come back `not_ported` with exit 5 (process.rs line 188). The oracle would release them
  (PORTING.md gap F2). Keep the refusal, do not match the oracle's release.
- Preserved quirks in PORTING.md section 4: two-digit years, zero formatted as `"0"`, and a blank running balance
  refuses.
