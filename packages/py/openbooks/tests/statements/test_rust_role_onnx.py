import hashlib
import importlib
import os
from pathlib import Path

import pytest


def test_rust_role_onnx_matches_python_onnx_on_statement():
    paths = (
        os.environ.get("OPENBOOKS_TEST_ORT_LIBRARY"),
        os.environ.get("OPENBOOKS_TEST_ROLE_ONNX"),
        os.environ.get("OPENBOOKS_TEST_ROLE_PDF"),
    )
    if not all(paths):
        pytest.skip("requires explicit runtime, dynamic ONNX model, and PDF fixture paths")

    np = pytest.importorskip("numpy")
    ort = pytest.importorskip("onnxruntime")
    pytest.importorskip("torch")
    native = importlib.import_module("openbooks.statements._openbooks_ml")
    from openbooks.core.params import Params
    from openbooks.statements.assets import CALIBRATION_NAME, MODELS_DIR, WEIGHTS_NAME
    from openbooks.statements.encoder import tensors, windows
    from openbooks.statements.pdf_front import read_words

    runtime, artifact, fixture = (Path(p).resolve(strict=True) for p in paths)
    hashes = [
        hashlib.sha256(path.read_bytes()).hexdigest()
        for path in (artifact, MODELS_DIR / WEIGHTS_NAME, MODELS_DIR / CALIBRATION_NAME)
    ]
    with pytest.raises(ValueError, match="digest mismatch"):
        native.RoleOnnx(runtime, artifact, "0" * 64, *hashes[1:], 4)
    with pytest.raises(ValueError, match="identity mismatch"):
        native.RoleOnnx(runtime, artifact, *hashes[:2], "0" * 64, 4)
    candidate = native.RoleOnnx(runtime, artifact, *hashes, 4)

    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 4
    baseline = ort.InferenceSession(str(artifact), opts, providers=["CPUExecutionProvider"])
    pages, _ = read_words(fixture, Params(ocr=False))
    words = [word for page in pages for word in page]
    matched_tokens = 0
    for indexes in windows(words):
        if len(indexes) < 2:
            continue
        batch = [tensor.numpy() for tensor in tensors(words, indexes, "cpu")]
        reference = baseline.run(None, dict(zip(("W", "S", "X", "pad", "R", "H"), batch)))
        window = dict(zip(
            ("word_ids", "shape_ids", "boxes", "padding", "row_features", "header_ids"),
            (tensor[0].tolist() for tensor in batch),
        ))
        rust = candidate.logits(window)
        for actual, expected in zip(rust, reference):
            np.testing.assert_allclose(actual, expected[0], rtol=1e-6, atol=1e-6)
        with pytest.raises(ValueError, match="matching token inputs"):
            candidate.logits({**window, "boxes": []})
        with pytest.raises(ValueError, match="feature index out of range"):
            candidate.logits({**window, "word_ids": [-1] * len(indexes)})
        matched_tokens += len(indexes)
    assert matched_tokens >= 2
