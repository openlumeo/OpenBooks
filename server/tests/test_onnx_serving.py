import copy
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
import torch

ROOT = Path(__file__).resolve().parents[2]
ONNX = ROOT / "models" / "onnx" / "role-net.onnx"
SAMPLE = ROOT / "data/raw/agami_indian_bank_statements/train/India_Bank_Statement_Digital_Type1/00003.pdf"

@pytest.mark.skipif(not (ONNX.is_file() and SAMPLE.is_file()), reason="ONNX export or sample statement missing")
def test_onnx_logits_match_torch(monkeypatch):
    pytest.importorskip("onnxruntime")
    from openbooks.core.params import Params
    from openbooks.statements.pdf_front import read_words
    from openbooks.statements.roles import RoleModel
    from openbooks_server import inference

    model = RoleModel.load()
    cpu_model = copy.copy(model)
    cpu_model.net = copy.deepcopy(model.net).cpu()
    cpu_model.dev = torch.device("cpu")
    pages, _ = read_words(SAMPLE, Params(ocr=False))
    words = [word for page in pages for word in page]
    reference = inference.logits_batched(cpu_model, words)
    monkeypatch.setenv(inference.ONNX_ENV, str(ONNX))
    served = inference.logits_batched(inference.onnx_model(model), words)
    assert (reference[0].argmax(1) == served[0].argmax(1)).all()
    assert float(np.abs(reference[0] - served[0]).max()) < 1e-3


def test_onnx_model_is_identity_without_env(monkeypatch):
    from openbooks_server import inference

    monkeypatch.delenv(inference.ONNX_ENV, raising=False)
    sentinel = object()
    assert inference.onnx_model(sentinel) is sentinel


def test_batched_role_endpoint_delegates_to_native_predictions(monkeypatch):
    from openbooks.statements.roles import Predictions
    from openbooks.statements.rust_inference import RustOnnxNet
    from openbooks_server import inference

    pages = [[object()]]
    expected = Predictions({})
    calls = []
    model = SimpleNamespace(net=RustOnnxNet(None), predict=lambda value: calls.append(value) or expected)

    def unexpected(*args, **kwargs):
        raise AssertionError("Rust inference must not be called as a Torch module")

    monkeypatch.setattr(inference, "logits_batched", unexpected)
    timings = {}

    assert inference.predict_batched(model, pages, timings) is expected
    assert calls == [pages]
    assert timings["model"] >= 0
    assert timings["calibration"] == 0.0


def test_native_role_summary_reports_cpu(monkeypatch):
    from openbooks_server import inference

    monkeypatch.setattr(inference, "read_words", lambda *_: ([], "pdf_text"))
    monkeypatch.setattr(inference, "_layout_roles", lambda *_: ({}, None))
    model = SimpleNamespace(dev=None, identity={})
    assert inference.infer_file(Path("sample.pdf"), None, model)["summary"]["device"] == "cpu"


def test_dynamic_onnx_uses_the_live_length_and_requires_matching_identity(monkeypatch):
    from openbooks.statements.assets import ModelUnavailable
    from openbooks_server import inference

    model = SimpleNamespace(identity={"weights_sha256": "expected"})
    net = inference.OnnxNet.__new__(inference.OnnxNet)
    net.dynamic, net.identity, net.maxlen = True, {"weights_sha256": "different"}, 512
    monkeypatch.setenv(inference.ONNX_ENV, "candidate")
    monkeypatch.setattr(inference, "_ONNX_CACHE", {"candidate": net})
    with pytest.raises(ModelUnavailable, match="identity"):
        inference.onnx_model(model)

    net.identity = model.identity
    assert inference.onnx_model(model).net is net
    for tokens, expected in ((1, 2), (4, 4)):
        value = torch.zeros((1, tokens))
        window = (value, value, value, value.bool(), torch.zeros((1, tokens, 2)), value)
        assert all(array.shape[1] == expected for array in net._padded(window, tokens).values())
