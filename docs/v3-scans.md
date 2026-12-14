# V3 scan verification • 14 December 2026

**Historical single-cohort run.** See [separate release and refusal gates](v3-cohorts.md) for current results. The original 16/20 release gate failed on this set. Every frozen label set has contradictory arithmetic. No consistent assignment can reproduce all labeled amounts, directions and anchors on any of these 20 statements.

## Results

[Raw results and conflict row numbers](evidence/v3-closed-loop.json) • [PDF and label hashes](evidence/v3-holdout.json) • [Earlier baseline](v3-chain.md)

| Gate or observation | Result |
|---|---|
| Image-only PDFs structurally accepted | 20/20, 119 pages |
| Exact printed opening and closing | 40/40 |
| Exact ordered financial projections | 19/20 |
| Exact dated rows, including failed entries | 3,246/3,254 (99.75%) |
| Split debit/credit layout | 2,110/2,110 rows |
| Direction plus amount layout | 1,136/1,144 rows |
| Independent Tesseract observations | 54 across 20 documents |
| Release coverage | **Fail** at 0/20 against at least 16/20 |
| Wrong releases | 0. Rate undefined with no releases |
| Final decisions | 19 BALANCE_MISMATCH, 1 AMBIGUOUS_VALUE |
| Per-document wall time, nearest-rank p50 / p95 | 8.10 s / 9.10 s |
| Separate balanced control | Pass. Two printed postings verified |
| One-paisa closing error, swapped header, wrong page number | All refused |
| Full designated 10-document adversarial gate | Not run. No designated corpus identified |
| General PDF security, deployment and real-world error bound | Not established |

The experiment used a Ryzen 5 7640HS laptop, three parallel processes, one OpenCV thread per worker, Python 3.13, OpenCV headless 5.1.0.95, NumPy 2.5.5, Pillow 13.0.0, PDFium bindings 5.15.2, locally installed Arial and English Tesseract. Timings include inspection, recognition and retries, excluding disk reads, process startup and scoring. Concurrent development activity can affect them. No external OCR, model training or measured GPU cost. These scans were inspected during implementation. Treat them as development data, never as training inputs or an independent estimate of generalization. No labels or pixels were modified.

## Why release is blocked

The scorer independently parses the frozen JSON using decimal strings and checked cent precision. For each one-based printed position it tests previous balance plus signed posting against the row balance. A failed transaction has no posting and must leave the balance unchanged. Across all 3,254 rows there are 448 conflicts. Separately it computes closing minus opening minus the sum of signed postings. This residual is nonzero on **all 20**, regardless of order.

For example, Type1/00002 row 9 follows ₹3,489,108.17 with a ₹97,645.06 debit. The expected balance is ₹3,391,463.11. The printed and labeled balance is ₹1,288,624.93. The whole-statement residual is ₹1,394,452.49. Blind rereading cannot fix contradictory printed evidence. Keep these files unchanged as refusal and extraction tests. Data/finance should obtain a separate independently reconciled positive cohort, with document, source and template lineage, before evaluating release coverage again.

Type2/00034 has eight mismatched rows. Its optical reader and independent reread disagree. Two other documents had an unreadable retry and retain the original balance failure. The remaining 17 failed exact arithmetic after rereading. A correct projection means both anchors, supported INR currency context and the ordered posting date, direction, signed amount or failed marker and running balance for every row. It does not cover payees, narration, account identifiers, timestamp precision or authenticity.

## Reproduce

Run from the root with the checkout installed editable. The optional v3-scan extra adds local raster dependencies. Supply licensed Arial regular and bold fonts through OPENBOOKS_FONT and OPENBOOKS_BOLD_FONT if they are outside the system font path. Install English Tesseract separately for blind retries. Protect local output because it contains financial evidence.

```powershell
python -m pip install -e "packages/py/openbooks[v3-scan]"
$env:OPENBOOKS_V3="1"
python -m openbooks.verify statement.pdf
python -m openbooks.verify statement.csv --currency INR --date-order dmy
python scripts/v3_benchmark.py
python -m pytest -q tests/test_v3_document.py tests/test_v3_pdf_guard.py tests/test_v3_native.py
Remove-Item Env:OPENBOOKS_V3
```

The benchmark explicitly opts into v3. It verifies hashes before and after extraction and checks the bytes actually processed. Transaction labels are parsed only after workers finish. Its JSON contains row counts, the first affected evidence IDs, all labeled conflict indices and aggregate residuals. The current default scores these files as refusal fixtures. Exit 1 means the selected gate failed. The file CLI returns 1 on refusal. Disable by unsetting OPENBOOKS_V3. No server, MCP or public CLI migration is needed.

## Reconciliation and research scope

Ported the untracked native CSV adapter, opt-in file command and test intent from .tmp/v3-closed-loop into the active checkout. The other worktree remains untouched. Reused the active int64 solver, source checks and conservative localization. The reconciled adapter rereads the printed opening cell, verifies source hash and sign, and preserves v1 refusals. There is no second solver or minimality claim. The image-only PDF contract is perception/statement.v3.schema.json. The original raster contract remains available.

Both supplied architecture PDFs informed preflight quarantine, per-cell provenance, exact anchor and transition checks, and bounded blind rereading. No research performance or licensing claim was adopted. The original 2481 × 3508 rasters are aligned using printed rules, with the transform stored per page. Numeric recognition compares rendered font templates. Scores are uncalibrated similarities. One conflict batch permits at most 15 image-only crops and four million pixels, with 30% ink-box expansion clipped to the cell. Each Tesseract call times out after two seconds. The batch stops starting calls after eight seconds. No invented amounts or text prompts.

Only the two tested INR grid families are supported. PDF preflight accepts a narrow single-JPEG-per-page grammar, up to nine pages and 100 MiB. It restricts stream lengths, dimensions and page objects and rejects revisions, text layers and active-content markers. A suspicious signal is a refusal, never proof of malicious alteration. These checks do not authenticate images or provide an OS sandbox. Run only on trusted local fixtures until isolated rendering, hostile-document testing and service limits are validated. Mixed and native-text PDFs require a separate rendered-anchor comparison before admission.

## Verification record

The root Python suite passed 284 tests with 9 skips, 1 expected failure and the existing fitz deprecation warning. Ruff passed on the v3 packages, scripts and tests. The original scan benchmark returned exit 1 for insufficient releases. A second decimal summation directly over the raw label fields confirmed all 20 residuals. The active worktree contains the reconciled code. No commits were made in the other worktree.
