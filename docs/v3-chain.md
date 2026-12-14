# Closed-loop verification • 14 December 2026

**Historical raster-only checkpoint.** See [the subsequent full-scan benchmark and gate decision](v3-scans.md) for the current state. The separately referenced blueprint was unavailable at this checkpoint. The pasted brief is the scope. No changes to production, v1, Ledger-1, public endpoints, CLI or MCP. No financial content sent off-host.

## Inventory and sequence

Started on feat/ca-statement-review at fabb817c8dd81d4b79a12b12d94331461aaee2e0. The latest local JS tag js-v0.2.8 points to 1b835cff88886ca8f1541b9f8273aaa586901a7c. The deployed revision is unknown. An existing .tmp/v3-closed-loop worktree has overlapping uncommitted code. Reconcile its contracts before merging.

- Python engine and v1 schema live in packages/py/openbooks/src/openbooks/core. Statements use statements/pdf_front.py and ocr_providers.py. The v3 path never calls balance_repair. The old parser and its repair policy are unchanged.
- FastAPI lives under server/openbooks_server. The TypeScript CLI and MCP are under packages/js/cli/src and src/mcp within that package. Run npm test from packages/js/cli and python -m pytest from server for their separate suites. Neither was run in this slice. The CLI Vitest binary is absent locally. Inspect compose.yaml and deploy/compose.{vps,inference,replicas}.yaml before any integration. The current engine image preloads OCRia. Do not repurpose it for this experiment.
- core/guard.py sets 2 GiB by default and 4 GiB for the local CLI. The smaller multipart web limit is independent. The experimental PNG decoder accepts at most 20 MiB and 16 million pixels.
- Execution order is freeze and measure, prove unique chain decisions, test blind recognition, then validate independent document extraction and security before enabling any release. General constraints, review UI, signatures and calibration are deferred.

## Trust boundary and migration

Import openbooks.perception.router.verify in a trusted local Python host. See scripts/v3_smoke.py for a complete call. Omit enabled or set it to False to disable. No automatic routing or v1 fallback. Never expose these parameters to a document, model or remote client. The host supplies externally checked row count, roles, visibility, security assessment, provider identity and printed evidence. Those assertions cannot prove themselves. This is a chain assessment, never an authenticity verdict or a payment instruction.

One upright PNG, one page, identity transform, top-left pixel coordinates with exclusive right and bottom edges. Input alternates printed balance and signed delta ending with a distinct printed balance. Each cell has one to five observed readings. The initial and final numeric anchors must be unique. Only ASCII ungrouped two-decimal INR, USD and EUR are accepted. Unknown scale, grouping, scripts or roles require refusal. Every minor-unit value is checked as signed int64 and serialized as a string. Null scores mean unavailable. See perception/chain.v3.schema.json. The schema checks shape. The Python verifier checks arithmetic and provenance fields.

Only an infeasible chain triggers one blind batch. At most 15 cells, 4 million aggregate crop pixels, 30% total expansion per axis clipped to page, 10 seconds for worker responses and two seconds per Tesseract invocation. Original resolution only. No PDF rendering or invented alternatives. Conflicting printed endpoints refuse. A successful repair requires agreement with every new reading. Rows are zero-based transition witnesses, with no minimality guarantee. Evidence may contain sensitive amounts. Never log the response. The spawn worker bounds calls, but provides no OS sandbox. A host must ensure actual reader independence and isolate child processes.

## Reproduction

From the repository root with the editable Python package, Pillow, English Tesseract and a TrueType font installed, use the following commands. Set V3_FONT to the font path if Arial is unavailable.

```powershell
python -m pytest -q
python scripts/v3_eval.py
python scripts/v3_smoke.py
python scripts/v3_inventory.py
$env:PYTHONPATH="harness"
$env:OMP_NUM_THREADS="2"
python -m bench.ocr_compare --providers tesseract --seed 20260601 --out .tmp/v3-ocr
```

Check the OCR output documents against evidence/v3-holdout.json before comparison. v3_eval checks both PDF and truth hashes against the existing manifest. Its --freeze option exclusively creates a new file. Keep the 20 synthetic documents and all derivatives out of training. Only synthetic identifiers and aggregate or synthetic results belong in git.

### Training boundary

scripts/v3_train.py continues a floating-point Tesseract checkpoint on already encoded, approved line crops. Supply a JSON array with file (relative .lstmf), sha256, approved (true), document (original source hash or stable ID), template, source and split (train or validation). Group before augmentation. Each document, template and source must stay in one split. Review provenance manually to exclude renamed derivatives and ensure consent. The validator checks declared identities, hashes and leakage. It cannot establish consent. Store any final test separately.

```sh
python scripts/v3_train.py approved/manifest.json eng.traineddata out/new-candidate --sha256 "$APPROVED_BASE_SHA256"
```

Use a new directory. No automatic promotion. Sequential input order, single thread and 100 iterations are fixed. The trainer exposes no seed here and bitwise determinism is unverified. No approved training manifest, floating-point base or authorized real corpus was supplied. Training, saved-model evaluation, multilingual augmentation and promotion remain blocked. Require exact-value and row fidelity gains without a safety regression on independent validation before freezing a candidate.

