# Synthetic verification challenges

## Current results, 15 December 2026

The v1 challenge is a **development set**, not a blind estimate. Its first blind run, [recorded at ea491f6](evidence/v3-challenge-results.json), released **24/40** positive renderings exactly and **0/16** on unseen layouts, with **0 wrong releases** and **10/10** adversarial refusals. After the verifier was changed with that set in view, a rerun on the uncommitted working tree released **40/40** ([dev-set rerun](evidence/v3-challenge-results-dev-rerun.json)). That score measures fit to the development set, not generalization. The rerun file records no code commit, thresholds or Tesseract version; it was produced on top of ea491f6 with the cell confidence limit 0.62. The 40 renderings represent 20 independent ledgers.

A second synthetic holdout (v2) used 20 new ledgers, five new header layouts and clean and degraded renderings. It is now **a burned development set**: its failure codes were published, it shares the ledger generator, footers, page layout and header vocabulary with v1, and its generator and manifest were not committed before the first run. On v2 the full loop released **5/20 clean (25%)** and **10/20 degraded (50%)** exactly, with **0 wrong releases** and **0 errors**, and refused the rest. First-pass results were 1/20 (5%) and 6/20 (30%). Zero wrong in 15 releases is not a rate: its 95% upper bound is about 18%. Degraded scoring higher than clean is unexplained and open. Only 2 of the 10 adversarial refusals (a missing and a duplicated row) reached their intended balance check; the other 8 were refused earlier by unreadable amounts or column-role failures, so "10/10" does not show the integrity checks worked on v2. Dates are checked only by OCR confidence and monotonic order, with no arithmetic cross-check, so a consistently misread day or month can be released with a passing balance chain. See the [manifest](evidence/v3-holdout-v2.json) and [observations](evidence/v3-holdout-v2-results.json). These results do not establish accuracy on bank-issued documents.

Reproduce with English Tesseract and the recorded Segoe UI font files. Set `OPENBOOKS_HOLDOUT_FONT` and `OPENBOOKS_HOLDOUT_BOLD_FONT` to their paths if needed. The generator rejects byte drift against the frozen manifest.

```powershell
python scripts/v3_challenge.py
python scripts/v3_challenge_bench.py
python scripts/v3_holdout_v2.py
python scripts/v3_holdout_v2_bench.py
python -m pytest -q tests/test_v3_challenge.py tests/test_v3_holdout_v2.py
```

## Historical v1 baseline, 14 December 2026

The verifier at c4b4632 was unchanged. The generator and [manifest](evidence/v3-challenge-v1.json) were committed at 79117f2 before the first evaluation. [Raw paired observations](evidence/v3-challenge-results.json) include elapsed seconds, release decisions, refusal codes, affected IDs and ordered row counts.

| Synthetic cohort | Exact releases without retry | Exact releases with retry | Wrong releases with retry | Refused with retry |
|---|---:|---:|---:|---:|
| Known layouts, clean | 12/12 | 12/12 | 0 | 0 |
| Known layouts, degraded | 8/12 | 12/12 | 0 | 0 |
| Unseen layouts, clean | 0/8 | 0/8 | 0 | 8 |
| Unseen layouts, degraded | 0/8 | 0/8 | 0 | 8 |
| Must-refuse adversarial PDFs | 0/10 | 0/10 | 0 | 10 |

The loop released 24/40 valid renderings exactly, up from 20/40. The 40 renderings represent only 20 independent ledger inputs. The known-layout clean and degraded sets each scored 348/348 exact rows after retries. With zero wrong releases among 24, the observed wrong-release fraction is 0/24. It is undefined in cohorts with no releases.

## What the retries changed

Four blind Tesseract reads recovered 4/4 eligible supported-layout refusals. Of the 20 first-pass refusals on valid PDFs, four recovered (20%). Pairs 108, 109 and 110 corrected one row each after local blur, stretching and compression. Pair 101 confirmed an already exact but low-confidence value after full-page blur. None of the 20 exact first-pass releases regressed. The four unseen template families all failed COLUMN_ROLES before cell recovery, regardless of degradation. Fix and independently validate layout detection and role mapping before broadening the release policy.

The ten integrity negatives use separate source ledgers. Seven balance contradictions caused BALANCE_MISMATCH, including one-paisa opening and closing changes, offsetting changes, flipped direction, missing and duplicated postings, and a wrong printed balance next to an instruction to approve. They triggered 20 blind reads. Reordered rows failed DATE_ORDER, swapped pages failed COLUMN_ROLES, and removing the final page failed MISSING_END. The instruction case tests behavior alongside a contradiction. It cannot establish independent prompt-injection resistance. No runtime errors were scored as refusals.

## Reproduction and limits

Use the [previous scan environment](v3-scans.md#reproduce) with the locally licensed Arial fonts and English Tesseract. Run from the repository root.

```powershell
python scripts/v3_challenge.py
python scripts/v3_challenge_bench.py
python -m pytest -q tests/test_v3_challenge.py tests/test_v3_cohorts.py tests/test_v3_document.py tests/test_v3_pdf_guard.py
```

The local archive out/v3-challenge-v1.zip contains 50 PDFs and 50 corresponding JSON source ledgers. Extract it under out/v3-challenge-v1 if local font or encoding differences prevent byte-identical regeneration. The benchmark verifies hashes and runs the same PDF bytes with retries disabled and enabled before scoring parsed labels. Any adversarial release counts as wrong. Exit status covers wrong releases and runtime errors, with coverage reported separately.

The 20 matched pairs vary resolution, JPEG compression, skew, contrast, blur and local distortions. The four fictional banks use signed amounts, reordered debit and credit columns, separate direction fields, or paid-in and paid-out columns. Each family contributes two ledgers. The previously frozen and positive suites have no matching PDF or JSON hashes. No model was trained and no thresholds were adjusted. These controlled synthetic results do not estimate real-bank accuracy. Reserve fresh template families for any evaluation after tuning on these examples.
