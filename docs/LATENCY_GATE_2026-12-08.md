# Warm text-PDF latency gate

One candidate run passed a declared 1,000-request gate for the existing synthetic
10-transaction, 10,561-byte text PDF, with the model and financial checks enabled.
Each timing includes `process()` and receipt JSON serialization. The server startup
lifespan ran before warmup. All timings, including earlier failed candidates, remain
in `docs/evidence/latency_gate*_2026-12-08.json`.

| Candidate | Median | p95 | p99 | Maximum | Requests |
| --- | ---: | ---: | ---: | ---: | ---: |
| Startup GC freeze + PDF changes | 18.42 ms | 19.08 ms | 19.70 ms | 20.18 ms | 1,000 |
| Numeric date selection added | 17.36 ms | 18.00 ms | 18.85 ms | 19.28 ms | 1,000 |
| Rebuilt image verification | 17.52 ms | 18.12 ms | 18.76 ms | 29.56 ms | 1,000 |
| Live-host verification | 17.29 ms | 17.75 ms | 18.63 ms | 20.48 ms | 1,000 |

The passing maximum did not reproduce in the rebuilt-image run. The 20-ms maximum
is therefore **not reliably achieved**. The rebuilt image retains the median and
p95 gains; its full sample, including the slow request, is saved in
`evidence/latency_gate_built_2026-12-08.json`. No slow request was excluded.

The reference deployed Rust release previously measured a 19.64-ms median and
57.57-ms maximum over 100 requests. A separate probe attributed a 44-ms pause to
generation-2 garbage collection. The new image enables `OPENBOOKS_FREEZE_STARTUP_GC=1`
after loading its process-lifetime model objects. It first collects unreachable
startup objects; normal collection stays enabled for objects created afterward.
Freezing retains startup objects for the worker lifetime and is configurable for
rollback. It is not used by ordinary library consumers by default.

PDF character processing now obtains object addresses without allocating cast
ownership cycles, reuses a character-box buffer, and handles the common zero-angle
case directly. Word IDs are hashed once per feature window. Numeric date strings
try the declared numeric date formats first, avoiding fourteen failed text-format
attempts; text dates, year bounds, invalid-date refusal, and day/month order remain
subject to the existing checks.

The changed paths passed 491 tests with two expected failures. Separate focused
runs covered 123 PDF/feature/helper tests and 27 date/statement tests. Startup tests
verify that collection/freezing happen only when explicitly configured. A swallowed
model-calibration error was also corrected so the typed environment error is retained.

The measured maximum is a workload result, not a hard real-time guarantee. CPU
scheduling, concurrent requests, larger PDFs and different layouts can exceed it.
OCR, network transport, uploads and browser rendering are outside this gate.
Earlier affinity and higher-thread-count candidates did not improve the maximum;
six threads and the existing scheduler configuration were retained.
Direct numeric calendar construction was also tested (17.22-ms median, 28.77-ms
maximum) and reverted because it did not improve tail behavior enough to justify
the added implementation. Its measurements remain in the evidence directory.

Both production engines were subsequently upgraded to
`openbooks-engine:latency-gate-20261208`. Rollback containers use the suffix
`-before-latency-20261208`; use the same stop/rename/start procedure as the Rust
release. The image passed the known PDF, scanned oracle, evidence and tamper smoke.
Both promoted containers report healthy and no OOM kill. The final live-host
measurement is in `evidence/latency_gate_live_2026-12-08.json`.