### Isolated staging smoke procedure

On a designated staging VPS first record uname -a, lscpu, free -h, df -h, nvidia-smi if available and the checkout revision. No remote target was confirmed here. Use a disposable non-production machine. Build with package access, then run the synthetic job offline. No host data mounts or listening ports.

```sh
docker build -f deploy/v3-smoke.Dockerfile -t openbooks-chain-smoke:local .
timeout 60 docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --pids-limit 64 --cpus 2 --memory 1g --tmpfs /tmp:rw,noexec,nosuid,size=64m openbooks-chain-smoke:local
```

Proposed limits are unprofiled. Exit zero and the exact sequence 1000, 200, 1200 are the batch health check. A timeout, discrepancy, unexpected external access or failed gate blocks rollout. Roll back by leaving enabled false and stopping the disposable job. There is no data migration or change to the live service. Docker was unavailable locally. This is no approval to deploy.

## Ownership and open gates

| Proposed owner | Gate | Status |
|---|---|---|
| Systems | Existing Python regression suite and exact DP | See measurements below |
| Systems | 5,000 rows under 50 ms | Pass for the single-candidate fixture only |
| Systems | 10 designated adversarial documents blocked | Not run. Unit cases do not substitute for the corpus |
| ML | At least 16/20 safe v3 releases and zero wrong releases | Not run. Missing full-page extraction into trusted cells |
| ML | Native, Docling, Granite, Paddle, ensemble and post-training comparison | Partial. No validated VLM runtime or language strata |
| Platform | PDF inspection, rendered anchors, forged layers, sandbox and MCP injection tests | Not run. Do not enable untrusted input |
| Platform | Worker health, egress, quotas, cleanup, redaction and rollback on VPS | Not run. Local smoke only |
| Data/finance | 100–300 authorized seed documents and separate final test | Blocked pending consent and lineage |
| Data/finance | Real released-document error bound | Not run. At fixed policy, zero errors in 598 independent releases gives a one-sided 95% upper bound below 0.5%, 2,995 below 0.1%. Selection and dependence require separate review |

Changes are confined to the Python perception and verify packages, tests/test_v3_*.py, scripts/v3_*.py, docs/evidence/v3-*, this report, HANDOFF.md, README.md, .dockerignore and deploy/v3-smoke.Dockerfile. Use git diff --name-only fabb817 HEAD for the exact list.

## Measurements

Windows laptop, Ryzen 5 7640HS, 25,028,317,184 bytes RAM, 20,852,715,520 bytes free disk at inventory. NVIDIA RTX 3050 Laptop 6,144 MiB, driver 621.24 reporting CUDA UMD 13.5. No CUDA runtime test. Python 3.13. CPU-only jobs. No peak VRAM or total cost measurements. No paid inference requests.

- Baseline pytest 229 passed, 9 skipped, 1 expected failure. The frozen characterization files contain 888 main and 88 PDF results within aggregate tests. The README's earlier 868 was stale.
- Native v1 disabled OCR and refused 20/20 with UNSUPPORTED_INPUT. Coverage 0/20, wrong releases 0, wrong releases divided by releases undefined. Nearest-rank p50 9.20 ms and p95 15.77 ms including a cold first call. See evidence/v3-native.json. No numeric values to score. No ground-truth refusal labels.
- One synthetic smoke case deliberately injected a wrong first reading. Tesseract v5.4.0.20240606 recovered the printed delta. English traineddata SHA-256 7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2. The binary digest and raw 21 solver timings are in evidence/v3-smoke.json. Median 7.88 ms, nearest-rank p95 8.42 ms, maximum 8.93 ms excluding construction, validation of the raster, OCR and I/O. Exhaustive comparison covers 3,087 small two-row candidate sets.
- evidence/v3-python-sbom.json covers installed core Python dependencies and Pillow. jsonschema-rs was missing in the local environment. OS packages, optional providers and deployment images still need a complete SBOM. evidence/v3-models.json records publisher-reported revisions, LFS digests and license tags from [IBM](https://huggingface.co/ibm-granite/granite-docling-v2-500m) and [Paddle](https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.8). No weights were downloaded or independently verified. OCRia was excluded from the experiment.
- CER, per-language fidelity, row association, recall@K, refusal accuracy and real-world confidence bounds are unavailable. No superiority or release-readiness claim.
- Local v1 with Tesseract ran on all 119 pages. The ordered list of 20 identifiers matched the frozen manifest. All refused, with 18 PARSE_ERROR and 2 LOW_CONFIDENCE. Coverage 0/20, wrong releases 0, false-release rate undefined. The harness reported p50 19.663 s and p95 23.858 s. Its zero-dollar estimate covers provider fees only. See evidence/v3-tesseract.json. Timings are single observations per document on a shared laptop with concurrent test activity. The fixed synthetic roster does not support population claims.
- Final root pytest 262 passed, 9 skipped, 1 expected failure and one fitz deprecation warning in 132.56 seconds. All 33 focused v3 tests passed. Ruff passed on changed Python files.
