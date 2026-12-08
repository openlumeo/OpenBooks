# Production release report — 8 December 2026

No strict processing deadline or timeout policy was added for this release.

## What changed

- Rust ONNX model serving and native feature preparation are bundled in the engine.
- PDF extraction reuses character boxes and avoids pointer-cast ownership cycles.
- Numeric dates try their declared numeric formats before text-date formats.
- Native schema validation replaces repeated Python schema traversal.
- Startup garbage collection excludes process-lifetime model/import objects from
  later collections while collection remains enabled for request objects.
- OCRia Nano is available on the larger inference VPS behind a restricted SSH link.
- Optional ScaleDown adapters are bundled; remote processing remains opt-in.
- The workspace checks background-job completion immediately after acceptance,
  removing the initial two-second wait. Subsequent polling remains bounded.
- The release merges the latest main branch, retaining its Rust workflow, OCR
  runtime fixes, and encrypted-original retrieval implementation.

The prior live warm text-PDF measurement was 17.29 ms median, 17.75 ms p95 and
20.48 ms maximum over 1,000 requests. Earlier candidates and failed gates are retained
in the evidence directory. These timings describe that synthetic document and image;
they are not a guarantee for all inputs or a new benchmark of the merged release.

## What OpenBooks needs to release a document

A release requires a supported, readable input, a valid date order and currency,
and complete extraction of the required fields. Every required financial assertion
must pass, including applicable opening/closing totals and running balances.
Transactions need independent source evidence and sufficient coverage; model
predictions alone cannot supply independent proof. A caller-supplied premise can
produce a conditional verdict where the contract permits it.

For scans, the OCR confidence and positioned field-evidence checks apply. When the
typed-head cross-check is enabled, its calibrated prediction sets must support the
extracted roles. Weights and calibration must match. Finally, the output schema,
record references, evidence coverage, and verification claims must validate.

Unreadable, ambiguous, unsupported, incomplete, inconsistent or tampered documents
receive a typed refusal rather than a released financial result. Remote CDM output
does not bypass these checks. Processing speed is not substituted for correctness.

## Release acceptance criteria

- Canonical schemas and generated copies agree.
- Python/server and web regression checks pass, with skips and expected failures
  reported explicitly; TypeScript checking passes.
- The built image reports model and OCR readiness and the expected model identity.
- Known PDF and scan fixtures return their exact expected transaction fields with
  positioned evidence. The one-cent altered scan is refused without released data.
- Production engine ports remain loopback-only behind key-authenticated SSH links;
  credentials remain outside Git. Existing containers are retained for rollback.
- Latency reports retain slow requests and distinguish releases, refusals and
  transport errors; no failed sample is discarded to meet a target.

Retained-original production storage still needs its encryption-key configuration
and a disposable end-to-end storage check before it can be considered verified.
Real bank-issued holdout accuracy and sustained production capacity remain open.
