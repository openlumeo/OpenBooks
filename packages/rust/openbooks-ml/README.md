# OpenBooks Rust ML features

This optional CPython extension moves RoleNet's row geometry calculation to
Rust. It uses the existing word boxes, model, calibration, and receipt path.

Build with Rust 1.85 or newer, Cargo, and 64-bit CPython 3.11 or newer. The
Windows build needs the matching CPython stable ABI import library
(`python3.lib`) and MSVC tools.

```sh
cargo build --release --locked --manifest-path packages/rust/openbooks-ml/Cargo.toml
```

An existing Cargo registry cache also supports `--offline`. Copy the library
from `packages/rust/openbooks-ml/target/release` alongside the installed
`openbooks/statements/encoder.py`.

| Build host | Artifact | Install filename |
| --- | --- | --- |
| Linux | `lib_openbooks_ml.so` | `_openbooks_ml.so` |
| macOS | `lib_openbooks_ml.dylib` | `_openbooks_ml.so` |
| Windows | `_openbooks_ml.dll` | `_openbooks_ml.pyd` |

Run `python -m pytest -q packages/py/openbooks/tests/statements/test_rust_encoder.py`
after copying the extension. Enable it in the process running OpenBooks with
`OPENBOOKS_RUST_ML=1`. The default continues to use the Python implementation.
An explicit opt-in requires the compiled module.

## Native RoleNet inference

Build with Rust 1.92 or newer and add `--features onnx` to expose
`RoleOnnx`. This API uses ONNX Runtime 1.22 or newer. Supply a trusted
absolute runtime library path, the dynamic ONNX file, its SHA-256, the
shipped weights and calibration SHA-256 values, and an intra-op thread count.
The session validates the artifact and keeps that configuration for its lifetime.
For the opt-in receipt and role endpoints, set `OPENBOOKS_RUST_ONNX_MODEL`
to the exported graph, `OPENBOOKS_RUST_ONNX_SHA256` to the SHA-256 of its
exact bytes, and `OPENBOOKS_RUST_ORT_LIBRARY` to the absolute shared-library
path. The graph must name the weights and calibration loaded by OpenBooks.
Run `scripts/export_onnx_roles.py --dynamic --fixtures FILE --out out/onnx`
with the default PyTorch backend to produce this graph. Calibration and
financial verification run through the normal receipt pipeline.

Run `test_rust_role_onnx.py` with `OPENBOOKS_TEST_ORT_LIBRARY`,
`OPENBOOKS_TEST_ROLE_ONNX`, and `OPENBOOKS_TEST_ROLE_PDF` pointing to the
runtime library, a dynamic export from `scripts/export_onnx_roles.py`, and a
statement fixture.

## Artifact integrity

`cargo run --locked --manifest-path packages/rust/openbooks-ml/Cargo.toml --bin verify_role_cache -- replay-cache CACHE_DIR`
checks the versioned replay-cache manifest and SHA-256 of its token and evidence
files. Use `candidate DIR` to verify the three hashes in a Python model
candidate's `roles_manifest.json`. This checks artifact integrity only; replay
and split-fingerprint verification remain separate.

`ml_workflow calibrate MODEL_ARTIFACT INPUT.json OUTPUT.json` streams the model
artifact hash and requires it to match the input's `weights_sha256`, then fits each head's temperature on
`*_temperature_logits` and split-conformal threshold on separate
`*_conformal_logits`; each side must include unique sample ID arrays, and the
CLI rejects overlap. The input must also carry the exact `weights_sha256` for
the logits' model. `ml_workflow evaluate INPUT.json OUTPUT.json` evaluates precomputed held-out
RoleNet logits using the supplied role/type calibration, labels, and split
fingerprint. `ml_workflow gate CANDIDATE.json BASELINE.json` applies the
promotion thresholds to the matching `int8_shipped` test and shifted reports.
These commands do not generate training data or train a model.

Build the separate Burn training CLI with `--features training`; for example,
`cargo run --locked --features training --manifest-path packages/rust/openbooks-ml/Cargo.toml --bin train_roles -- DATA.json CANDIDATE_DIR --smoke`.
The full 384-wide model uses a version-1 JSON dataset with document-disjoint
`train`, `validation`, and `calibration` windows. It reports validation loss
and fits calibration when at least two calibration documents are available.
The candidate is Burnpack, marked unpromoted, and cannot load in the existing
ONNX serving path; promotion metrics and the serving export are not implemented.
