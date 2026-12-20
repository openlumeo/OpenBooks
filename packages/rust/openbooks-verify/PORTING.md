# PORTING: openbooks-verify, Python oracle to Rust

Scope: the native CSV path of openbooks-verify, checked against the Python oracle in `packages/py/openbooks/src/openbooks/core/` (process.py, gates.py, normalise.py, registry.py, builders.py) and `packages/py/openbooks/src/openbooks/statements/parsers.py`.

Rust paths are under `packages/rust/openbooks-verify/src/` and every Rust name below was confirmed by grep of that directory. Line numbers are from the same grep. Items that could not be confirmed from source are marked "not verified".

## 1. API mapping

Rows marked "approximate" map a Python step to the Rust function that performs the same job, without a one-to-one port.

### process.py

| Python | Rust | Note |
|---|---|---|
| `process.process` | `process::process` (process.rs:163) | Python takes an `on_stage` callback; Rust takes no callback. |
| `process.dumps` | `process::dump` (process.rs:219) | Pretty JSON output. |
| `process._extract` | `process::run` (process.rs:178), approximate | Rust returns the whole output document; Python returns (data, evidence, format, layout, method). |

Skipped, no Rust counterpart: `process._notify_stage`.

### gates.py

| Python | Rust | Note |
|---|---|---|
| `gates.OPENING_NOT_EVIDENCE` | `gates::OPENING_NOT_EVIDENCE` (gates.rs:10) | Same text. |
| `gates.run_gate` | `gates::run_gate` (gates.rs:167) | Rust emits two assertions: opening plus sum, and running balance. |
| `gates._statement_rules` | `gates::run_gate`, approximate | Sum assertion part. |
| `gates._running_rules` | `gates::run_gate`, approximate | Running balance part. |
| `gates.coverage` | `gates::coverage` (gates.rs:221) | |
| `gates.require_balance` | `gates::require_balance` (gates.rs:238) | |
| `gates.release_eligible` | `gates::require_balance`, approximate | Rust inlines the release test. |
| `gates._sum_provenance` | `gates::sum_provenance` (gates.rs:163) | |
| `gates._transition_provenances` | `gates::transition_provenances` (gates.rs:150) | |
| `gates._opening_provenance` | `Statement.opening_provenance` (bank.rs:39) | A struct field in Rust, not a function. |
| `gates.amount_str` | `money::amount_str` (money.rs:135) | |

Skipped, no Rust counterpart: `gates._exact`, `gates._exact_gate`, `gates.printed_rule`, `gates._closing_provenance`, `gates._balance_provenance`, `gates._account_chain_rules`, `gates._settlement_rules`, `gates.verification_cycles`, `gates._refuse_independent_circularity`.

### normalise.py

| Python | Rust | Note |
|---|---|---|
| `normalise.to_dec` | `money::to_dec` (money.rs:34) | |
| `normalise.resolve_date_order` | `dates::resolve_date_order` (dates.rs:73) | |
| `normalise.date_order` | `dates::resolve_date_order` | Python wrapper returns only the order; Rust returns the order string directly. |
| `normalise.to_date` | `dates::to_date` (dates.rs:330) | |
| `normalise.fmt` | `money::fmt` (money.rs:105) | |
| `normalise.money` | `money::money` (money.rs:131) | |
| `normalise.norm` | `layout::norm` (layout.rs:74) | |
| `iso4217.exponent_of` (used by normalise.fmt) | `money::exponent_of` (money.rs:91) | Python definition is in core/iso4217.py, outside the listed files. |

### registry.py

| Python | Rust | Note |
|---|---|---|
| `registry.bank_cols` | `layout::bank_cols` (layout.rs:92) | |
| `registry.signed_bank_cols` | `layout::signed_bank_cols` (layout.rs:112) | |
| `registry.find_header` | `layout::find_header` (layout.rs:241) | |
| `registry.detect` | `layout::detect` (layout.rs:264) | Rust returns csv or an error; it does not return the Python args tuple. |
| `registry.Detected` | `layout::Detected` (layout.rs:257) | |
| `registry._is_ofx` | `layout::is_ofx` (layout.rs:291) | |
| `registry._is_mt940` | `layout::detect`, inline `MT940_TAG` (layout.rs:64, 267) | No separate function. |
| `registry._is_camt053` | `layout::detect`, inline `CAMT053` (layout.rs:71, 271) | No separate function. |
| `registry._req` | closure `has` in `layout::layout_matches` (layout.rs:139) | |
| `registry.LayoutSpec`, `registry.SnifferSpec` | `layout::LAYOUT_ORDER` (layout.rs:221) and `layout::layout_matches` (layout.rs:139), approximate | Rust hard-codes the layout order. |

Skipped, no Rust counterpart: `registry.Registry` (class and methods `discover`, `installed_layouts`, `layout_parser`, `sniffer_parser`, `frontend`, `gates`, `linker`, `run_layout`, `restricted_to`), `registry.default_registry`, `registry._entry_points`, `registry._dist_name`, `registry._is_entry_point`, `registry._load`. Rust has no plugin discovery.

