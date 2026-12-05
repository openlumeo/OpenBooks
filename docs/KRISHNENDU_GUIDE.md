# OpenBooks: guide for Krishnendu

This guide explains what OpenBooks is, where each part lives, how to run it, and what is left to build. It is a map, not a spec. Status changes fast: read `docs/HANDOFF.md` for the live numbers and the PR #25 thread for open review work.

Each claim is marked with its status:

- **Verified**: checked on disk or re-run while this guide was written.
- **Reported**: a number from an earlier run, recorded in `docs/HANDOFF.md` or an agent report. Not re-measured here.
- **Not run**: the command exists but has not been executed.

## 0. Start here

1. Read sections 1 and 2 (what it is, and the glossary).
2. Read `docs/HANDOFF.md`. It is the running log of measurements and decisions.
3. Open PR #25 (`feat/openbooks-ml-pipeline-driver`). It adds the folder driver and lists four open review items.
4. Run the driver test (section 6). It should print `1 passed`.
5. Pick a buildable item from section 7. Ask in the PR thread before you start anything marked "needs a decision" or "blocked".

## 1. What OpenBooks does

OpenBooks reads financial documents and turns them into JSON. Every output field carries evidence: the page, the box on the page, the raw text, and the method used to read it.

Inputs supported today:

- Bank statements (CSV, XLSX, PDF).
- Tax documents: Form 26AS, AIS, FIRA, Form 1099-B and a trial balance.
- Payment gateway exports: Stripe, Razorpay, PayPal and Wise.

Rules that do not change:

- **Release only when the numbers tie out.** If the balance checks fail, the file is refused with a typed reason. No partial output. (Reported: `docs/HANDOFF.md`, line 4.)
- **The ML heads only add refusals.** They cross-check the parse and can never release a file on their own. (Reported: `docs/HANDOFF.md`, line 5.)
- **No real data in the repo.** Everything shipped is synthetic. Real samples are blocked on pilot users (section 7).

## 2. Glossary

| Term | Meaning |
|---|---|
| Receipt | The JSON result for one file: `data`, `evidence`, `assertions` and a status. |
| Evidence | For each field: page, box, raw text and the method used. |
| Assertions | The checks the receipt makes, each with expected and computed values. |
| Release | The file passed every check, and its data is returned. |
| Refusal | A check failed. The receipt holds a typed refusal code and no released data. |
| LOW_CONFIDENCE | A refusal from the ML cross-check when the heads are not sure. |
| Heads (roles) | The small ML model that labels each number in a row, for example amount or balance. |
| Calibration | The step that sets how sure the heads must be before they answer. Stored in `models/roles_calibration.json`. |
| Shifted split | A test set with layouts the heads did not train on. It measures how the heads cope with new formats. |
| Family | A group of layout variants (for example `sign`, `branch`, `skew`). Used for leave-one-family-out tests. |
| Balance chain | Each row's balance must equal the previous balance plus or minus the amount. It resolves ambiguous amounts. |
| Encoder | The network behind the heads. It is bidirectional, not a decoder. |

## 3. How a file moves through the engine

```
input file
  -> 1 detect format
  -> 2 parse (rows, columns, dates, amounts)
  -> 3 normalise (digit grouping, date forms, currency)
  -> 4 balance checks (the balance chain must tie out)
  -> optional: heads cross-check (--model); can add LOW_CONFIDENCE
  -> release (receipt with data)  OR  refuse (receipt with a refusal code)
```

The four stages are from `docs/HANDOFF.md`, line 4.

Where the code lives:

- `packages/py/openbooks/src/openbooks/core/process.py`: the function `process()` runs one file through the pipeline. The folder driver calls it. (Verified.)
- `packages/py/openbooks/src/openbooks/pipeline.py`: a compatibility facade for the 0.1 API. New code imports from `core/`. (Verified.)
- `packages/py/openbooks/src/openbooks/core/`: CLI (`cli.py`), parameters (`params.py`), refusal codes, output writing, evidence, registry and report. (Verified.)
- `packages/py/openbooks/src/openbooks/statements/`: bank statement path, PDF front end, OCR providers, the heads (`roles.py`), the encoder (`encoder.py`), calibration and gates. (Verified.)
- `packages/py/openbooks/src/openbooks/tax/parsers.py`: `parse_tds` (26AS), `parse_ais`, `parse_fira`, `parse_trial_balance`, `parse_1099b`. (Verified.)
- `packages/py/openbooks/src/openbooks/gateways/parsers.py`: `parse_stripe`, `parse_razorpay`, `parse_paypal`, `parse_wise`. PayPal and Wise follow public descriptions of the exports, so their layouts are unverified on real files. (Verified.)

## 4. Repo map

