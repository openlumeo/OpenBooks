import json
from pathlib import Path

import pytest

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"


@pytest.fixture
def trainer(monkeypatch):
    pytest.importorskip("torch")
    pytest.importorskip("openbooks_lab.synth")
    monkeypatch.syspath_prepend(str(SCRIPTS))
    return pytest.importorskip("train_roles")


def window(word, label=0):
    return {"w": [word], "s": [1], "b": [[0, 0, 1, 1]], "y": [label], "t": [0]}


def test_uses_provenance_key_and_preserves_legacy_cache(trainer, tmp_path, monkeypatch):
    historical = tmp_path / "roles_dataset_1_0.pkl"
    historical.write_bytes(b"existing historical cache")
    recipe = trainer.training_recipe(1, 0, wide=False, families=False)
    calls = []

    def generate(seed, n_text, **kwargs):
        calls.append(seed)
        return [[window(seed + i)] for i in range(n_text)]

    monkeypatch.setattr(trainer, "windowed_documents", generate)
    monkeypatch.setattr(trainer, "data_runtime", lambda scans: {"python": "first"})
    first = trainer.prepare_training_data(tmp_path, recipe, {"synth.py": "before"}, (), refresh=False)
    assert first == trainer.prepare_training_data(tmp_path, recipe, {"synth.py": "before"}, (), refresh=False)
    assert len(calls) == len(recipe)
    other_source = trainer.prepare_training_data(tmp_path, recipe, {"synth.py": "after"}, (), refresh=False)
    monkeypatch.setattr(trainer, "data_runtime", lambda scans: {"python": "second"})
    other_runtime = trainer.prepare_training_data(tmp_path, recipe, {"synth.py": "before"}, (), refresh=False)
    assert len({first[1], other_source[1], other_runtime[1]}) == 3
    assert len(calls) == 3 * len(recipe)
    assert historical.read_bytes() == b"existing historical cache"

    payload = json.loads(other_runtime[1].read_text(encoding="utf-8"))
    del payload["provenance"]
    other_runtime[1].write_text(json.dumps(payload), encoding="utf-8")
    with pytest.raises(ValueError, match="provenance"):
        trainer.prepare_training_data(tmp_path, recipe, {"synth.py": "before"}, (), refresh=False)


@pytest.mark.parametrize(("calib", "error"), [
    ([], "one document per generated input"),
    ([[]], "no labeled windows"),
    ([[{**window(2), "y": []}]], "label lengths"),
    ([[window(1, label=1)]], "identical normalized document"),
])
def test_rejects_incomplete_and_leaking_splits(trainer, calib, error):
    recipe = {name: {"n_text": 1, "n_ocr": 0} for name in ("train", "calib", "test")}
    docs = {"train": [[window(1)]], "calib": calib, "test": [[window(3)]]}
    with pytest.raises(ValueError, match=error):
        trainer.validated_splits(docs, recipe, ())