### builders.py

| Python | Rust | Note |
|---|---|---|
| `builders.currency_of` | `bank::currency_of` (bank.rs:145) | |
| `builders.body_rows` | `bank::body_rows` (bank.rs:46) | |
| `builders.statement_doc` | `bank::build_statement` (bank.rs:231), approximate | Rust builds the Statement; output JSON is built in `process::data_document` (process.rs:126). |
| `builders.empty_data` | `process::data_document` (process.rs:126), approximate | Python builds a skeleton dict; Rust builds from a Statement. |

Skipped, no Rust counterpart: `builders.record_date_order`, `builders.settlement_batch`, `builders.cell_getter`, `builders.is_total`, `builders.split_total`, `builders.stated_totals`, `builders.finish_batch`, `builders.money_fields`, `builders.D`. Rust does not port settlement batches or total-row handling (grep for "total" in src finds only two local variables in gates.rs, lines 175 and 180).

### parsers.py

| Python | Rust | Note |
|---|---|---|
| `parsers._printed_opening` | `bank::printed_opening` (bank.rs:71) | |
| `parsers._opening_for` | `bank::opening_for` (bank.rs:98) | |
| `parsers.parse_bank_csv` | `bank::parse_bank` (bank.rs:291) with `bank_csv.v1` | |
| `parsers.parse_bank_csv_signed` | `bank::parse_bank` (bank.rs:291) with `bank_csv_signed.v1` | Rust selects the signed branch on the layout id. |

Skipped, no Rust counterpart: `parsers._with_date_order` (Rust emits no evidence block). The MT940, OFX and camt.053 parsers (`parsers._mt_fields`, `_mt_date`, `_mt_bal`, `_mt_statements`, `_mt_add_statement`, `parse_mt940`, `_ofx_tag`, `parse_ofx`, `_local`, `_camt_path`, `_camt_text`, `_camt_date`, `_camt_amount`, `_camt_balances`, `_camt_entry`, `_camt_statement`, `parse_camt053`) are not ported; Rust returns NotPorted for those formats in `layout::detect` (layout.rs:266-272).

### Rust-only names

`csvread::read_rows` (csvread.rs:14), `csvread::FIELD_LIMIT` (csvread.rs:3), `currency_table::CURRENT` (currency_table.rs:1), `money::strip_suffix_ci`, `money::MAX_AMOUNT_DIGITS` (money.rs:11), `dates::is_numeric_shape` (dates.rs:60), `process::check_input`, `process::read_text`, `process::decode_cp1252`, `process::data_document`, `error::Code`, `error::Failure`, `error::Refusal`, `error::refuse`. These have no named counterpart in the listed Python files (CSV reading and input guards are in core/guard.py, which is outside the listed set; not verified).

## 2. Test mapping

### Rust unit differential tests

`packages/rust/openbooks-verify/tests/differential_units.rs` has 5 `#[test]` functions:

| Test | Function line |
|---|---|
| `to_dec_matches_python_oracle` | 129 |
| `fmt_matches_python_oracle` | 148 |
| `to_date_matches_python_oracle` | 163 |
| `date_order_matches_python_oracle` | 177 |
| `read_rows_matches_python_oracle` | 198 |

Fixtures are `packages/rust/openbooks-verify/tests/fixtures/unit.json`, written by `packages/rust/openbooks-verify/tools/gen_unit_fixtures.py` (its `OUT` path resolves to that file).

### CSV parity cases

`tests/native-parity/csv/cases.json` holds 12 cases (a JSON list of length 12, counted with Python). `tests/native-parity/csv/run_differential.py` loads that file (`load_cases`), runs the oracle and the Rust binary on each CSV named in the case, and writes a report. The CSV inputs are in `tests/native-parity/csv/`, including `balanced_ok.csv`, `tamper_one_cent.csv`, `ambiguous_date.csv`, `conflicting_opening.csv` and `semicolon_delimited.csv`. `run_differential.py` reads `cases.json` (`load_cases`); no file in `tests/` or `packages/rust/` references `cases.original.json`.

### Monte Carlo

`tests/native-parity/csv/montecarlo.py` generates random CSV files. `DEFAULT_SEED = 20261220` (line 22) and `DEFAULT_COUNT = 500` (line 23). Each file is judged by oracle and Rust, and the summary reports matches and mismatches. The summary line (line 323) prints the label `target/native-parity-mc/`; the code does not create that directory.

## 3. Deliberate differences