| Path | What it is | Status |
|---|---|---|
| `packages/py/openbooks/src/openbooks/` | The engine (Python package). | Verified |
| `packages/py/openbooks/src/openbooks/core/cli.py` | The `openbooks` command. Subcommands listed in `--help`: run, eval, link, report, engine-info, doctor. | Verified |
| `packages/py/openbooks/src/openbooks/statements/ocr_cloud.py` | Cloud OCR provider code. | Verified (file exists) |
| `packages/py/openbooks/tests/` | pytest tests. Includes `test_ml_pipeline.py` (PR #25). | Verified |
| `scripts/` | 37 Python scripts: training, calibration, evaluation, promotion, export. | Verified (count) |
| `scripts/ml_pipeline.py` | The folder driver from PR #25. Runs the per-file pipeline over a folder. | Verified (committed) |
| `models/` | `roles_head.pt` (weights), `roles_calibration.json`, `roles_manifest.json`. Read-only (section 5). | Verified |
| `docs/HANDOFF.md` | Running log. Start here for status. | Verified |
| `HANDOFF.md` (repo root) | A second handoff file. Ask the owner which one is live before you edit either. | Verified (file exists) |
| `docs/PACKAGES.md` | Packaging plan. ML items M1 to M12 at lines 261 to 272. | Verified |
| `docs/MODEL.md` | How the heads and calibration work. | Verified (file exists) |
| `docs/format_catalog.md` | Bank and document formats. ReBIT schema notes around line 33. | Verified (file exists; line reported) |
| `docs/ARCHITECTURE.md` | Engine architecture. Read before changing wiring. | Verified (file exists) |
| `docs/refusal-codes.md` | Refusal codes the engine can return. | Verified (file exists) |
| `docs/ROLE_HOLDOUT.md`, `docs/PROFILE_ROLES.md`, `docs/DATASETS.md`, `docs/ML_ROADMAP.md` | Holdout splits, role profiling, datasets, ML plans. | Verified (files exist) |
| `docs/evidence/` | JSON evidence from measurement runs. | Verified (folder exists) |
| `server/` | FastAPI service used by the `web/` app. Already serves run, link and health routes. | Verified (folder exists) |
| `.github/workflows/ci.yml` | CI. The python job runs pytest on `packages/py/openbooks/tests`. Has local edits by someone else (section 9). | Verified (file exists) |
| `.github/workflows/harness.yml` | Harness self-check. Runs on pushes touching `harness/**` and `packages/js/cli/**`. | Verified (triggers) |
| `.github/workflows/publish-pypi.yml`, `publish-npm.yml` | Package publishing. | Reported (not opened) |

Reading order for a new collaborator: `docs/HANDOFF.md`, `docs/MODEL.md`, `docs/format_catalog.md`, `core/cli.py`, `core/process.py`, then `scripts/ml_pipeline.py`.

## 5. Conventions

- **No comments in code.** No `#`, `//`, `/* */` or docstrings. Names carry the meaning. Only tool directives such as `# noqa` are allowed.
- **Quote test counts.** Do not say something passes without the command and its output.
- **Models are read-only.** Change `models/` only through a promoted candidate (see `scripts/promote.py`). A change there changes what ships.
- **One GPU job at a time.** The machine has an RTX 3050 with 6 GB.
- **Synthetic data only.** Do not add real bank statements, tax documents or broker files.
- **Evidence follows runs.** `docs/evidence/` holds measured output. A new run writes a new file. Do not hand-edit numbers; point each number in `HANDOFF.md` at the file it came from.
- **Do not commit unrelated files.** See section 9.

## 6. How to run things

Use the venv interpreter, `.venv/Scripts/python.exe`. The `python` on your PATH may be a different one.

For module commands without an installed package, set the source path first:

- Command prompt: `set PYTHONPATH=packages/py/openbooks/src`
- PowerShell: `$env:PYTHONPATH="packages/py/openbooks/src"`

| What | Command | Status |
|---|---|---|
| Driver test | `python -m pytest -q packages/py/openbooks/tests/test_ml_pipeline.py` | Verified: `1 passed` |
| Full test suite | `OB_SLOW=1 python -m pytest -q packages/py/openbooks/tests` | Not run after PR #25. Reported baseline: 2538 passed, 66 failed, 2 xfailed. The 66 failures were already there (tax variant tests). |
| CLI help | `python -m openbooks --help` | Verified (prints usage) |
| Health check | `python -m openbooks doctor` | Not run. Its help lists `--json`, `--strict` (warnings count as failures) and `--deep` (also imports PyTorch and loads the model). |
| Folder driver | `python scripts/ml_pipeline.py <input_dir> --out <out_dir>` | Help verified. A full run is not verified. |
| Folder driver with heads | add `--model` | Not run. Needs model assets in `models/`. |
| Drift check | `python scripts/drift_check.py --integrity` | Not built. The file does not exist. |

**Name clash.** `scripts/ml_pipeline.py` (PR #25) runs inference over a folder. `docs/PACKAGES.md` item M1 describes a different tool: a training pipeline that generates data, trains, calibrates and promotes. Pick one name before you build M1.

## 7. Work left to do

Sizes: S = under a day, M = a few days, L = a week or more.

| Item | Size | Status | Where to start | Done when |
|---|---|---|---|---|
| Review fixes on the driver | S | Open: four items on PR #25 | `scripts/ml_pipeline.py`, `packages/py/openbooks/tests/test_ml_pipeline.py` | The four items have tests; the review is resolved |
| CI for the pipeline (M6) | S | Not started | `.github/workflows/ci.yml`, PACKAGES.md M6 | A CI job runs the new tests. `ci.yml` has local edits by someone else: coordinate first. |
| Drift monitoring (M9) | M | Not started | PACKAGES.md M9 (line 269) | A check compares refusal mix and abstain rate with a baseline, fails on drift, and checks model hashes |
| Regenerate manifest source hashes | S | Not started | `models/roles_manifest.json`, `docs/format_catalog.md` | Regenerated only through a promotion step. Ask first: it touches `models/`. |
| MM/DD date-order detection | M | Not started. Dates are day-first by default; the `--date-order` flag exists. | `gateways/parsers.py` (`resolve_date_order`) | Automatic detection, and refusal when the order cannot be proven |
| ReBIT AA deposit export mapper | M | Not started (optional) | `docs/format_catalog.md` around line 33 | Mapper works and is marked unverified against the official ReBIT schema |
| Other 1099 forms (approved) | M | Not started. Only 1099-B exists. | `tax/parsers.py` (`parse_1099b`) | Each new form has a parser, tests and a refusal path. Layouts stay unverified until real samples arrive. |
| Decoder (approved) | L | Not started. Parked work: GQA, static KV cache, autoregressive decode, speculative decoding verification. | `docs/HANDOFF.md` (parked section), `statements/encoder.py` | A written design first. The current heads are an encoder, so a decoder is a new model. |
| OCR speed (about 3 s/page on RTX 3050) | L | Not started | `statements/ocr_cloud.py` and the OCR providers | A measured speed gain at the same accuracy. Do not change the tuned path without numbers. |
| Per-family goldens | M | Not started | `docs/ROLE_HOLDOUT.md`, `docs/PROFILE_ROLES.md` | One golden per layout family, checked in tests |
| Live watch-folder or service mode (M11) | L | Not started. Needs a decision. | `server/` already has run and health routes | Decision first. Extend `server/`; do not start a second service. |
| Package split | L | Not started. Needs a decision. | `docs/PACKAGES.md` | Decision first |

Blocked. Nothing to code until the input arrives:

| Item | Blocker |
|---|---|
| Real redacted samples (M7): bank PDFs, 26AS, AIS, FIRA, PayPal, Wise, 1099-B | Pilot users must provide them |
| Ryzen AI NPU export (M10) | The owner downloads the SDK, which needs a login. Then ONNX export and a parity test. |
| Byte-level embedding experiment (M8; `bitenc.py` exists) | Needs the paper title from the owner |
| Label-smoothing weights with the new calibration | Open question in `docs/HANDOFF.md`, line 82 |

## 8. Verification status

| Claim | Status |
|---|---|
| Driver test: `1 passed` | Verified (re-run) |
| CLI `--help` prints usage | Verified |
| Full test suite: 2538 passed, 66 failed, 2 xfailed | Reported. Not re-run after PR #25: the owner rejected that command. |
| Driver security review | Verdict FIX, no blocking security issue. Four items open (section 7). |
| Driver model hashes match an independent hash | Reported by the driver agent. Not re-checked. |
| `doctor` runs its checks | Not run |
| CI jobs and publish workflows pass | Not run |

Do not say the full suite passes until you run it and quote the counts.

## 9. Git and branches

- Working-tree branch: `codex/ai-output-contract-release`.
- Driver work: branch `feat/openbooks-ml-pipeline-driver`, PR #25, reviewer `krishnendu-2003`. Work your items on a new branch. Do not merge to `main` without review.
- Files modified in the working tree that are not part of the driver work. Do not commit them:
  - `.github/workflows/seo.yml`
  - `.github/workflows/ci.yml`
  - `deploy/README.md`
  - `packages/js/cli/src/mcp/operations.ts`
  - `packages/js/cli/test/mcp/operations.test.ts`
  - `packages/js/pnpm-lock.yaml`
  - `server/openbooks_server/retention.py`
  - `server/pyproject.toml`
  - `server/tests/test_retention.py`
  - `web/public/brand/mark-black.png`

  The owner has not said why these changed. Ask before you edit `ci.yml`, `server/` or `deploy/`. Re-run `git status` before you rely on any line number here.

## 10. Questions

Ask in the PR #25 thread. Decisions that section 7 marks "needs a decision" go to the owner.
