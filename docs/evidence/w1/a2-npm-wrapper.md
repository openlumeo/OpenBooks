# A2 npm wrapper: evidence

Slice A2 (npm-wrapper). Worktree `C:\Desktop\Lumeo\openbooks-ship-w1`, branch `ship/w1-p0-core`. Not committed, not pushed, not published. Size M. Input: `docs/evidence/w1/npm-packaging-audit.md`.

## What changed (all under `packages/js/`)

| Path | Change | Audit gap |
|---|---|---|
| `cli/package.json` | Removed the `postinstall` script and its `files` entry. Added `optionalDependencies` for the five platform packages, pinned `workspace:0.3.2`. | G1, G6 |
| `cli/scripts/postinstall.mjs` | Deleted. It ran pip on every install. | G6 |
| `openbooks-{win32-x64,darwin-arm64,darwin-x64,linux-x64,linux-arm64}/` | New skeletons: `package.json` (name, `0.3.2`, `os`, `cpu`, `libc` for Linux, `files: ["bin"]`, `license`, `publishConfig.access`) and `bin/.gitkeep`. No binary. | G1 |
| `pnpm-workspace.yaml` | Added `openbooks-*` so the platform packages are workspace members. | G1, G7 |
| `pnpm-lock.yaml` | +26 lines: five `link:` optional importers. Frozen install passes. | G7 |
| `cli/src/core/native.ts` (new) | `PLATFORM_PACKAGES`; `nativeBinary()` checks `OPENBOOKS_NATIVE`, then `createRequire().resolve(<pkg>/package.json)`, then `bin/openbooks-verify[.exe]`. | G5 |
| `cli/src/core/engine.ts` | Native pass first, per file. Exit 5 (`not_ported`) falls back to Python. No Python and a fallback needed gives `EngineError("not_ported")` with a hint. `native` option: a command, or `false` to skip. Retry matcher now `^(Cannot load the model checkpoint\|--model needs …)`. Exported `isMissingModelRefusal`. Verification extracted to `verifyLine`, shared by both engines. | G5, G9 |
| `cli/src/core/errors.ts` | `not_ported` kind. `INSTALL_HINT` says it installs the Python engine, with no pip step by hand. | G6 |
| `cli/src/core/index.ts` | Exports `nativeBinary`, `PLATFORM_PACKAGES`, `NATIVE_BINARY_ENV`. | |
| `cli/src/doctor/index.ts` | Without Python, a native binary gives `engine.native` pass and `engine.<kind>` warn. Otherwise fail, as before. The pip hint is now `npx -y @lumeo_hq/openbooks setup --force`. | G6 |
| `cli/src/mcp/operations.ts` | `INSTALL_FIX` says bank CSV needs no Python. | G6 |
| `cli/test/core/fake-engine.mjs` | The no-torch message is now the text `roles.py:216-218` emits. | G9 |
| `cli/test/core/fake-native.mjs` (new) | Test double for the native binary: modes `not_ported`, `usage`, `refusal_without_evidence`, `garbage`. | |
| `cli/test/core/native.test.ts` (new) | 29 tests: resolver, consistency of manifests with the resolver, retry matcher, native routing, doctor without Python. | |
| `cli/test/cli.test.ts` | The postinstall test is replaced by one asserting no lifecycle script. Unused `spawnSync` import removed. | |
| `package.json` (workspace root) | `license: Apache-2.0` (G8 license part). The cli already had it. | |

The Rust crate, `.github/`, and everything outside `packages/js/` were not touched.

## Verification

| Check | Command | Result |
|---|---|---|
| Baseline, before edits | `pnpm install --frozen-lockfile`; `npx vitest run` | Install passed. 25 tests failed in `cli/test/mcp/cli.test.ts` because `cli/dist` did not exist. After `npx tsc -p cli/tsconfig.json` those 25 passed. |
| Frozen install after edits | `pnpm install --frozen-lockfile` | Exit 0. Before the workspace change it failed with `ERR_PNPM_OUTDATED_LOCKFILE`, and `pnpm install` could not record the registry-only packages (404). |
| Typecheck, as CI runs it | `pnpm exec tsc -b`; `npx tsc -p cli/tsconfig.json` | Exit 0 both. |
| Full suite | `npx vitest run` in `packages/js` | 16 files passed, 1 skipped. 493 tests passed, 49 skipped, 0 failed. The skips are the existing real-Python gates. |
| New tests | `npx vitest run cli/test/core/native.test.ts --reporter=verbose` | 29 passed. |
| Retry regex on the real text | `node -e` with the `roles.py` string | Old pattern: false. New pattern: true. The old pattern never matched the real engine message. |
| Published manifest | `pnpm --filter @lumeo_hq/openbooks pack` into the package tree, then inspected `package/package.json` | `version` 0.3.2. `optionalDependencies` rewritten to `"0.3.2"` (no `workspace:`). No `scripts.postinstall`. `files` is `dist, schema, README.md, MCP.md`. `license` Apache-2.0. |
| Registry state | `npm view @lumeo_hq/openbooks-linux-x64 version` | 404. The platform packages are not published. |

## Not verified

- No `openbooks-verify` binary exists. The native path is tested only with `fake-native.mjs`. No real native run.
- The native CLI has no `evidence` key and no `engine-info`/`run --machine` contract (audit G3, G4). A native `ok` or `refused` result therefore fails validation and raises `bad_output`. This is deliberate (fail closed), and it means a platform package with a binary must not be published until the native adapter closes G3 and G4.
- `npm install` of the published wrapper with `optionalDependencies` that are not yet on the registry was not run. The audit's smoke plan covers it.
- The doctor native check tests presence only, not execution.
- No `npm install` or `npm pack` of a platform package. No CI run.

## Open issues and decisions for the DA

1. Fail-closed versus fallback on native contract failure. The current code raises `bad_output` if native output does not validate. The alternative is to fall back to Python when it is present. This is a design choice, so it is left open.
2. `scripts/check_versions.py` does not check the `optionalDependencies` pins (G7). `scripts/` is outside this slice.
3. `publish-npm.yml` already expects platform packages at `packages/js/openbooks-<platform>` and publishes them with `npm publish`, then the wrapper with `pnpm publish`. That matches this layout, and the `workspace:` pins are rewritten by pnpm (verified above). The workflow was not edited.
4. Repo owner conflict (reported, not fixed). `cli/package.json` `repository` and `bugs` use `Sagexd08`. `homepage` is `books.openlumeo.com`. `server.json:5-6` uses `Sagexd08`. `README.md`, `MCP.md` and `pyproject.toml:25` use `openlumeo`. `mcpName` is `io.github.Sagexd08/openbooks-mcp`.
5. `README.md` and `MCP.md` still say Python 3.11 is required. That stays true until a native binary ships.
6. The retry now fires on any `Cannot load the model checkpoint` refusal, not only the missing-torch case. It drops only the optional model cross-check, as before. A narrower pattern is possible if the DA wants it.
7. Existing 0.3.2 users who relied on the install-time Python setup must now run `openbooks setup` by hand. This is the intended change (audit D3).
8. Signing, musl, and win32-arm64 remain open (audit G12, G13, D2).
