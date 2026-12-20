import os
import subprocess
import sys
from types import ModuleType, SimpleNamespace
from decimal import Decimal

import pytest

from openbooks.statements.assets import ModelUnavailable

rust = pytest.importorskip("openbooks.statements.rust_inference")


@pytest.mark.parametrize("value", ["0", "-1", "", "1.5", "abc"])
def test_invalid_threads_rejected_before_native_load(monkeypatch, value):
    monkeypatch.setenv(rust.MODEL_ENV, "candidate.onnx")
    monkeypatch.setenv(rust.RUNTIME_ENV, "runtime")
    monkeypatch.setenv(rust.DIGEST_ENV, "a" * 64)
    monkeypatch.setenv("OPENBOOKS_RUST_ONNX_THREADS", value)
    with pytest.raises(ModelUnavailable, match="OPENBOOKS_RUST_ONNX_THREADS"):
        rust.RustOnnxNet.configured({})


def test_rust_model_requires_runtime_and_digest_when_selected(monkeypatch):
    monkeypatch.delenv(rust.MODEL_ENV, raising=False)
    assert rust.RustOnnxNet.configured({}) is None
    monkeypatch.setenv(rust.MODEL_ENV, "candidate.onnx")
    monkeypatch.delenv("OPENBOOKS_RUST_ORT_LIBRARY", raising=False)
    monkeypatch.setenv(rust.DIGEST_ENV, "a" * 64)
    monkeypatch.setattr(rust, "_default_runtime", lambda: None)
    with pytest.raises(ModelUnavailable, match="OPENBOOKS_RUST_ORT_LIBRARY"):
        rust.RustOnnxNet.configured({})


def test_bundled_graph_selects_rust_by_default_and_fails_closed(monkeypatch, tmp_path):
    import hashlib

    graph = tmp_path / rust.DEFAULT_MODEL
    graph.write_bytes(b"synthetic onnx graph")
    digest = hashlib.sha256(graph.read_bytes()).hexdigest()
    graph.with_suffix(graph.suffix + ".sha256").write_text(digest, encoding="ascii")
    capi = tmp_path / "onnxruntime" / "capi"
    capi.mkdir(parents=True)
    runtime = capi / ("onnxruntime.dll" if os.name == "nt" else "libonnxruntime.so")
    runtime.write_bytes(b"synthetic runtime marker")
    ort = ModuleType("onnxruntime")
    ort.__file__ = str(capi.parent / "__init__.py")
    monkeypatch.setitem(sys.modules, "onnxruntime", ort)
    monkeypatch.setattr(rust, "MODELS_DIR", tmp_path)

    calls = []
    extension = ModuleType("openbooks.statements._openbooks_ml")
    extension.RoleOnnx = lambda *args: calls.append(args) or SimpleNamespace()
    monkeypatch.setitem(sys.modules, "openbooks.statements._openbooks_ml", extension)
    for name in (rust.MODEL_ENV, rust.RUNTIME_ENV, rust.DIGEST_ENV):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("OPENBOOKS_RUST_REQUIRED", "1")

    selected = rust.RustOnnxNet.configured({"weights_sha256": "a" * 64, "calibration_sha256": "b" * 64})

    assert isinstance(selected, rust.RustOnnxNet)
    assert calls == [(str(runtime.resolve()), graph, digest, "a" * 64, "b" * 64, 4)]
    graph.unlink()
    with pytest.raises(ModelUnavailable, match="bundled graph is missing"):
        rust.RustOnnxNet.configured({})


def test_rust_model_adapter_sends_words_and_calibration_to_native_session():
    class Session:
        def predict_words(self, words, *calibration):
            assert words == ["positioned word"]
            assert calibration == (0.5, 0.9, 1.5, 0.8)
            return [(0, 3, [3], 2, [2])]

    class Calibrator:
        def __init__(self, temperature, qhat):
            self.temperature, self.qhat = temperature, qhat

    result = rust.RustOnnxNet(Session()).predict(
        ["positioned word"], Calibrator(0.5, 0.9), Calibrator(1.5, 0.8)
    )
    assert result == [(0, 3, [3], 2, [2])]


def test_rust_model_adapter_sends_minor_units_and_role_sets_to_native_resolver():
    class Session:
        def resolve_chain(self, rows, opening, closing):
            assert rows == [([2500, 7500], [[3, 5], [5, 4]])]
            assert (opening, closing) == (10000, 7500)
            return [[3, 5]]

    from openbooks.statements.pdf_words import Word
    from openbooks.statements.roles import Pred, Predictions

    words = [Word("25.00", 0, 0, 10, 10, 1, None, 100, 100),
             Word("75.00", 0, 20, 10, 30, 1, None, 100, 100)]
    table = {
        words[0]: Pred("debit", ("debit", "balance"), "money", ("money",)),
        words[1]: Pred("balance", ("balance", "credit"), "money", ("money",)),
    }
    predictions = Predictions(table, native_resolver=rust.RustOnnxNet(Session()))
    result = predictions.resolve_chain(
        [words], Decimal("100.00"), Decimal("75.00"),
        lambda word: Decimal("25.00") if word is words[0] else Decimal("75.00"),
    )
    assert result == [{words[0]: "debit", words[1]: "balance"}]


def test_role_model_maps_native_predictions_without_torch():
    from openbooks.statements.calibration import Calibrator
    from openbooks.statements.pdf_words import Word
    from openbooks.statements.roles import Pred, RoleModel

    class Session:
        def predict_words(self, words, *calibration):
            return [(0, 3, [3], 2, [2])]

    word = Word("1.00", 10, 20, 30, 40, 1, None, 100, 100)
    model = RoleModel(rust.RustOnnxNet(Session()), Calibrator(1, 0.5), Calibrator(1, 0.5))
    prediction = model.predict([[word]]).get(word)

    assert prediction == Pred("debit", ("debit",), "money", ("money",))


def test_rust_role_path_imports_without_numpy_or_torch():
    script = """
import importlib.abc, sys
class Block(importlib.abc.MetaPathFinder):
    def find_spec(self, fullname, path=None, target=None):
        if fullname == 'numpy' or fullname.startswith('numpy.') or fullname == 'torch' or fullname.startswith('torch.'):
            raise ModuleNotFoundError(fullname)
sys.meta_path.insert(0, Block())
from openbooks.statements.roles import RoleModel
from openbooks.statements.calibration import Calibrator
assert Calibrator(1.0, 0.5).qhat == 0.5
"""
    subprocess.run([sys.executable, "-c", script], check=True, env=os.environ.copy())
