"""Run the shipped RoleNet graph through the Rust native extension when available."""
from __future__ import annotations

import os
import sys
from pathlib import Path

from .assets import MODELS_DIR, ModelUnavailable

MODEL_ENV = "OPENBOOKS_RUST_ONNX_MODEL"
RUNTIME_ENV = "OPENBOOKS_RUST_ORT_LIBRARY"
DIGEST_ENV = "OPENBOOKS_RUST_ONNX_SHA256"
DEFAULT_MODEL = "role-net.dynamic.onnx"


class RustOnnxNet:
    def __init__(self, session) -> None:
        self.session = session

    @classmethod
    def configured(cls, identity: dict[str, str]) -> RustOnnxNet | None:
        graph = Path(os.environ.get(MODEL_ENV, str(MODELS_DIR / DEFAULT_MODEL)))
        if not graph.is_file() and MODEL_ENV not in os.environ:
            if os.environ.get("OPENBOOKS_RUST_REQUIRED") == "1":
                raise ModelUnavailable("Rust ONNX is required but its bundled graph is missing.")
            return None
        runtime = os.environ.get(RUNTIME_ENV) or _default_runtime()
        digest = os.environ.get(DIGEST_ENV)
        if not digest:
            try:
                digest = graph.with_suffix(graph.suffix + ".sha256").read_text(encoding="ascii").strip()
            except OSError as error:
                raise ModelUnavailable("Rust ONNX model digest manifest is missing.") from error
        if not runtime or len(digest) != 64 or any(c not in "0123456789abcdef" for c in digest):
            raise ModelUnavailable("Rust ONNX requires OPENBOOKS_RUST_ORT_LIBRARY and a valid model digest.")
        try:
            threads = int(os.environ.get("OPENBOOKS_RUST_ONNX_THREADS", "4"))
        except ValueError as error:
            raise ModelUnavailable("OPENBOOKS_RUST_ONNX_THREADS must be a positive integer.") from error
        if threads < 1:
            raise ModelUnavailable("OPENBOOKS_RUST_ONNX_THREADS must be a positive integer.")
        try:
            from ._openbooks_ml import RoleOnnx

            return cls(RoleOnnx(runtime, graph, digest, identity["weights_sha256"],
                                identity["calibration_sha256"], threads))
        except (ImportError, OSError, RuntimeError, ValueError, OverflowError) as error:
            raise ModelUnavailable(f"Cannot load Rust ONNX inference ({type(error).__name__}). Check the runtime and graph digests.") from error

    @staticmethod
    def configuration_key() -> tuple:
        graph = Path(os.environ.get(MODEL_ENV, str(MODELS_DIR / DEFAULT_MODEL)))
        try:
            stat = graph.stat()
            digest = graph.with_suffix(graph.suffix + ".sha256").stat()
            graph_state = (str(graph.resolve()), stat.st_size, stat.st_mtime_ns, digest.st_size, digest.st_mtime_ns)
        except OSError:
            graph_state = str(graph)
        return (os.environ.get(MODEL_ENV), os.environ.get(RUNTIME_ENV), os.environ.get(DIGEST_ENV),
                os.environ.get("OPENBOOKS_RUST_ONNX_THREADS"), graph_state)

    def predict(self, words, role_cal, type_cal) -> list[tuple[int, int, tuple[int, ...], int, tuple[int, ...]]]:
        try:
            return self.session.predict_words(
                words, role_cal.temperature, role_cal.qhat,
                type_cal.temperature, type_cal.qhat,
            )
        except (RuntimeError, ValueError) as error:
            raise ModelUnavailable(f"Rust ONNX inference failed ({type(error).__name__}).") from error

    def resolve_chain(self, rows, opening, closing, value):
        def minor_units(amount):
            scaled = amount.scaleb(2)
            if scaled != scaled.to_integral_value():
                raise ValueError("amount cannot be represented in minor units")
            return int(scaled)

        try:
            inputs = [
                ([minor_units(value(word)) for word in tokens],
                 [[{"debit": 3, "credit": 4, "balance": 5}[role] for role in prediction.role_set
                   if role in ("debit", "credit", "balance")] for prediction in predictions])
                for tokens, predictions in rows
            ]
            opening_minor = None if opening is None else minor_units(opening)
            closing_minor = None if closing is None else minor_units(closing)
            return self.session.resolve_chain(inputs, opening_minor, closing_minor)
        except (RuntimeError, AttributeError) as error:
            raise ModelUnavailable(f"Rust balance resolution failed ({type(error).__name__}).") from error


def _default_runtime() -> str | None:
    try:
        import onnxruntime
    except ImportError:
        return None
    capi = Path(onnxruntime.__file__).resolve().parent / "capi"
    patterns = ("onnxruntime.dll",) if os.name == "nt" else (
        ("libonnxruntime.dylib",) if sys.platform == "darwin" else ("libonnxruntime.so", "libonnxruntime.so.*")
    )
    return next((str(path.resolve()) for pattern in patterns for path in capi.glob(pattern) if path.is_file()), None)
