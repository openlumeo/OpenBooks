import pytest

from openbooks.statements.assets import ModelUnavailable

torch = pytest.importorskip("torch")
rust = pytest.importorskip("openbooks.statements.rust_inference")


def test_rust_model_requires_runtime_and_digest_when_selected(monkeypatch):
    monkeypatch.delenv(rust.MODEL_ENV, raising=False)
    assert rust.RustOnnxNet.configured({}) is None
    monkeypatch.setenv(rust.MODEL_ENV, "candidate.onnx")
    monkeypatch.delenv("OPENBOOKS_RUST_ORT_LIBRARY", raising=False)
    with pytest.raises(ModelUnavailable, match="OPENBOOKS_RUST_ORT_LIBRARY"):
        rust.RustOnnxNet.configured({})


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
