import hashlib
import sys
from decimal import Decimal
from types import ModuleType

import pytest

from openbooks.statements.assets import ModelUnavailable

rust = pytest.importorskip("openbooks.statements.rust_inference")

IDENTITY = {"weights_sha256": "a" * 64, "calibration_sha256": "b" * 64}


@pytest.fixture
def staged_graph(monkeypatch, tmp_path):
    graph = tmp_path / rust.DEFAULT_MODEL
    graph.write_bytes(b"synthetic onnx graph")
    digest = hashlib.sha256(graph.read_bytes()).hexdigest()
    graph.with_suffix(graph.suffix + ".sha256").write_text(digest, encoding="ascii")
    runtime = tmp_path / "libonnxruntime.so"
    runtime.write_bytes(b"synthetic runtime marker")
    monkeypatch.setattr(rust, "MODELS_DIR", tmp_path)
    for name in (rust.MODEL_ENV, rust.RUNTIME_ENV, rust.DIGEST_ENV, "OPENBOOKS_RUST_ONNX_THREADS"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv(rust.RUNTIME_ENV, str(runtime))
    return graph, digest


def install_extension(monkeypatch, role_onnx):
    extension = ModuleType("openbooks.statements._openbooks_ml")
    extension.RoleOnnx = role_onnx
    monkeypatch.setitem(sys.modules, "openbooks.statements._openbooks_ml", extension)


@pytest.mark.parametrize("threads", ["0", "-3", "abc", ""])
def test_invalid_thread_count_fails_closed_before_loading_the_extension(monkeypatch, staged_graph, threads):
    install_extension(monkeypatch, lambda *args: pytest.fail("extension must not load"))
    monkeypatch.setenv("OPENBOOKS_RUST_ONNX_THREADS", threads)
    with pytest.raises(ModelUnavailable, match="positive integer"):
        rust.RustOnnxNet.configured(IDENTITY)


def test_thread_count_defaults_to_four_and_is_passed_through(monkeypatch, staged_graph):
    graph, digest = staged_graph
    calls = []
    install_extension(monkeypatch, lambda *args: calls.append(args) or object())
    rust.RustOnnxNet.configured(IDENTITY)
    assert calls[0][-1] == 4

    monkeypatch.setenv("OPENBOOKS_RUST_ONNX_THREADS", "2")
    rust.RustOnnxNet.configured(IDENTITY)
    assert calls[1][-1] == 2


@pytest.mark.parametrize("bad_digest", ["a" * 63, "a" * 65, "g" * 64, "A" * 64])
def test_malformed_digest_is_refused(monkeypatch, staged_graph, bad_digest):
    install_extension(monkeypatch, lambda *args: pytest.fail("extension must not load"))
    monkeypatch.setenv(rust.DIGEST_ENV, bad_digest)
    with pytest.raises(ModelUnavailable, match="valid model digest"):
        rust.RustOnnxNet.configured(IDENTITY)


def test_missing_digest_manifest_is_refused(monkeypatch, staged_graph):
    graph, _ = staged_graph
    graph.with_suffix(graph.suffix + ".sha256").unlink()
    install_extension(monkeypatch, lambda *args: pytest.fail("extension must not load"))
    with pytest.raises(ModelUnavailable, match="digest manifest is missing"):
        rust.RustOnnxNet.configured(IDENTITY)


def test_extension_runtime_error_is_mapped_to_model_unavailable(monkeypatch, staged_graph):
    def broken(*args):
        raise RuntimeError("ort session refused the graph")

    install_extension(monkeypatch, broken)
    with pytest.raises(ModelUnavailable, match="RuntimeError"):
        rust.RustOnnxNet.configured(IDENTITY)


def test_missing_identity_key_is_not_silently_accepted(monkeypatch, staged_graph):
    install_extension(monkeypatch, lambda *args: object())
    with pytest.raises(KeyError):
        rust.RustOnnxNet.configured({"weights_sha256": "a" * 64})


class FailingSession:
    def __init__(self, error):
        self.error = error

    def predict_words(self, *args):
        raise self.error

    def resolve_chain(self, *args):
        raise self.error


class Calibrator:
    temperature, qhat = 1.0, 0.5


@pytest.mark.parametrize("error", [RuntimeError("bad tensor"), ValueError("bad shape")])
def test_predict_failures_are_mapped_to_model_unavailable(error):
    net = rust.RustOnnxNet(FailingSession(error))
    with pytest.raises(ModelUnavailable, match=type(error).__name__):
        net.predict(["word"], Calibrator(), Calibrator())


def test_resolve_chain_attribute_failure_is_mapped_to_model_unavailable():
    net = rust.RustOnnxNet(object())
    with pytest.raises(ModelUnavailable, match="AttributeError"):
        net.resolve_chain([], None, None, lambda word: Decimal("1.00"))


def test_resolve_chain_runtime_failure_is_mapped_to_model_unavailable():
    net = rust.RustOnnxNet(FailingSession(RuntimeError("native crash")))
    with pytest.raises(ModelUnavailable, match="RuntimeError"):
        net.resolve_chain([], None, None, lambda word: Decimal("1.00"))


def test_fractional_minor_units_raise_value_error_for_python_fallback():
    net = rust.RustOnnxNet(FailingSession(AssertionError("must not reach native")))

    class Token:
        def __init__(self, value):
            self.value = value

    with pytest.raises(ValueError, match="minor units"):
        net.resolve_chain([([Token("1.005")], [])], None, None, lambda word: Decimal(word.value))
