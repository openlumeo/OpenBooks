import sys
from pathlib import Path

import pytest

pytest.importorskip("onnx")
pytest.importorskip("onnxruntime")
pytest.importorskip("onnxscript")
import torch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import export_onnx_roles as export  # noqa: E402


class _Calibrator:
    def sets(self, logits):
        return [tuple([int(row.argmax())]) for row in logits]


class _Model:
    role_cal = _Calibrator()
    type_cal = _Calibrator()


def test_synthetic_window_is_deterministic_and_matches_role_input_shapes():
    left, right = export.synthetic_window(), export.synthetic_window()
    assert all(torch.equal(a, b) for a, b in zip(left, right))
    assert [tuple(value.shape) for value in left] == [(1, 2), (1, 2), (1, 2, 4), (1, 2), (1, 2, 2), (1, 2, 3)]
    assert left[3].tolist() == [[False, False]]


def test_synthetic_parity_checks_both_role_heads():
    class Net:
        def __call__(self, *batch):
            role, vtype = torch.zeros((1, 2, 6)), torch.zeros((1, 2, 4))
            role[0, 0, 1], role[0, 1, 0] = 1, 1
            vtype[0, 0, 1], vtype[0, 1, 0] = 1, 1
            return role, vtype

    class Session:
        def run(self, _names, inputs):
            assert inputs["W"].shape == (1, 2)
            return tuple(value.numpy() for value in Net()(*export.synthetic_window()))

    report = export.parity_batches(Net(), Session(), _Model(), [export.synthetic_window()], dynamic=True)
    assert report["tokens"] == 2
    assert report["role_head"]["argmax_equal"] == 2
    assert report["type_head"]["argmax_equal"] == 2
    assert report["role_head"]["sets_equal"] == report["type_head"]["sets_equal"] == 2
