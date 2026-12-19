# Separate v3 release and refusal gates • 14 December 2026

Both synthetic gates passed with the unchanged verifier from d5f1e24. No production rollout or model training.

| Population | Pages | Released | Wrong releases | Exact ordered rows | Blind rereads | p50 / p95 seconds |
|---|---:|---:|---:|---:|---:|---:|
| [Positive controls](evidence/v3-positive-results.json) | 40 | 20/20 | 0/20 | 590/590 | 0 | 1.09 / 1.31 |
| [Original refusal fixtures](evidence/v3-refusal-results.json) | 119 | 0/20 | 0, rate undefined | 3,246/3,254 | 54 | 7.62 / 8.50 |

The positive gate requires at least 16 releases and no incorrect releases. All 40 printed anchors matched. The refusal gate requires 20 balance or ambiguity refusals with retries and independently confirmed net discrepancies. Runtime failures do not count. The original 20 produced 19 balance mismatches and one ambiguity. Their [manifest](evidence/v3-holdout.json) and source files are unchanged. See [arithmetic audit](v3-scans.md).

## Reproduce from the repository root

Use the [scan environment](v3-scans.md#reproduce) including Python 3.13, Pillow 13.0.0, Arial and Arial Bold, plus the original local Agami fixtures for the refusal run.

```powershell
python scripts/v3_positive.py
python scripts/v3_benchmark.py --cohort positive
python scripts/v3_benchmark.py --cohort refusal
python -m pytest -q tests/test_v3_cohorts.py tests/test_v3_document.py tests/test_v3_chain.py
```

Each benchmark emits JSON and exits nonzero on a failed gate. The default cohort is refusal. The generator writes to out/v3-positive-v1 and refuses to replace differing content. A local archive out/v3-positive-v1.zip contains the 20 PDF and JSON pairs. Extract it there if font or encoder differences prevent byte-identical regeneration. The [positive manifest](evidence/v3-positive-v1.json) pins both files per control. The harness hashes all inputs before and after each run, verifies the processed PDF digest and validates the result schema. Only PDF bytes enter recognition. Labels are parsed after extraction.

## What this establishes

Each control uses a separate random stream seeded with 20261214 plus its one-based index. The generator builds integer-paisa ledgers independently of the parser, then traverses every balance backwards in decimal rupees and separately sums debits and credits. An independent check confirmed all transitions, closing amounts and disjoint document hashes. No original scans contributed rows. Layouts alternate between split debit/credit and direction/amount, ten each. Each document contains 25–34 dated entries across two pages, including one-paisa offsetting postings. Six contain a failed entry. JPEG quality varies from 85 to 95.

The exact release comparison covers INR, opening and closing, every ordered posting date, direction, signed amount or failed marker, and running balance. Timings use three CPU workers on the same Ryzen 5 7640HS laptop. Both runs enabled retries. The positives all passed on the first read, so successful correction of naturally occurring OCR errors remains unmeasured here. These regular controls exercise known layouts and typography. They do not estimate accuracy on real statements or unseen banks.
