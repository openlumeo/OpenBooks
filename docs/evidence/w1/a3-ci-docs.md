# A3 ci-docs: evidence

Date: 2026-12-20. Branch: ship/w1-p0-core. Size: S. Scope: `.github/workflows/**`, `scripts/check_versions.py`, `web/content/docs/**`, this file. Nothing committed, pushed, triggered, built, or published. No npm, pnpm, or cargo command ran. No `.env` file was opened.

## Files changed

| Path | Change |
|---|---|
| `.github/workflows/build-native.yml` | New. `workflow_call` and `workflow_dispatch`. Matrix of five rows, Rust 1.80, `cargo build --release --locked --target <t>` in `packages/rust/openbooks-verify`, uploads `openbooks-<platform>`. |
| `.github/workflows/publish-npm.yml` | Rewritten around the existing steps. Jobs: `ci` (calls ci.yml), `native` (calls build-native.yml), `publish`. Platform packages publish before the wrapper. New `dry_run` input, default true. Header comments and permissions kept. |
| `.github/workflows/ci.yml` | One line added: `workflow_call:` under `on:`. Nothing else changed. |
| `scripts/check_versions.py` | Added the optionalDependencies block (pins equal wrapper version; each platform package has `packages/js/<name>/package.json` with the same name). |
| `web/content/docs/formats.mdx` | Added the `bank_csv_signed.v1` row. Replaced the `bank_statement_pdf.v1` layout cell. Added a "Native verifier coverage" section. |

## Decisions taken (inside the brief)

- Artifact names are `openbooks-<platform>` (for example `openbooks-linux-x64`). The npm package name is `@lumeo_hq/openbooks-<platform>`; a `/` is not allowed in an artifact name.
- Platform package directory convention: `packages/js/openbooks-<platform>/`. check_versions.py and the publish job both use it. Slice A2 must create packages in this layout.
- Platform packages publish with `npm publish` from their own directory. `packages/js/pnpm-workspace.yaml` lists only `cli`, and that file is outside this slice.
- `dry_run` applies to `workflow_dispatch` only. Tag pushes always publish, as before. `native` and `publish` run on tag pushes, or on `main` with `publish=true`, as before.
- `bank_statement_pdf.v1` is not a registered layout. `KNOWN_LAYOUTS` (`packages/py/openbooks/src/openbooks/core/registry.py:95-109`) has no such entry. `statements/pdf_front.py:541` writes `bank_statement_pdf.v1` or `bank_statement_pdf.cdm.v1`. The docs cell now says "Not a registered layout". The `.cdm.v1` identifier is not documented.
- `bank_csv_signed.v1` row, from `SIGNED_BANK_ROLES` and `DIRECTION_HEADERS` (registry.py:46-52, 68-78): one date, description, amount and balance column, and no debit, credit or direction column.

## Validation

| Check | Command | Result |
|---|---|---|
| YAML parses (3 files) | `python -B` with pyyaml 6.0.3 | OK for build-native.yml (jobs `build`), publish-npm.yml (`ci`, `native`, `publish`; `native` needs `ci`; `publish` needs `ci` and `native`), ci.yml (`workflow_call` present) |
| Matrix rows | same | win32-x64/windows-latest, darwin-arm64/macos-14, darwin-x64/macos-13, linux-x64/ubuntu-latest, linux-arm64/ubuntu-24.04-arm |
| Python parses | `ast.parse` on check_versions.py | OK |
| Version check, real tree | `python -B scripts/check_versions.py` | exit 1: `engine 0.2.1 \| npm 0.3.2` then `ERROR: packages/js/cli/package.json has no optionalDependencies: the platform packages are not pinned`. Expected until A2 lands. |
| Version check, negative fixture | temp tree at `C:\tmp\cvtest-a3-1797764547` (outside the repo) | exit 1. Reports a missing manifest for `@lumeo_hq/openbooks-darwin-arm64` and a version mismatch for `@lumeo_hq/openbooks-linux-x64` (`0.3.1`, expected `0.3.2`). |
| Version check, positive fixture | same tree, one correctly pinned platform package | exit 0 |
| Docs table shape | count of `\|` per table row in formats.mdx | every table row has 4 pipes (3 columns) |
| Banned-term scan | grep of touched files for the three banned terms | no matches |
| Comment markers | grep of added lines for `#` | only `## Native verifier coverage` (a heading) |

actionlint is not installed, so workflow expressions and action inputs were checked by reading, not by a linter.

## Not verified

- `build-native.yml` was not run. `cargo build --locked` depends on `packages/rust/openbooks-verify/Cargo.lock`. That file is staged in this worktree's index by another slice, and its content was not checked.
- Runner labels `ubuntu-24.04-arm`, `macos-13` and `macos-14` were not checked against GitHub's current list. `dtolnay/rust-toolchain@master` with `toolchain: "1.80"` was not run.
- The reusable `ci.yml` call from `publish-npm.yml`, the artifact download, and the `npm publish --dry-run` path were not run.
- The docs sentence "covers bank_csv.v1 and bank_csv_signed.v1 only" is the brief's claim. It describes a binary that is not on the ship branch. Parity was not re-run here.

## Open issues for the DA

1. `check_versions.py` fails on this branch until A2 adds `optionalDependencies` and the platform directories. The same failure turns the `versions` job in ci.yml red on `feat/**` pushes and PRs.
2. Adding `optionalDependencies` changes `packages/js/cli/package.json`. `pnpm install --frozen-lockfile` (ci.yml `js` job and publish job) will fail until the lockfile is regenerated. The platform packages are also not in `pnpm-workspace.yaml`, so pnpm may try to resolve them from the registry. A2 owns both.
3. The platform list appears twice: the build-native matrix and the publish loop in publish-npm.yml. Changing one needs the other.
4. Decide whether the "Native verifier coverage" sentence ships before the binary does.
5. Decide whether to document `bank_statement_pdf.cdm.v1` (claim 8, open item 4).
6. The index of this worktree already holds staged files from another slice (`.gitignore`, `docs/evidence/native-engine/**`, `packages/rust/openbooks-verify/**`, `tests/native-parity/**`). An untracked `skills/` directory also appeared during this run. I did not stage, edit, or remove any of them. Any commit for this slice needs path-scoped staging.
7. The publish job still runs tsc and vitest after `ci` has run them. I kept them as the existing gate. Tag releases now take the full CI time before publish.
