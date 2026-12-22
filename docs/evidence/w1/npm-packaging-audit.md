# npm packaging audit: `npm install @lumeo_hq/openbooks` with no Python, pip or Rust

Date: 2026-12-20. Size: M. Mode: read-only audit.
Ship: `ship/w1-p0-core` at `79c9047`. Native: `feat/native-engine` at `df5409d`. Merge base `051a7a5`. Ship has 22 commits the native branch lacks; native has 2 (`11d0c18`, `df5409d`) the ship lacks.

## Method and limits

Only read commands ran: `git show`, `git ls-tree`, `git grep`, `git diff --name-status`, `git log`, `git merge-base`, and `grep`/`sed` on `git show` output. The worktree was not checked out, built, tested, installed, packed or published. No `.env` file was opened. No `cargo`, `npm` or Python engine command ran. "Static" means read from source and not executed. Registry state (npm, PyPI) was not queried.

## Verdict

Not reachable on this branch. `npm install` today runs a postinstall that creates a venv and pip-installs the `openbooks~=0.2.0` engine from PyPI. Every verify call (CLI and MCP) shells out to that Python engine. No platform binary exists. The native crate covers 2 of 11 statement layouts and none of the document frontend, OFX, MT940, camt.053 or the tax and gateway layouts. Its output has no `evidence` key, which the wrapper's schema requires. A "no Python" install can honestly cover bank CSV only, unless the decision is to ship a frozen Python engine per platform.

## 1. Current wrapper on ship

| Item | Location | Finding |
|---|---|---|
| Name, version | `packages/js/cli/package.json:2-3` | `@lumeo_hq/openbooks` 0.3.2, Apache-2.0 (`:29`). |
| Bins | `package.json:40-42` | `openbooks` to `./dist/cli.js`; `openbooks-mcp` to `./dist/mcp/cli.js`. |
| Engine series | `package.json:36-37` | `"openbooks": {"engine": "0.2"}`, which sets the pip range `~=0.2.0` (`install-engine.ts:34`). |
| optionalDependencies, os, cpu | `package.json` | None. No platform packages exist. |
| postinstall | `package.json:90`; `scripts/postinstall.mjs:9-27` | Runs on every non-local, non-npx install. Creates a venv and pip-installs from PyPI. Exits 0 on every path, so npm succeeds with no engine. |
| Python discovery | `src/core/discover.ts:49-59`, `:78-95` | Candidates: `OPENBOOKS_PYTHON`, `./.venv`, `~/.openbooks/engine`, `python3`/`python` or `py -3`. Probe: `python -m openbooks engine-info`. |
| Venv and pip | `src/install-engine.ts:68-92` (venv at `:78`), `:123` | `python -m venv`, then `python -m pip install ... openbooks~=0.2.0`. |
| Run | `src/core/engine.ts:244` | `[python, -m, openbooks, run, --machine, --out, DIR, flags..., files...]`. |
| Doctor | `src/doctor/index.ts:53`, `:61` | `python -m openbooks doctor --json [--deep]`. |
| MCP | `src/mcp/operations.ts:365` | Verify calls `runFile` into Python. The MCP layer is JS (`@modelcontextprotocol/sdk`). |
| Output validation | `src/core/engine.ts:280`, `:288` | Each released doc passes `validateDocument` (openbooks.v1). Each refusal passes `validateRefusal`. |
| User hints | `src/core/errors.ts:22`; `src/core/home.ts:46`; `src/mcp/operations.ts:34-35` | Every hint says `setup` and "Python environment". |

Python shell-outs on the JS side: discover probe, install-engine version probe (`-c`), `-m venv`, `-m pip install`, engine run, doctor. All use `shell:false` and `isolated:true` (`core/spawn.ts`).

