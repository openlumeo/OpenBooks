# OpenBooks Rust ML features

This CPython extension moves RoleNet row geometry and inference to Rust. The
production engine image builds and loads it by default; source installs use the
Python implementation when the native extension and graph are not bundled.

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
after copying the extension. The runtime uses Rust row features whenever the
extension is installed; `OPENBOOKS_RUST_ML=1` only makes a missing extension a
hard error. The production engine image always builds and installs the module.

## Native RoleNet inference

Build with Rust 1.92 or newer and add `--features onnx` to expose
`RoleOnnx`. This API uses ONNX Runtime 1.22 or newer. Supply a trusted
absolute runtime library path, the dynamic ONNX file, its SHA-256, the
shipped weights and calibration SHA-256 values, and an intra-op thread count.
The session validates the artifact and keeps that configuration for its lifetime.
The production engine image exports a dynamic graph from the shipped weights,
stores its SHA-256 sidecar with the weights, and resolves the ONNX Runtime
library from the installed `onnxruntime` package. Rust serving activates
automatically when those bundled artifacts are present. Set
`OPENBOOKS_RUST_ONNX_MODEL`, `OPENBOOKS_RUST_ONNX_SHA256`, or
`OPENBOOKS_RUST_ORT_LIBRARY` only to override the corresponding bundled path.
The graph must name the weights and calibration loaded by OpenBooks.
Run `scripts/export_onnx_roles.py --dynamic --fixtures FILE --out out/onnx`
with the default PyTorch backend to produce this graph. Calibration and
financial verification run through the normal receipt pipeline.

Run `test_rust_role_onnx.py` with `OPENBOOKS_TEST_ORT_LIBRARY`,
`OPENBOOKS_TEST_ROLE_ONNX`, and `OPENBOOKS_TEST_ROLE_PDF` pointing to the
runtime library, a dynamic export from `scripts/export_onnx_roles.py`, and a
statement fixture.
