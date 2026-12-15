# Rust and native validation production release

Both second-VPS engines now run `openbooks-engine:rust-cdm-release-20261208`, built
from the source bundle in `/opt/openbooks-candidate-20261208`. The image includes
Rust row features, Rust ONNX inference, the optional ScaleDown adapter, OCRia Nano,
and a reusable native Draft 2020-12 schema validator. Model and calibration identity
remain unchanged. Startup requires Rust ONNX; missing artifacts fail startup.

The shared schema validator now uses `jsonschema-rs`. The existing reference
library checks the bundled schema once, and field evidence and financial assertions
continue through the existing checks. A regression test compares both validators
on malformed contract fields and verifies that validation does not mutate receipts.

Both engines have six CPU threads, a 16-GiB memory limit, loopback bindings,
restart policies, and Docker health checks. Root-owned mode-0600 environment files
contain the API credential. CDM transmission remains disabled by default; deploying
the adapter does not send customer documents to a third party. The adapter remains
available through the existing opt-in settings and local-model precedence.

## Measurements

Same synthetic 10-transaction text PDF; warm uncached `process()` plus receipt JSON
serialization on the new VPS. These are 100-request single-file samples, not bounds
for arbitrary documents or concurrent load.

| Engine | Median | p95 | Observed maximum |
| --- | ---: | ---: | ---: |
| Earlier Python, four threads | 26.907 ms | 31.404 ms | 64.108 ms |
| Deployed Rust + native validation, six threads | 19.637 ms | 20.000 ms | 57.571 ms |

Median reduction: 27.0%. The requested maximum of 20 ms is **not achieved**.
The samples include scheduler/runtime variation; they do not establish an 8-ms
path or a hard deadline. See [deployed measurements](evidence/rust_release_core_2026-12-08.json).

Before native validation, paired HTTP samples measured Python at 34.01-ms median
and Rust at 30.12 ms. Native validation with four threads reduced candidate HTTP
median to 25.08 ms. HTTP and inter-VPS latency are outside the agreed core target.

## QA and user experience

- Core, statement and server suites: 2,751 passed, 1 skipped, 2 expected failures.
- Additional schema parity regression: 11 schema tests passed.
- Both promoted engines passed the 10-transaction PDF, 14-transaction scanned oracle,
  positioned evidence, and altered-scan refusal checks. The private tunnel repeated
  those checks successfully after promotion.
- Both live containers verified Rust ONNX, CDM imports and native schema validation;
  Docker readiness health checks passed.
- Workspace job polling now makes its first check immediately instead of waiting
  two seconds. Later polling and retry backoff remain bounded. Eight client tests
  and TypeScript checking passed. This website change is local and awaits website
  deployment; it is not part of the VPS engine release.

## Rollback and limits

Prior containers are retained as `openbooks-private-inference-before-rust-20261208`
and `openbooks-ocr-upload-before-rust-20261208`. Stop the corresponding new container,
rename it for diagnosis, rename the prior container to the original service name,
start it, and repeat the PDF and scan smoke checks. The SSH routes remain unchanged.

This work addresses measured engine costs and one workspace delay. It does not
certify every repository module as production-grade. Representative bank-issued
holdout accuracy, sustained load, authenticated browser flow, and retained-original
storage remain unverified. The broader suite emitted an upstream AnyIO deprecation
warning. Windows Cargo testing could not link the missing `python3.lib`; the Linux
image compiled Rust successfully and passed runtime and receipt checks.
