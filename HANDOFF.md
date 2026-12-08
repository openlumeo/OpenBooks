# OpenBooks ML pipeline

## Warm latency follow-up (2026-12-08)

- Image `latency-gate-20261208`: numeric date format selection, PDF pointer/buffer changes, reused word hashes, and opt-in startup GC freeze. Changed-path suite: 491 passed, 2 xfailed. See `docs/LATENCY_GATE_2026-12-08.md`.
- Candidate 1,000 warm receipts: 17.36 ms median / 19.28 ms max. Rebuilt image: 17.52 ms median / 18.12 ms p95 / 29.56 ms max. All raw timings retained; a reproducible 20-ms maximum remains unmet.
- Final live-host sample: 17.29 ms median / 17.75 ms p95 / 20.48 ms max over 1,000 warm receipts. Both engines promoted, healthy, smoke checks passed. Direct numeric construction was tested and reverted; no failed measurements discarded.
- Rollback engines retained with `-before-latency-20261208` suffix. No higher-thread-count or affinity settings promoted.

## Rust production release (2026-12-08)

- Both new-VPS engines now use `rust-cdm-release-20261208`: Rust ONNX, native schema validation and optional CDM adapter verified live. Prior containers retained with `-before-rust-20261208` suffix. See `docs/RUST_RELEASE_2026-12-08.md`.
- Warm core PDF + JSON, 100 samples: 19.637 ms median, 20.000 ms p95, 57.571 ms max. The 20-ms maximum target remains unmet. 2,751 core/statement/server tests passed; live scans and tamper refusals passed.
- Immediate first workspace poll is tested locally (8 client tests; TypeScript passed), pending website deployment. Remote CDM remains opt-in; retained-original storage and authenticated browser QA remain open.

## Two-VPS OCR split (2026-12-08)

- Public upload ingress and private inference callers stay on the original VPS. Both now forward over `openbooks-ocr-tunnel.service` to loopback-bound OCRia Nano-1 containers on the new 12-vCPU, ~118-GiB-RAM VPS. The old engines are stopped and retained for rollback. Both VPSs accept only SSH public-key authentication.
- Candidate, tunnel and post-cutover smoke checks passed 10 model-backed PDF transactions, 14 scanned transactions with positioned evidence and tampered-scan refusal. Caddy validation/reload passed. See `docs/TWO_VPS_OCR.md` for topology, rollback and limits.
- A bounded production-host synthetic benchmark measured ~32 ms direct text-PDF median, ~404 ms direct scan median, and ~2.6 completed scans/s at two to four clients; tunnel and stage timings are in `docs/TWO_VPS_BENCHMARK_2026-12-08.md`. Public authenticated upload, representative real-document load, and retained-original storage have not been checked end to end. The old upload container lacked `OPENBOOKS_RETENTION_ENCRYPTION_KEY`; the new one inherits this gap.

## OCRia word-only production rollout (2026-12-07)

- `pdf_front.py` now requests positioned OCRia words without unused layout blocks (`extract_blocks=False`). PDFium already supplies the native C++ PDF core; no new C++ extension was introduced.
- A local two-row scan produced 23 identical positioned words and an identical released receipt. One OCR read changed from 944 ms to 446 ms; warm microprobes were similar. The focused OCRia/PDF suite passed 65 tests. See `docs/OCRIA_WORDS_REPORT.md`.
- Inference VPS image `ocria-words-20261207` was promoted from `ocria-receipt-20261204-d4e7add`; candidate and live smokes verified 10 model-backed PDF transactions, 14 exact scanned transactions with evidence, and one-paisa tamper refusal. Previous image is recorded for rollback; candidate and temporary secret file were removed.
- Production throughput, tail latency, real statements and website path were not measured. VPS has 1.6 GiB RAM and existing swap use; memory remains a likely OCR bottleneck.

## Optional ScaleDown CDM experiment (2026-12-07)

- Added opt-in Classify-1 Decisions and Toolcall adapters for headerless statement money roles. `OPENBOOKS_CDM=classify|toolcall`, `OPENBOOKS_ALLOW_REMOTE_OCR=1`, and `OPENROUTER_API_KEY` are required; known headers remain local and local typed-head selection takes precedence.
- Key saved only in ignored root `.env`; no remote fallback enabled by default. Compose forwards credentials to engine only. See `docs/CDM.md`.
- Final three-run synthetic comparison found no speed or release-coverage gain. Toolcall assigned all four roles correctly on 6/6 remote calls, but independent evidence still blocks the valid model-assisted release; tampered inputs refuse. Classify refused for low confidence/invalid roles. See `docs/CDM_REPORT.md` and `docs/evidence/cdm_2026-12-07.json`.
- 30 focused tests passed. No deployment, full suite, real-document or OCR performance evaluation. Rotate the chat-shared development key.

## Rust port and OCRia checkpoint (2026-12-04)

- [Implementation plan](docs/superpowers/plans/2026-12-03-rust-ml-statement-parsing.md) covers serving, offline ML, latency, real-document evaluation, and PR #25.
- Production inference runs `ocria-receipt-20261204-d4e7add` with only the OCRia receipt-label fix. Rollback image `ocria-nano-d3423-20261203-v3` is retained. Sidecar, private live endpoint and public website smoke verified eight exact scanned transactions with evidence plus the one-paisa tamper refusal.
- The folder-driver fixes are on [PR #25](https://github.com/openlumeo/OpenBooks/pull/25#issuecomment-7388939361), where `@krishnendu-2003` was tagged. Rust RoleNet inference, row features, training-cache provenance, drift checks and broader OCR work are on [PR #27](https://github.com/openlumeo/OpenBooks/pull/27). The engine image is configured to build and use native Rust serving by default; its Docker build remains unverified because the local Linux daemon is unavailable.
- One synthetic native file measured 8.9 ms p50 and 10.5 ms max with the model disabled. Model-enabled Python measured 27.1 ms p50 and native Rust ONNX measured 36.6 ms p50 on separate 20-run samples. The model-enabled latency target, PyPI wheel packaging, full Rust training and feature preparation, Linux image verification, and the consented bank-issued holdout remain open.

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
- Netlify Functions have a smaller request limit. The 2 GiB web path requires streaming ingress, such as the repository's self-hosted Next.js and Caddy deployment.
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