Python engine dependencies (`packages/py/openbooks/pyproject.toml`):
- Base install: `jsonschema`, `jsonschema-rs`, `openpyxl`, `pypdfium2` (`:15`). Comment at `:13-14` says the base reads PDFs with a text layer.
- Extra `scan` (`:19`): easyocr, torch>=2.6, pillow, numpy, onnxruntime.
- Extra `v3-scan`: numpy, pillow, opencv-python-headless.
- Extra `ocria`: liteparse. Extra `office`: odfpy, lumeo-docx/xlsx/pptx, python-pptx.
- Entry points: 11 layouts, 3 sniffers (ofx, mt940, camt053), 1 frontend (`document`, PDF and images), 6 gates.
- External binary: Tesseract via subprocess (`statements/ocr_providers.py:221-238`, `perception/tesseract.py`, `perception/table.py`). Cloud OCR: LlamaParse API (`statements/llamaparse.py:28`).
- Rust extension `_openbooks_ml` (pyo3): `statements/encoder.py:22`, `statements/rust_inference.py:37`. Built only in ship CI's `full` job on Linux.

## 2. What the native crate covers

Source: `feat/native-engine:packages/rust/openbooks-verify`, PORTING.md (author's claims, re-run here: no).

| Surface | Python engine (ship) | openbooks-verify (native) |
|---|---|---|
| bank_csv.v1, bank_csv_signed.v1 | Yes | Yes (`bank.rs`, `parse_bank`) |
| stripe, razorpay, paypal, wise (gateways) | Yes | Detected in `LAYOUT_ORDER` (`layout.rs:221-224`), then NotPorted (PORTING §3) |
| form_1099b, tds_26as, ais, fira, trial_balance (tax) | Yes | NotPorted |
| OFX, MT940, camt.053 | Yes (sniffers) | NotPorted (`layout.rs:266-272`, confirmed) |
| PDF, images, scans, OCR, roles model | Yes (`document` frontend) | NotPorted by extension (`process.rs:46-52`, PORTING §3) |
| XLSX, DOCX, ODS | Yes (`office` extra) | NotPorted |
| engine-info, doctor, link, report, eval | Yes | No. `main.rs` takes only `FILE [flags]` (`main.rs:27`, `parse_args`). |
| Plugin discovery | Yes (entry points) | No (PORTING §1, `registry.py` skipped) |

Output contract. The openbooks.v1 schema requires top-level `schema_version`, `status`, `file`, `data`, `evidence`, `assertions` (`packages/js/cli/schema/openbooks.v1.schema.json`, `required`). Native `process::run` builds `schema_version`, `status`, `file`, `data`, `assertions`, `verification`, `coverage` (PORTING §3). A search of native `src/` finds no `evidence` output key. NotPorted returns `{"status":"not_ported"}` with exit 5 (`main.rs:79-83`), which the schema does not allow.

## 3. Contract a native engine must satisfy

The wrapper expects these from any engine (`engine.ts`, `discover.ts`):
1. `engine-info` prints JSON with `name`, `version`, `schema_version` = `openbooks.v1`, `layout_api` = 1, `python` (string), `layouts[]`, `known_layouts[{id,distribution}]`, `frontends[]`, `linker` (bool), optional `max_local_file_bytes`. Checked at `discover.ts:65-76`.
2. `run --machine --out DIR [--currency C] [--opening N] [--account A] [--allow-derived-opening] [--date-order dmy|mdy] [--no-ocr] [--model] [--large-local] FILES`. Writes `DIR/<sha256>.json` per input. Prints one JSON line per input: `{file, status: ok|refused, code, output, internal?}`. Exit 0 if all ok, 1 if any refused, anything else is `engine_fault` (`engine.ts:252-262`). Line count must equal input count (`:257`).
3. `--model` is pushed unless `model: false` (`engine.ts:87`). A native engine must accept and ignore it, or refuse with `UNSUPPORTED_INPUT` and a message starting `--model needs PyTorch` or `--model needs the model assets` (`engine.ts:193`). That is the only trigger for the retry without `--model` (`engine.ts:205`).
4. Released docs: pass openbooks.v1; every assertion passed; at least one independent; `file.sha256` and `file.name` match the input (`engine.ts:281-285`).
5. Refusal docs: pass the refusal schema; `error.file_sha256` matches; `error.code` matches the line; `internal` agrees (`engine.ts:287-292`).
6. `doctor --json` returns `openbooks.doctor.v1` (`doctor/index.ts:61`).

## 4. Ship-branch defect: the model retry never fires on a base install

Static trace, not run.
- `engine.ts:193` matches only `^--model needs (PyTorch|the model assets)`.
- Default flags push `--model` (`engine.ts:87`), so PDFs and images through the `document` frontend run with `p.model` true.
- `pdf_front.py:529` does `from .roles import RoleModel`. `roles.py` imports torch lazily (`roles.py:207`, `:224`), so this import succeeds without torch. The refusal at `pdf_front.py:531` ("--model needs a working PyTorch installation") is not reached on a base install.
- `pdf_front.py:532` calls `RoleModel.load()`. `_build` falls through to `import torch` inside a `try` (`roles.py:206-217`). `except Exception` raises `ModelUnavailable("Cannot load the model checkpoint (ModuleNotFoundError). Check roles_head.pt and the PyTorch installation.")` (`roles.py:216-218`). `ModelUnavailable` is an `UNSUPPORTED_INPUT` `Refusal` (`assets.py:17-21`).
- That message does not start with `--model needs`, so `MISSING_MODEL` does not match and there is no retry. The user gets an `UNSUPPORTED_INPUT` refusal for every PDF or image on a base install.
- The JS test fixture `test/core/fake-engine.mjs:34` emits `--model needs PyTorch (torch is missing)`, a string the engine never emits. The unit test passes against the fake and misses the real path. The JS CI job uses CSV inputs only (`ci.yml`, `js` job).
- Check to run: base venv without torch, then `openbooks run <text-layer.pdf>` with and without `model: false` in the library. Predicted: refusal, then release.

## 5. Gap list, ranked

| # | Sev | Gap | Evidence |
|---|---|---|---|
| G1 | Blocker | No platform binaries or packages. Needed: `@lumeo_hq/openbooks-{win32-x64,darwin-arm64,darwin-x64,linux-x64,linux-arm64}`, each with `os`, `cpu`, `bin/openbooks-verify[.exe]`, license. Wrapper needs `optionalDependencies` pinned to the same version. | `package.json` has none |
| G2 | Blocker | Scope. 2 of 11 layouts, 0 of 3 sniffers, 0 of the document frontend, no doctor. Decision needed (section 8, D1). | Section 2 |
| G3 | Blocker | No adapter for the contract. `main.rs` has no `engine-info`, `doctor`, `run --machine --out`, `<sha>.json` naming, machine lines or the `--model` refusal text. | Section 3 |
| G4 | Blocker | Output lacks `evidence` (required). Also `assertions[].independent` and `verification` need checking against the wrapper's validator. | Schema `required`; PORTING §3 |
| G5 | High | Resolver assumes Python. `Engine.python: string[]`, `engineCommand` appends `-m module`, `probe` runs `-m`. Add a native kind: resolve `${pkg}/package.json` with `createRequire(import.meta.url)`, map `process.platform-process.arch`, use the absolute path (never PATH), skip Python probes, keep `OPENBOOKS_PYTHON` as opt-in. | `discover.ts:31-33`, `:49-59`, `:78-95` |
| G6 | High | postinstall and install-engine must not run for native installs. Messages `INSTALL_HINT`, `SETUP_COMMAND`, `INSTALL_FIX`, doctor `pip install` hint still say Python. | `postinstall.mjs:9-27`; `errors.ts:22`; `home.ts:46`; `operations.ts:34-35`; `doctor/index.ts:64` |
| G7 | High | Publish pipeline. `publish-npm.yml` is ubuntu-only, has no matrix, publishes only the wrapper, and installs Python (`:23`, `:41`, `:58`). Needs a per-target build, artifact upload, platform packages published before the wrapper, and `check_versions.py` extended to check `optionalDependencies` pins (today it checks only cli and server.json). `ci.yml:5` triggers on branches only, so a `js-v*` tag does not run ci. | `publish-npm.yml`; `scripts/check_versions.py` |
| G8 | High | Metadata. Repo owner conflicts: `package.json:30-32` and `server.json:5-6` (Sagexd08); README, MCP.md, homepage and `pyproject.toml:25` (openlumeo). `mcpName` is `io.github.Sagexd08/openbooks-mcp` (`package.json:35`). The `openlumeo/openbooks-mcp` package in the brief does not exist on ship. The MCP server ships as the `openbooks-mcp` bin of `@lumeo_hq/openbooks`. Docs also cite a separate `@lumeo_hq/openbooks-mcp` (registry state not checked). | As listed |
| G9 | High | Ship defect, section 4. Fix by matching the real engine text or, better, a stable machine code for missing torch that the wrapper retries on. | `engine.ts:193`; `roles.py:216-218` |
| G10 | Medium | OCR needs a Tesseract binary on the user's machine; cloud OCR calls an external API. A native path must refuse or bundle these. | `ocr_providers.py:221-238`; `llamaparse.py:28` |
| G11 | Medium | Merge hazard. `feat/native-engine` is not a fast-forward. A whole-branch merge deletes `docs/SHIPPING-ERP.md` and `docs/evidence/v3-frozen-replay-baseline.json`, and changes `.gitignore`. Use a path-scoped cherry-pick (section 7). | `git diff --name-status HEAD feat/native-engine` |
| G12 | Medium | Platform list excludes musl (Alpine) and win32-arm64. Decision. | Brief list |
| G13 | Medium | Code signing (Windows, macOS notarization) for shipped binaries. Not in repo. Whether npm-delivered binaries need it is not verified. | Not present |
| G14 | Low | Rust toolchain is needed only in CI (MSRV 1.80, `Cargo.lock` present, `--locked`). Users need none. | native `Cargo.toml` |

Build matrix (per target, CI only):

| Target | Runner (verify label) | Rust target | Artifact |
|---|---|---|---|
| win32-x64 | windows-latest | x86_64-pc-windows-msvc | openbooks-verify.exe |
| darwin-arm64 | macos-14 | aarch64-apple-darwin | openbooks-verify |
| darwin-x64 | macos-13, or cross from macos-14 | x86_64-apple-darwin | openbooks-verify |
| linux-x64 | ubuntu-22.04 (older glibc floor) | x86_64-unknown-linux-gnu | openbooks-verify |
| linux-arm64 | ubuntu-22.04-arm, or cross | aarch64-unknown-linux-gnu | openbooks-verify |

Steps per cell: checkout; Rust toolchain 1.80 with target; `cargo test --locked` and `cargo build --release --locked --target <t>` in `packages/rust/openbooks-verify`; parity run with Python (CI only): `PYTHONPATH=packages/py/openbooks/src python tests/native-parity/csv/run_differential.py`; once the adapter exists, the wrapper's vitest against the binary; linkage check (`objdump -T` for glibc floor on linux, `dumpbin /dependents` on Windows, `otool -L` on macOS); upload artifact. Runner labels were not checked against GitHub's current list.

Bin resolution (proposed, not applied):

```
const PLATFORM_PACKAGES: Record<string, string> = {
  "win32-x64": "@lumeo_hq/openbooks-win32-x64",
  "darwin-arm64": "@lumeo_hq/openbooks-darwin-arm64",
  "darwin-x64": "@lumeo_hq/openbooks-darwin-x64",
  "linux-x64": "@lumeo_hq/openbooks-linux-x64",
  "linux-arm64": "@lumeo_hq/openbooks-linux-arm64",
};
```

Then `nativeEngine()`: look up `${process.platform}-${process.arch}`, `createRequire(import.meta.url).resolve(\`${pkg}/package.json\`)`, join `bin/openbooks-verify[.exe]`, return it only if it exists. `discover` tries it first and skips every Python candidate. `engineCommand` returns `[exe]` for that kind. Keep `--python` and `OPENBOOKS_PYTHON` as explicit opt-ins.

## 6. Smoke test plan (not executed)

Location: `C:\tmp\openbooks-smoke` (a listed working directory; `/c/tmp/openbooks-smoke` in Git Bash).
1. Fresh directory; `npm init -y`; empty npm cache via `npm_config_cache` in the same directory.
2. PATH: keep only the node/npm directory and the system directories. Exclude `py` launcher and `WindowsApps` Python stubs. Assert empty output from `command -v python python3 py pip pip3 cargo rustc`. Unset `OPENBOOKS_PYTHON` and `CI`. Set `OPENBOOKS_HOME` to an empty new directory.
3. `npm pack` the wrapper and the host platform package in the build job; `npm install ./wrapper.tgz ./platform.tgz`. Assert exit 0, no `pip` in the npm log, no `python` spawn, and `node_modules/@lumeo_hq/openbooks-<plat>/bin/openbooks-verify[.exe]` present.
4. `npx openbooks --help`; `npx openbooks doctor --json`. Assert exit 0 and an `openbooks.doctor.v1` report with the engine check passing.
5. Bank CSV fixtures from `tests/native-parity/csv/`: `balanced_ok.csv` gives status ok (exit 0); `tamper_one_cent.csv` gives refused `BALANCE_MISMATCH` (exit 1). The wrapper's own schema validation runs on each.
6. An unsupported input (PDF, XLSX) gives a schema-valid refusal or a documented not-supported result. A crash fails.
7. MCP: a Node client using `@modelcontextprotocol/sdk` (not the Python harness) talks over stdio to `openbooks-mcp`: initialize, tools/list, verify `balanced_ok.csv`, assert released. Any spawn of `python` becomes ENOENT under step 2's PATH.
8. Negative controls: (a) add a `python.cmd` shim that exits 9 to PATH and confirm steps 4 to 5 still pass; (b) run steps 3 to 5 against the current ship build and confirm it fails at install or first run, which proves the gap.
9. Remove the directory. Run on win32-x64, darwin-arm64 and linux-x64 in CI; darwin-x64 and linux-arm64 via the matrix.

## 7. Merge plan for feat/native-engine (not performed)

Path-scoped only, from `feat/native-engine`:
- `packages/rust/openbooks-verify/**` (19 added paths; includes `Cargo.lock`).
- `tests/native-parity/**` (29 added files).
- `docs/evidence/native-engine/**` (9 added files; `montecarlo-rows.json` is 19,127 lines and `unit.json` 16,841 lines, so review before taking).
- The `.gitignore` hunk adding `target/` (the only `M` file).
- Do not take `docs/SHIPPING-ERP.md` or `docs/evidence/v3-frozen-replay-baseline.json`. Native deletes both relative to ship.
- `11d0c18` and `df5409d` touch only the paths above (`git show --stat`). `git cherry-pick` of those two commits, or `git checkout feat/native-engine -- <paths>`, is clean. No path name collides with ship (`git ls-tree`).

## 8. Decisions for the DA (needs-judgment)

- D1. What "no Python" means. (a) Native CSV-only path plus typed refusals for everything else, with the Python engine kept for the rest. (b) Port the remaining layouts and document path to Rust. (c) Ship a frozen Python engine per platform (PyInstaller or Nuitka). Option (c) removes the user's Python requirement but not Python code. Its size is not measured.
- D2. Platform list: musl, win32-arm64.
- D3. Whether the section 4 fix goes into this branch. It affects 0.3.2 installs today.
- D4. Repo owner of record (Sagexd08 or openlumeo) before any publish.
- D5. Signing and notarization policy.

## 9. Not verified

- Nothing was built, run, installed, packed or published.
- The native test and parity results (PORTING §5: `cargo test` 5 passed, 12/12 parity, 500/500 Monte Carlo) are the author's report and were not re-run here.
- Section 4 is static; the run check is listed there.
- Registry state: npm versions, PyPI `openbooks` versions, existence of `@lumeo_hq/openbooks-mcp`.
- Runner labels, binary size, linkage, signing needs.
- Native `evidence` absence was checked by grep of `src/` for the key, not by running the binary.

## Commands run (read-only)

`git rev-parse`, `git status --short`, `git ls-tree -r HEAD --name-only` (with path filters), `git show HEAD:<path>` and `git show feat/native-engine:<path>` for manifests, source, workflows and PORTING.md, `git merge-base`, `git merge-base --is-ancestor`, `git rev-list --count`, `git log --oneline`, `git diff --name-status` and `--stat`, `git grep` for runners, Python imports, subprocess calls and repo URLs, and `grep -n` for line numbers. Plus one `node -e` regex test against two strings (no repo file touched).
