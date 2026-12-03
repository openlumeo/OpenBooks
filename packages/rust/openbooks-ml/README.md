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
