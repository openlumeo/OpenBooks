import random
import sys
from types import SimpleNamespace

import pytest

pytest.importorskip("torch")

from openbooks.statements import encoder
from openbooks.statements.pdf_words import Word


def test_rust_row_features_matches_reference(monkeypatch):
    rust = pytest.importorskip("openbooks.statements._openbooks_ml")
    monkeypatch.setenv("OPENBOOKS_RUST_ML", "1")
    randomizer = random.Random(2718)
    cases = [
        ([], []),
        ([[10, 20, 20, 24]] * 8, [True] * 7 + [False]),
        ([[0, 0, 3, 4], [4, 3, 7, 7], [8, 5, 11, 9]], [True] * 3),
    ]
    for count in (1, 3, 17, 64, 512):
        for _ in range(10):
            boxes = [[x, y, x + w, y + h] for x, y, w, h in (
                (randomizer.randrange(30), randomizer.randrange(100), randomizer.randrange(30), randomizer.randrange(15))
                for _ in range(count)
            )]
            cases.append((boxes, [randomizer.choice((True, False)) for _ in boxes]))

    for boxes, money in cases:
        assert encoder._row_features_for_model(boxes, money) == encoder.row_features(boxes, money)
    with pytest.raises(ValueError, match="normalized box"):
        rust.row_features([[0, 0, 1001, 10]], [True])
    with pytest.raises(ValueError, match="normalized box"):
        rust.row_features([[0, 0, 1, 10]], [])


def test_role_tensor_can_use_rust_row_features(monkeypatch):
    rust = pytest.importorskip("openbooks.statements._openbooks_ml")
    words = [
        Word("32.00", 25, 4, 30, 8, 1, None, 100, 100),
        Word("Paid", 10, 4, 15, 8, 1, None, 100, 100),
        Word("54.00", 35, 4, 40, 8, 1, None, 100, 100),
    ]
    monkeypatch.delenv("OPENBOOKS_RUST_ML", raising=False)
    reference = encoder.tensors(words, [0, 1, 2], "cpu")
    original = rust.row_features
    calls = []

    def record(boxes, money):
        calls.append(money)
        return original(boxes, money)

    monkeypatch.setattr(rust, "row_features", record)
    monkeypatch.setenv("OPENBOOKS_RUST_ML", "1")
    actual = encoder.tensors(words, [0, 1, 2], "cpu")

    assert calls == [[True, False, True]]
    assert all(a.equal(b) for a, b in zip(actual, reference))


def test_row_features_use_native_by_default_when_extension_is_present(monkeypatch):
    calls = []
    monkeypatch.delenv("OPENBOOKS_RUST_ML", raising=False)
    monkeypatch.setitem(sys.modules, "openbooks.statements._openbooks_ml",
                        SimpleNamespace(row_features=lambda boxes, money: calls.append(money) or [[1, 1]]))

    assert encoder._row_features_for_model([[0, 0, 10, 10]], [True]) == [[1, 1]]
    assert calls == [[True]]


def test_required_native_row_features_fail_closed_when_extension_is_missing(monkeypatch):
    monkeypatch.delenv("OPENBOOKS_RUST_ML", raising=False)
    monkeypatch.setenv("OPENBOOKS_RUST_REQUIRED", "1")
    # None makes the import fail even where the extension has been built next to the package.
    monkeypatch.setitem(sys.modules, "openbooks.statements._openbooks_ml", None)

    with pytest.raises(RuntimeError, match="Rust ML is required"):
        encoder._row_features_for_model([[0, 0, 10, 10]], [True])
