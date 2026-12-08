import hashlib
import sys
from types import SimpleNamespace

import pytest

from openbooks.statements.assets import ModelUnavailable

torch = pytest.importorskip("torch")
rust = pytest.importorskip("openbooks.statements.rust_inference")


def test_rust_model_requires_runtime_and_digest_when_selected(monkeypatch):
    monkeypatch.delenv(rust.MODEL_ENV, raising=False)
    assert rust.RustOnnxNet.configured({}) is None
    monkeypatch.setenv(rust.MODEL_ENV, "candidate.onnx")
    monkeypatch.setenv(rust.DIGEST_ENV, "0" * 64)
    monkeypatch.setattr(rust, "_default_runtime", lambda: None)
    with pytest.raises(ModelUnavailable, match="runtime library"):
        rust.RustOnnxNet.configured({})


def test_required_rust_backend_fails_closed_when_bundled_graph_is_missing(monkeypatch, tmp_path):
    monkeypatch.setattr(rust, "MODELS_DIR", tmp_path)
    monkeypatch.delenv(rust.MODEL_ENV, raising=False)
    monkeypatch.setenv("OPENBOOKS_RUST_REQUIRED", "1")
    with pytest.raises(ModelUnavailable, match="bundled graph is missing"):
        rust.RustOnnxNet.configured({})


def test_bundled_graph_is_the_default_and_uses_its_digest_manifest(tmp_path, monkeypatch):
    graph = tmp_path / rust.DEFAULT_MODEL
    graph.write_bytes(b"native graph")
    digest = hashlib.sha256(graph.read_bytes()).hexdigest()
    graph.with_suffix(graph.suffix + ".sha256").write_text(digest, encoding="ascii")
    monkeypatch.setattr(rust, "MODELS_DIR", tmp_path)
    monkeypatch.delenv(rust.MODEL_ENV, raising=False)
    monkeypatch.delenv(rust.DIGEST_ENV, raising=False)
    monkeypatch.setattr(rust, "_default_runtime", lambda: "ort.dll")
    calls = []

    class RoleOnnx:
        def __init__(self, *args):
            calls.append(args)

    monkeypatch.setitem(sys.modules, "openbooks.statements._openbooks_ml", SimpleNamespace(RoleOnnx=RoleOnnx))
    identity = {"weights_sha256": "1" * 64, "calibration_sha256": "2" * 64}
    assert isinstance(rust.RustOnnxNet.configured(identity).session, RoleOnnx)
    assert calls[0][:3] == ("ort.dll", graph, digest)


def test_rust_model_adapter_masks_single_token_padding_and_preserves_batch_shape():
    class Session:
        def logits(self, inputs):
            assert inputs["padding"] == [False, True]
            assert inputs["row_features"][1] == [5, 0]
            return [[1.0] * 6, [0.0] * 6], [[2.0] * 4, [0.0] * 4]

    sizes = ((), (), (4,), (), (2,), (3,))
    batch = tuple(torch.zeros((2, 1, *size), dtype=torch.int64) for size in sizes)
    roles, types = rust.RustOnnxNet(Session())(*batch)

    assert roles.shape == (2, 1, 6) and roles.dtype == torch.float32
    assert types.shape == (2, 1, 4) and types.dtype == torch.float32
    assert (roles == 1).all() and (types == 2).all()
