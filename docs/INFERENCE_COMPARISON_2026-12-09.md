# Older versus new inference and overall benchmark — 9 December 2026

The new Rust inference preserved every tested result and reduced warm text-PDF
latency. It did not improve accuracy over Python on this synthetic set: both were
already correct on all 70 expected release/refusal decisions. The separate service
comparison improved text-PDF latency but showed a small OCR latency and throughput
regression. No production service was replaced or reconfigured for these tests.

## Accuracy

The existing golden generator produced 70 documents using seed 7, including native
PDFs, scans, multipage documents, CSV, Excel, OFX, MT940, settlements and tax inputs.
It contains 26 expected releases and 44 expected refusals, including altered amounts,
balances, closing totals, impossible dates, missing evidence and unsupported inputs.

| Check | Older Python/PyTorch | New Rust/ONNX |
| --- | ---: | ---: |
| Expected decision and refusal-code agreement | 70/70 (100%) | 70/70 (100%) |
| Valid documents released | 26/26 | 26/26 |
| Invalid documents incorrectly released | 0/44 | 0/44 |
| Documents with independent transaction oracles | 4/4 exact | 4/4 exact |
| Oracle transaction rows | 158/158 exact | 158/158 exact |

The four transaction oracles cover the native multipage PDF and three scan cases.
They check date, direction, exact amount and running balance: 632 field comparisons
per backend. The other documents have expected decisions/codes rather than complete
field-label oracles. All 70 full serialized receipts were identical between backends,
including evidence and assertions.

Across 2,109 tokens in the valid PDF/image fixtures, both backends agreed on **every
role label, value-type label, calibrated role set and calibrated value-type set**.
This measures prediction parity, not token-label accuracy against external labels.
The test supports equivalent synthetic behavior; it does not establish real-bank
accuracy, broader generalization, or an accuracy improvement from the Rust port.

## Controlled inference comparison

Both backends ran in one isolated container using the deployed
`openbooks-engine:main-release-20261208` image on the 12-vCPU, 120,744-MiB VPS.
Both used two CPU threads, identical document bytes and parameters, and the same
weights and calibration. Weights SHA-256 prefix: `d101e39610b7`; calibration prefix:
`b8583501dfa4`.

The reference explicitly selected Python/PyTorch model inference, Python row-feature
preparation and Python balance resolution. The candidate selected the native Rust
path. The shared parser, OCR provider, schema validator and financial gates were
held fixed. Thus “older” here identifies the older inference implementation inside
the current parser, not an entire historical repository checkout.

After warmup, requests alternated backend order. Every timing includes uncached
file processing and receipt JSON serialization. Ordinary cases have 40 samples per
backend; scans have 12. Process-lifetime startup objects were frozen for GC, while
collection remained enabled for later objects. There was no result cache.

| Input | Python median / p95 | Rust median / p95 | Median latency reduction |
| --- | ---: | ---: | ---: |
| Text PDF, 10 transactions | 23.45 / 24.03 ms | 19.39 / 19.95 ms | 17.3% |
| Multipage native PDF, 70 transactions | 127.62 / 134.00 ms | 99.34 / 100.17 ms | 22.2% |
| Scanned PDF, 14 transactions | 412.64 / 427.83 ms | 404.48 / 419.47 ms | 2.0% |
| Multipage scan, 60 transactions | 1,055.31 / 1,120.17 ms | 1,025.83 / 1,094.51 ms | 2.8% |
| Bank CSV | 0.92 / 1.02 ms | 0.92 / 0.96 ms | Effectively unchanged |
| Bank Excel | 6.78 / 7.02 ms | 6.78 / 7.04 ms | Effectively unchanged |

The largest text-PDF observation was 24.22 ms for Python and 22.10 ms for Rust.
The current parser's CSV/Excel paths do not invoke this inference model, so their
small differences are measurement variation. With 12 scan samples, p95/p99 fall on
the observed maximum and are not stable tail estimates.

Model construction took 221 ms for Python and 590 ms for Rust in one load each.
Those exclude Python/module startup and were collected sequentially in one process;
they are diagnostics rather than a controlled cold-start comparison.

## Overall HTTP service comparison

Two additional temporary containers ran sequentially on the same VPS with two CPU
threads and a 16-GiB memory limit each. The old image was
`openbooks-engine:ocria-words-20261207`; the new image was
`openbooks-engine:main-release-20261208`. Both used OCRia Nano and the same synthetic
inputs and model identity. Unlike the controlled inference test, this compares the
whole image, including its parser, validation and runtime changes.

Serial HTTP timing includes multipart upload to loopback and reading the SSE stream
through `run.done`. It excludes browser, public authentication and inter-VPS traffic.
Each image had 12 warm PDF requests and eight warm scan requests, plus warmup and a
tampered scan. All exact-field, positioned scan-evidence and refusal checks passed.

| Input | Older service median / p95 | New service median / p95 | Result |
| --- | ---: | ---: | --- |
| Text PDF | 35.63 / 42.81 ms | 23.44 / 25.40 ms | Median 34.2% lower |
| Scan PDF | 418.22 / 563.77 ms | 427.73 / 461.62 ms | Median 2.3% higher |

Container memory peaks during the serial probe were 954.7 MiB old and 854.6 MiB new.
These are cgroup peaks including cache, not model-only resident-memory measurements.
Neither container reported an OOM kill or restart. Host swap use after the tests was
zero, with approximately 117,518 MiB available RAM.

### Small scan concurrency probe

Each level used eight closed-loop requests to the same 14-transaction scan. All
48/48 requests across both images matched the transaction oracle. This short test
does not determine maximum sustained capacity or a fixed offered-rate limit.

| Concurrent clients | Older completed scans/s | New completed scans/s | Older p95 | New p95 |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 2.39 | 2.35 | 438 ms | 440 ms |
| 2 | 2.66 | 2.47 | 796 ms | 836 ms |
| 4 | 2.64 | 2.46 | 3,028 ms | 2,450 ms |

At two clients the new image completed about 7% fewer scans/s in this sample.
Adding four clients increased waiting without improving completed rate. These
results do not support an OCR throughput improvement. OCR extraction dominates
this workload and needs separate profiling before any concurrency tuning.

## Evidence and reproducibility

- [Controlled accuracy, parity and individual latency samples](evidence/inference_comparison_2026-12-09.json).
- [Image identifiers, HTTP samples, memory counters and concurrency samples](evidence/overall_benchmark_2026-12-09.json).
- Synthetic inputs came from `openbooks_lab.golden.build(root, 7, 0, True)`; individual
  input SHA-256 values are in the controlled-comparison evidence.
- Replay scripts and fixture pack are retained under
  `/root/inference-benchmark-20261209` on the larger VPS. Locally the harness is
  `.tmp/compare_inference.py` and the fixture manifest is
  `.tmp/inference-comparison-20261209/manifest.json`.
- Both model identities, exact backend selection, sample counts and full timing
  samples were checked. Benchmark containers were stopped after completion.

No real customer document, OpenRouter call or production deployment was involved.
The useful measured gain is native text-PDF processing with equivalent tested
outputs. Real-document OCR accuracy, public website latency and sustained production
capacity remain unmeasured by this experiment.
