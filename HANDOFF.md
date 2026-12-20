# OpenBooks ML pipeline

## Local production verification, 2026-12-20

- Base 4b247a4. Local changes only. Review links reach every file. The API key screen is available at /app/settings/api.
- Sample releases require printed opening evidence. The quickstart demonstrates a conflicting override and a matching override. The npm 0.3.1 sample still refused against this engine. Reconcile the published package with the local 0.3.0 source before a new release.
- The second benchmark set keeps the original scoring set available. Replayed 36 tasks, including refusal for OFX with insufficient evidence. Built and checked the download ZIP and wheel.
- Production webpack build, 72 local HTTP destinations, 70 synthetic inference cases, and 14 MCP checks repeated three times passed. Browser uploads used the local engine directly. Key UI used mocked API responses.
- Before rollout, verify Neon Auth, migrations 001?005, the pooled limiter, actual key lifecycle, upload gateway, retention if enabled, and the target Rust ONNX container. See deploy/README.md and web/.env.example. No deployment or registry publish performed.


## OCRia production hotfix (2026-12-04)

- Inference image `ocria-receipt-20261204-d4e7add` contains the receipt-method normalization. Rollback image `ocria-nano-d3423-20261203-v3` is retained. The sidecar, private live service, and public website released eight exact scanned transactions and refused a one-paisa alteration.
- [PR #25](https://github.com/openlumeo/OpenBooks/pull/25#issuecomment-7388939361) has the folder-driver changes and Krishnendu review tag. [PR #27](https://github.com/openlumeo/OpenBooks/pull/27) has opt-in native Rust RoleNet inference and row features, training-cache provenance and drift checks.
- [Plan and measurements](docs/superpowers/plans/2026-12-03-rust-ml-statement-parsing.md). Model-enabled latency, Rust training and remaining feature preparation, Linux native deployment, the consented bank-issued holdout, and broader CI remain open.

## Slice 1 complete

- Reproduced the shipped RoleNet synthetic baseline with its saved calibration. See [the model audit](docs/MODEL.md#shipped-baseline-audit).
- Training and rescoring now report per-role support, coverage, correct commitments, and false amount commitments from non-amount tokens. The rescore records artifact and corpus hashes plus runtime details.
- The shifted baseline committed 2,351 correct balances and zero debits or credits. The token gate accepted a constructed report with 100% abstention.
- Targeted verification passed 11 tests. The shipped model and calibration were kept in place.

## Slice 2

- Token gate implemented. It requires exact split fingerprints, consistent counts, and at least 1% correct commitment recall per debit and credit on each split, with the shipped counts as a floor. The shipped baseline has zero false amounts on both splits and sets the error ceiling.
- `gpu-full-01` failed the token gate on the same cache. It made zero debit or credit commitments and one false amount commitment on test. Both models released 24/24 expected releases with zero false releases on the 64-case synthetic suite without OCR scans. Run reports are under `out/roles/slice2/`.
- Froze and scored [independent synthetic holdout 01](docs/ROLE_HOLDOUT.md#independent-synthetic-holdout-01). It contains three publisher-supplied originals with 54 reconciled transactions and one one-paisa balance alteration per original. The 435 development PDFs are excluded from scoring.
- The original holdout run refused all six files. After fixing PDF glyph grouping and balance labels above the table, both bundles released all three originals with 54 of 54 exact matches per field, refused all three altered copies, and made zero false releases. The manifest stayed fixed. This cohort is now regression evidence for the parser change.
- `gpu-full-01` still fails the token gate. Keep the shipped bundle.
- The one bounded replacement run, `gpu-wide-families-12e`, trained for 12 epochs on the cached wide and three-family splits. It passed both file checks but failed the unchanged token gate: shifted coverage was 96.32%, neither debit nor credit committed correctly on shifted layouts, and false amount commitments increased.
- The frozen cohort is regression evidence for these layouts. Independent, consented redacted customer statements and second-reviewer adjudication remain open for production qualification.

## Arithmetic pipeline

- For a fully headerless PDF or scan, RoleNet proposes token roles and the resolver searches for a unique complete balance chain. A typed refusal covers unresolved or multiple readings. The standard proof, field evidence, and schema gate still determine release.
- On 60 synthetic headerless PDFs, exact releases rose from 45 to 52 with the shipped int8 bundle. Both runs made zero false releases. See [model architecture and results](docs/MODEL.md#2-where-it-sits-in-the-pipeline).
- [Shifted direction experiment](docs/ROLE_HOLDOUT.md#shifted-direction-research): calibration alone recovered coverage with zero shifted direction commitments. On a fresh 48-document shift split, arithmetic proof raised correct commitments to 130 debit and 230 credit with zero wrong amounts. The proof-only ablation matched the learned head. The original promotion gate and shipped artifacts are still in place.

## Replay cache handoff

- [Build and verify instructions](docs/MODEL.md#6-training-and-shipping). New synthetic caches retain the extracted words, geometry, and labels alongside their token pickle.
- The [PDFium smoke report](out/roles/replay-cache-text-01/verification-current.json) rebuilt 147 windows and replayed 324 proof direction assignments with zero label mismatches. The normal shipped-model rescore used the same split fingerprints.
- The [historical text-layer backfill](out/roles/replay-cache-legacy-native-01/verification-current.json) reconstructed 1,800 documents and matched all 2,196 regenerated windows against ordered prefixes of the original cache. This covers 282 of 353 ordinary test windows and 182 of 246 shifted windows. Proof replay made 6,496 direction assignments with zero label mismatches. The local reconstruction runner is `out/roles/try_legacy_text_replay.py`.
- Historical EasyOCR probes did not reproduce the legacy scan fingerprints. The [versioned OCR rebuild](out/roles/replay-cache-ocr-v2/verification.json) regenerated all 330 scans, saved evidence for 404 replacement OCR windows, and verified all 2,600 windows including the 2,196 exact original text-layer windows. Keep the original corpus and its verdict with their original fingerprints.
- The [v2 token gate](out/roles/replay-cache-ocr-v2/token-verdict.txt) rejected `gpu-wide-families-12e` after both bundles were rescored on identical splits. Shifted coverage was 96.36%, and the candidate had two wrong amount commitments on the ordinary test.
- The [v2 proof replay](out/roles/replay-cache-ocr-v2/proof-score.json) passed the token criteria with the shipped model, yielding 854 correct shifted debits and 1,179 credits, 98.82% shifted coverage, and zero wrong amounts. It yielded 967 correct commitments across the ordinary and shifted OCR splits. This was an offline proof evaluation. Production weights and role serving remain as shipped.

## Large-file pipeline and production sign-in

- A synthetic statement PDF released at the exact size boundaries through local Next.js and the engine (2 GiB, 13.23 s through job polling), the npm CLI (2 GiB, 7.08 s), and stdio MCP (4 GiB, 9.92 s). Sparse fixtures used 128 KiB each on disk. The web engine used one temporary upload copy.
- Tesseract 5.4.0 recovered `500.00`, `200.50`, and `4.50` from a synthetic scan. A one-cent balance change returned `BALANCE_MISMATCH`. Text parsers retain the 64 MiB limit. The capacity test covers PDF bytes with a small transaction count.
- The public website deploys as a Cloudflare Worker from `web/` via OpenNext. The 2 GiB upload path remains on the repository's self-hosted Next.js and Caddy deployment.
- On 2026-11-28, production Neon Auth returned `INVALID_ORIGIN` for email and `INVALID_CALLBACKURL` for Google. Review Trusted Domains on the production branch for `https://books.openlumeo.com`.
- After the domain update, the production Google endpoint returned an OAuth redirect and the email endpoint rejected a deliberately invalid address as `INVALID_EMAIL`.
- The workspace now checks both the per-file text limit and combined run limit before upload and displays sizes at or above 1 GiB in GiB.

## Retained originals handoff (2026-12-03)

- Branch: `feat/retained-originals-handoff`; commit: `8cf1bce`.
- Draft PR: https://github.com/openlumeo/OpenBooks/pull/26. Assigned to and review requested from `@debojyoti-dev` and `@ROHIT8759`.
- Detailed architecture, runtime configuration, key rotation, API contract, remaining implementation tasks, and acceptance checks: [deploy/RETENTION_HANDOFF.md](deploy/RETENTION_HANDOFF.md).
- Implemented: streaming AES-256-GCM at-rest encryption; current/old-key decryption by embedded key ID; session-derived owner scoping for listing and download; tag verification before plaintext delivery; rate limiting; optional Compose/image wiring; expiry-worker documentation.
- Verified: 10 Python retention tests, 3 web route tests, Ruff, and web TypeScript typecheck pass.
- Still open for PR owners: saved-originals workspace UI; isolated full-flow integration covering upload/list/download/owner denial/tampering/rotation/expiry retries; explicit plan for legacy plaintext objects; retention-enabled image build and disposable storage/database smoke test.
- Do not enable retention on a live deployment until the timer, database migration, credentials, key storage, and disposable end-to-end flow are verified. Existing pre-encryption objects remain plaintext until expired, deleted, or explicitly migrated.

## 2026-12-09 scoped review agents

Project roles: scoped-reviewer (read-only) and scoped-refactorer (workspace-write), GPT-6.2 Sol at low effort. Re-run the six-case reviewer check with python harness/bench/review_smoke.py. Initial run classified 3/3 seeded defects and 3/3 controls correctly. Repository-scale performance remains unmeasured. Risk-coverage candidate selection now streams its input.

## 2026-12-12 v1 HTTP API

- Added shared response request IDs across v1 handlers, including errors and rate limits. Run requests forward the same ID to the engine.
- Deduplicated usage and billing reads; API settings display actionable server errors with request IDs. HTTP API docs describe IDs and Idempotency-Key behavior (24-hour retention, 409 responses, no response replay).
- Focused web tests: request ID, v1 run, and key lifecycle suites pass (10 tests); TypeScript typecheck passes.

## 2026-12-14 • opt-in chain experiment

- See [audit, evidence and release gates](docs/v3-chain.md). Root pytest 262 passed, 9 skipped, 1 expected failure. Local synthetic Tesseract retry passed.
- Frozen 20-scan native and Tesseract baselines both refused all. No v3 document coverage claim. No deployment or training.
- Reconcile the separate feat/v3-closed-loop worktree before integration. Next build independently checked page-to-cell extraction and PDF quarantine. Keep the flag off.

## 2026-12-14 • full-scan development benchmark

- [Results and usage](docs/v3-scans.md). Ported the other worktree's CSV and command behavior into the active checked solver. Left its files intact.
- Both research PDFs reviewed. Image-only preflight, two INR layouts, blind retries and per-row scoring implemented. Python suite 284 passed, 9 skipped, 1 expected failure.
- 19/20 exact financial projections and 3,246/3,254 exact rows. All 20 refused. All 20 label sets have nonzero net residuals, with 448 broken transitions.
- Preserve this negative corpus. Obtain separately reconciled positive statements before measuring safe coverage. Keep v3 offline and disabled by default.

## 2026-12-14 • independent positive and refusal controls

- [Two-cohort benchmark](docs/v3-cohorts.md). Frozen synthetic positives released 20/20 with zero wrong, 590/590 rows. Original 20 refused as required with 54 blind rereads.
- Run scripts/v3_positive.py before scripts/v3_benchmark.py --cohort positive. Use --cohort refusal for Agami. No changes to recognizer, gate thresholds or production.
- Positive controls cover two known layouts. Independent real-document validation remains open.

## 2026-12-14 • frozen challenge v1

- [Paired benchmark](docs/v3-challenge.md). 24/40 valid renderings released exactly, 0 wrong. All ten integrity negatives refused. 4/4 eligible OCR refusals recovered, three corrected rows and one confirmation.
- Four unseen families failed column mapping on all 16 renderings. Keep this snapshot frozen. Use new template families for validation after layout work.
