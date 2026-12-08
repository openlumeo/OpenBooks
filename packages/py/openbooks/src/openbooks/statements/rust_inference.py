"""Run the shipped RoleNet graph through the optional native Rust extension."""
from __future__ import annotations

import os
import sys
from pathlib import Path
import re

import torch

from .assets import MODELS_DIR, ModelUnavailable
from .encoder import NOT_MONEY

MODEL_ENV = "OPENBOOKS_RUST_ONNX_MODEL"
RUNTIME_ENV = "OPENBOOKS_RUST_ORT_LIBRARY"
DIGEST_ENV = "OPENBOOKS_RUST_ONNX_SHA256"
DEFAULT_MODEL = "role-net.dynamic.onnx"
INPUTS = ("word_ids", "shape_ids", "boxes", "padding", "row_features", "header_ids")
ONE_TOKEN_PAD = (0, 0, [0, 0, 0, 0], True, [NOT_MONEY, 0], [0, 0, 0])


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
        if not runtime or not re.fullmatch(r"[0-9a-f]{64}", digest):
            raise ModelUnavailable("Rust ONNX requires its runtime library and a valid model digest.")
        try:
            from ._openbooks_ml import RoleOnnx

            return cls(RoleOnnx(runtime, graph, digest, identity["weights_sha256"],
                                identity["calibration_sha256"], torch.get_num_threads()))
        except (AttributeError, ImportError, OSError, RuntimeError, ValueError) as error:
            raise ModelUnavailable(f"Cannot load Rust ONNX inference ({type(error).__name__}). Check the runtime and graph digests.") from error

    @staticmethod
    def configuration_key() -> tuple:
        graph = Path(os.environ.get(MODEL_ENV, str(MODELS_DIR / DEFAULT_MODEL)))
        try:
            stat = graph.stat()
            digest_path = graph.with_suffix(graph.suffix + ".sha256")
            digest_stat = digest_path.stat()
            graph_state = (str(graph.resolve()), stat.st_size, stat.st_mtime_ns,
                           digest_stat.st_size, digest_stat.st_mtime_ns)
        except OSError:
            graph_state = str(graph)
        return (os.environ.get(MODEL_ENV), os.environ.get(RUNTIME_ENV),
                os.environ.get(DIGEST_ENV), graph_state)

    def __call__(self, *batch: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
        roles, types = [], []
        tokens = batch[0].shape[1]
        for row in zip(*batch):
            inputs = {name: values.tolist() for name, values in zip(INPUTS, row)}
            if tokens == 1:
                for name, pad in zip(INPUTS, ONE_TOKEN_PAD):
                    inputs[name].append(pad)
            try:
                role, vtype = self.session.logits(inputs)
            except (RuntimeError, ValueError) as error:
                raise ModelUnavailable(f"Rust ONNX inference failed ({type(error).__name__}).") from error
            roles.append(role[:tokens])
            types.append(vtype[:tokens])
        return torch.tensor(roles, dtype=torch.float32), torch.tensor(types, dtype=torch.float32)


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
