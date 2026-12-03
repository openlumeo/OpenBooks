"""Run the shipped RoleNet graph through the optional native Rust extension."""
from __future__ import annotations

import os

import torch

from .assets import ModelUnavailable
from .encoder import NOT_MONEY

MODEL_ENV = "OPENBOOKS_RUST_ONNX_MODEL"
INPUTS = ("word_ids", "shape_ids", "boxes", "padding", "row_features", "header_ids")
ONE_TOKEN_PAD = (0, 0, [0, 0, 0, 0], True, [NOT_MONEY, 0], [0, 0, 0])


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

            return cls(RoleOnnx(runtime, graph, digest, identity["weights_sha256"],
                                identity["calibration_sha256"], torch.get_num_threads()))
        except (ImportError, OSError, RuntimeError, ValueError) as error:
            raise ModelUnavailable(f"Cannot load Rust ONNX inference ({type(error).__name__}). Check the runtime and graph digests.") from error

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
