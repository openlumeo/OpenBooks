"""Run the shipped RoleNet graph through the optional native Rust extension."""
from __future__ import annotations

import os

from .assets import ModelUnavailable

MODEL_ENV = "OPENBOOKS_RUST_ONNX_MODEL"


class RustOnnxNet:
    def __init__(self, session) -> None:
        self.session = session

    @classmethod
    def configured(cls, identity: dict[str, str]) -> RustOnnxNet | None:
        graph = os.environ.get(MODEL_ENV)
        if not graph:
            return None
        runtime = os.environ.get("OPENBOOKS_RUST_ORT_LIBRARY")
        digest = os.environ.get("OPENBOOKS_RUST_ONNX_SHA256")
        if not runtime or not digest:
            raise ModelUnavailable("Set OPENBOOKS_RUST_ORT_LIBRARY and OPENBOOKS_RUST_ONNX_SHA256 for Rust ONNX inference.")
        try:
            from ._openbooks_ml import RoleOnnx

            threads = int(os.environ.get("OPENBOOKS_RUST_ONNX_THREADS", "4"))
            return cls(RoleOnnx(runtime, graph, digest, identity["weights_sha256"],
                                identity["calibration_sha256"], threads))
        except (ImportError, OSError, RuntimeError, ValueError) as error:
            raise ModelUnavailable(f"Cannot load Rust ONNX inference ({type(error).__name__}). Check the runtime and graph digests.") from error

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