- Settlement-only files. Rust does not release them, but it does not refuse them with a typed code either. `layout::detect` finds `stripe_balance.v1`, `razorpay_settlement.v1` or `paypal_activity.v1` through `LAYOUT_ORDER` (layout.rs:221-224), and `process::run` returns `Failure::NotPorted` for any layout other than `bank_csv.v1` and `bank_csv_signed.v1` (process.rs:188). The result is status `not_ported` and exit code 5 (main.rs:79-83). Oracle gap F2: `gates.coverage` counts only batches of kind `statement` (gates.py coverage). For a settlement-only file the counts are 0 of 0, so `release_eligible` passes once `_settlement_rules` adds an independent assertion (payout present). The oracle would release such a file; Rust does not.
- Unicode digits are refused in Rust. Amount patterns use `[0-9]` (money.rs:13-19), the digit count uses `is_ascii_digit` (money.rs:74), and date shape and digit checks are ASCII-only (dates.rs:65-69, 177). Refusals are ParseError. Oracle behaviour on Unicode digits in amounts: not verified.
- CSV field size is counted in bytes. `csvread.rs:86` compares `field.len()` (UTF-8 bytes) with `FIELD_LIMIT = 131_072` (csvread.rs:3). Whether the oracle applies a limit: not verified.
- Non-CSV formats return NotPorted, exit code 5. Rust reports NotPorted for: input extensions outside `.csv .ofx .qfx .sta .mt940 .txt .xml` (PDF, PNG, JPG, JPEG, XLSX; process.rs:182); OFX, MT940 and camt.053 content (layout.rs:266-272); and any layout other than the two bank CSV layouts (process.rs:188). Exit code 5 is `EXIT_NOT_PORTED` (main.rs:14). In machine mode (`run --machine --out DIR`) the same inputs are reported as refusals with code `UNSUPPORTED_INPUT` and exit 1, because the JS wrapper accepts only exit codes 0 and 1 from that command.
- Text-month dates are parsed, not NotPorted. `dates::TEXT_FORMATS` (dates.rs:10-25) covers forms such as `%d %b %Y` and `%B %d, %Y`, and `dates::to_date` (dates.rs:330-) returns ParseError for a date that matches no format.
- Evidence. The Rust output carries an `evidence` block for each transaction's `date`, `amount` and `balance_after` cell (`process::evidence_document`). Each entry has `page` and `bbox` null, the CSV row number, the raw cell text, `method` `parser` and provenance `SOURCE_OBSERVED`. The oracle's evidence records are not compared: `run_differential.py` projects only data, assertions, verification and coverage.

## 4. Preserved quirks

- Two-digit years. `dates::parse_with` (dates.rs:300-325) reads a two-digit year as 1900 plus the value for 69 to 99 and 2000 plus the value otherwise. For `%y` formats a year below 2000 gets 100 added: 69 to 99 become 2069 to 2099 (so 1999 becomes 2099), and 00 to 68 become 2000 to 2068. The Python `normalise.to_date` does the same through `strptime` followed by `d.replace(year=d.year + 100)`. The oracle docstring says two-digit years are 20yy; the code does not do that for 69 to 99.
- Zero formats as "0". `money::fmt` (money.rs:105-129) returns `"0"` when the rounded value is zero. `normalise.fmt` returns `"0"` when `d == 0`.
- Running balance on every row. `bank::parse_records` (bank.rs:173-229) reads the balance cell with `blank_zero = false`, so a blank balance refuses. `gates::run_gate` (gates.rs:167-219) asserts "running balance ties on every row".
- Day and month proof rules. `dates::resolve_date_order` (dates.rs:73-125): a proof of both day-first and month-first refuses as ParseError; a declared `dmy` with a month-first date refuses; a declared `mdy` with a day-first date refuses; numeric dates with no proof and no declared order refuse as AmbiguousDate; ISO and month-name dates never refuse and fall back to `dmy`.
- Declared order that contradicts the data refuses. Same function as above, ParseError.
- A printed or supplied opening is checked, not independent evidence. `gates::OPENING_NOT_EVIDENCE` (gates.rs:10) carries the same text as `gates.py` line 23. `bank.rs:110` attaches it when a statement has no stated opening. Release needs an independent assertion (`gates::require_balance`, gates.rs:238-), and the opening provenance feeds the weakest-provenance rule (`gates::sum_provenance`, gates.rs:163).
- Additional behaviour seen in source: `bank::build_statement` (bank.rs:231-) reverses the record order when the first date is later than the last date.

## 5. Verification

Run the cargo commands in `packages/rust/openbooks-verify`. Run the Python commands from the repository root (the cargo working directory is inferred from the location of Cargo.toml; not verified by running).

```
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
PYTHONPATH=packages/py/openbooks/src python tests/native-parity/csv/run_differential.py
python tests/native-parity/csv/montecarlo.py 20261220 500
```

Results, as observed by the lead in this session. The author of this file did not re-run them.

| Check | Result |
|---|---|
| `cargo fmt --check` | exit 0 |
| `cargo clippy --all-targets -- -D warnings` | exit 0 |
| `cargo test` | 9 CLI integration tests and 5 differential unit tests passed (run in the A1 slice) |
| `run_differential.py` | 12/12 MATCH |
| `montecarlo.py 20261220 500` | 500/500 matches |

Not verified by this author: the exact pass output of each command, and that the parity and Monte Carlo commands run as written from the stated directory.
