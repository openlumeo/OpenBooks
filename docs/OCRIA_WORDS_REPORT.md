# OCRia word-only parsing rollout — 2026-12-07

## Change

The statement OCR adapter requests positioned words from LiteParse/OCRia and consumes
`page.text_items[*].words`. It does not consume layout blocks. The adapter now sets
`extract_blocks=False` while retaining `emit_word_boxes=True`, OCRia, page selection,
rendering DPI, confidence handling and all receipt gates.

PDF text extraction and rendering already use PDFium, a native C++ library. The role
inference path already has a Rust native extension. A separate C++ implementation was
not added because the measured PDFium call optimization did not improve latency.

## Local before/after

On this Windows development host, Python 3.13.5, the same rendered synthetic two-row
statement scan and OCRia weights produced **23 identical words with identical boxes and
confidence**, then **identical released receipts** under both settings. One `read_words`
call on each setting took 944 ms with layout blocks and 446 ms without them.

A separate synthetic text-image probe returned the same 23 words. Its first parse took
941 ms with blocks and 153 ms without them; subsequent parses were 143–153 ms in
both configurations. These are small local probes, not a stable throughput benchmark.
They suggest a cold-start benefit. They do not establish a sustained OCR speed gain,
better OCR accuracy, or faster whole-workflow latency under production load.

The focused OCRia and PDF backend suite passed **65 tests**. The local scan comparison
also confirmed full receipt parity and the existing arithmetic gate remained in force.

## Production rollout

The inference VPS has 1,635 MiB physical RAM and 6,399 MiB swap. The prior host
recorded 872 MiB of swap used during inspection. Memory pressure can dominate OCR
latency; this setting alone does not resolve that constraint.

Candidate image `openbooks-engine:ocria-words-20261207` was built from the prior live
image `openbooks-engine:ocria-receipt-20261204-d4e7add` with only the one OCR flag
changed in the installed package and its image source copy. It retains the `openbooks`
runtime user. Image ID:
`sha256:f0fe21664635941381b3904f17bacb8794f3dc9b56862914f4e1e9f1cdf459ae`.

Before promotion, the candidate passed the model-backed PDF smoke (10 transactions)
and the scanned oracle (14 exact transactions with positioned evidence). A tampered
scan refused with `BALANCE_MISMATCH`. After promotion, the live inference service
repeated both checks, was healthy, and showed `extract_blocks=False` in its installed
parser. The previous image tag and model identity were saved in the VPS rollout state.
The temporary candidate and credential-bearing environment file were removed.

Only the inference service was changed. The website and upload service were not
redeployed. No production latency percentile or real-document accuracy claim was
made. A representative, consented scan set and host-side load measurements are still
needed to quantify the benefit and decide whether host memory should be increased.

## References

- [OCRia-nano-1 technical report](https://arxiv.org/abs/2611.38018)
- [LiteParse repository](https://github.com/run-llama/liteparse)
- [Inference rollout and capacity notes](INFERENCE_ROLLOUT.md)
