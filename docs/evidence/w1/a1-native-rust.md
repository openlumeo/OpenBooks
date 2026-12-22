# A1 native-rust: openbooks-verify machine interface

Branch: ship/w1-p0-core (worktree C:\Desktop\Lumeo\openbooks-ship-w1). Nothing is committed. The two source commits 11d0c18 and df5409d are staged with `git cherry-pick -n`, and the edits below are in the working tree on top of them.

## Gate results

| Gate | Command | Result |
|---|---|---|
| Format | `cargo fmt --check` (in packages/rust/openbooks-verify) | exit 0 |
| Lint | `cargo clippy --all-targets -- -D warnings` | exit 0 |
| Unit and CLI tests | `cargo test` | 9 CLI integration tests pass (tests/cli.rs), 5 differential unit tests pass (tests/differential_units.rs) |
| CSV parity | `PYTHONPATH=packages/py/openbooks/src python tests/native-parity/csv/run_differential.py` | summary MATCH 12, total 12, exit 0 (run on the final code) |
| Monte Carlo parity | `PYTHONPATH=packages/py/openbooks/src python tests/native-parity/csv/montecarlo.py 20261220 500` | parity matches 500/500, mismatches 0, not_ported 0, rust false_accepts 0, exit 0 (run before the preflight change; the single-file path it exercises is unchanged by that change) |
| Schema | Python jsonschema 4.26.0 against packages/js/cli/schema/openbooks.v1.schema.json and openbooks.v1.refusal.schema.json | released document 0 errors, refusal document 0 errors |

The CLI tests cover:
- `engine-info`: JSON contract fields, and extra arguments rejected with exit 2.
- `doctor`: schema `openbooks.doctor.v1`, `ok` true, live proof passes.
- `run --machine --out DIR`: one `<sha>.json` per input, one JSON line per input on stdout in order, exit 1 for a mixed batch, exit 0 for an all-released batch, and a missing `--out` rejected with exit 2.
- Preflight: a missing input stops the whole run with exit 2, no stdout, and no output written.
- Evidence: six entries for the two transactions in the balanced fixture, with correct row numbers and raw cell text.
- Single-file mode: unchanged output and exit code for a released file.

Example output from `doctor`: `ok` true, summary pass 4, fail 0, and checks `engine.version`, `engine.schema`, `engine.layouts`, `engine.proof` all pass.

## Files changed

- packages/rust/openbooks-verify/src/main.rs: dispatch to the new commands. The single-file path and its exit codes (0, 1, 2, 5) are unchanged.
- packages/rust/openbooks-verify/src/cli.rs (new): argument parsing for single-file, `engine-info`, `doctor`, and `run --machine --out DIR`.
- packages/rust/openbooks-verify/src/engine.rs (new): `engine_info()` and `doctor()`. The doctor proof runs an embedded balanced statement through the engine.
- packages/rust/openbooks-verify/src/machine.rs (new): `run_machine()`. Preflight hashes every input before any output is written. Each result is written to `<out>/<sha256>.json` (absolute path reported as `output`), and a compact JSON line is printed per input.
- packages/rust/openbooks-verify/src/process.rs: `process_bytes()` (new public entry point, `process()` now delegates to it), `evidence_document()` (new), `sha256_hex` and `refused_doc` made public. Evidence is inserted into the released document.
- packages/rust/openbooks-verify/src/bank.rs: `RawCells` struct; `Rec` and `Txn` carry the 1-based CSV row and the raw date, amount and balance cell text.
- packages/rust/openbooks-verify/src/lib.rs: exports the three new modules.
- packages/rust/openbooks-verify/Cargo.toml: `license` changed from `Apache-2.0` to `LicenseRef-Lumeo-Proprietary` (see decisions).
- packages/rust/openbooks-verify/tests/cli.rs (new): 9 integration tests.
- packages/rust/openbooks-verify/PORTING.md: the evidence bullet, the exit-code note for machine mode, and the test count row were corrected to match the code.

No file under packages/js or .github was touched by this slice. The working tree also shows changes under those paths that this slice did not make; they are listed under open issues.

## Contract decisions

1. Machine-mode exit codes. The wrapper (packages/js/cli/src/core/engine.ts, `runBatch`) rejects any exit code other than 0 or 1 from `run --machine`. The brief asked for exit 5 on not_ported. This slice follows the wrapper: a non-ported input is a refusal line with exit 1. Single-file mode keeps exit 5.
2. Refusal code for not_ported inputs in machine mode. The wrapper's refusal codes (packages/js/cli/src/core/generated/refusal-codes.ts) have no NOT_PORTED code. Every not_ported result is reported as `UNSUPPORTED_INPUT` with the message "not ported to the native engine yet: ...".
3. Evidence scope. Evidence covers only the transaction cells that the CSV path reads: `date`, `amount`, `balance_after` per transaction. Opening and closing balances have no evidence entries. Each entry sets `page` and `bbox` to null (CSV has neither), uses the real CSV row number, and never invents a value.
4. `engine-info` `python` field is an empty string, since the native binary has no Python runtime. The field is required by the wrapper's `isEngineInfo` check.

## Open issues

- License. packages/rust/openbooks-verify is not in the open-package list in LICENSE.md (only packages/py/openbooks, packages/js/* and three model files are). The Apache-2.0 value that came with the cherry-pick contradicts that, so this slice set `LicenseRef-Lumeo-Proprietary`, copied from LICENSE.md's "proprietary to Lumeo" statement. The DA should confirm.
- Exit-code and code mapping in decision 1 and 2 need DA sign-off, because the brief and the wrapper disagree.
- Generated output left in the repo. The Monte Carlo run created `target/native-parity-mc/` at the repo root. It is gitignored and regenerable, but it is outside the allowed write scope. Removing it was blocked by the environment's destructive-command gate, so it is still present. Delete it with the usual cleanup step.
- The evidence files under docs/evidence/native-engine/ (csv-parity.txt, montecarlo-report.txt, montecarlo-rows.json) are rewritten by the harness. They were restored byte-for-byte from the index after each run, and `git diff` against the index is empty for them.
- Parallel edits. `git status` in this worktree shows modifications under .github/workflows, packages/js, scripts, web and skills, plus untracked files there, none made by this slice. They need the owning slice's attention before any commit.
- Not verified: an end-to-end run of the TypeScript wrapper against this binary. The wrapper discovers only Python engines today, so this slice checked the wire contract by reading engine.ts and discover.ts and validating the emitted documents against the schemas.
- Not verified: the harness's Python oracle output was not re-diffed beyond the 12 CSV cases and the 500 Monte Carlo cases.
- Checked: no `#` comment lines in the Python files under tests/native-parity. Nothing was changed for this item.
