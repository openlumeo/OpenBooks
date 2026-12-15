from hashlib import sha256

import pytest

from scripts.v3_train import validate


def test_split_and_holdout(tmp_path):
    rows = []
    for split in ("train", "validation"):
        path = tmp_path / (split + ".lstmf")
        path.write_bytes(split.encode())
        rows.append(
            dict(
                file=path.name,
                approved=True,
                sha256=sha256(path.read_bytes()).hexdigest(),
                document=split,
                source=split,
                template=split,
                split=split,
            )
        )
    assert set(validate(rows, tmp_path, set())) == {"train", "validation"}
    with pytest.raises(ValueError):
        validate(rows, tmp_path, {"train"})
    for change in (
        dict(source="train"),
        dict(template="train"),
        dict(document="train"),
        dict(approved=False),
        dict(sha256="wrong"),
    ):
        with pytest.raises(ValueError):
            validate([rows[0], rows[1] | change], tmp_path, set())
