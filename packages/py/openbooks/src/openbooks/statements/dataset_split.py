"""Deterministic dataset splitting grouped by (bank, template) to prevent layout leakage."""
from __future__ import annotations

import hashlib
from collections.abc import Iterable, Mapping


def group_key(record: Mapping) -> tuple[str, str]:
    bank = str(record.get("bank", "")).strip().lower()
    template = str(record.get("template", "")).strip().lower()
    if not bank or not template:
        raise ValueError("each record requires non-empty 'bank' and 'template' fields")
    return bank, template


def _bucket(key: tuple[str, str], seed: int) -> float:
    digest = hashlib.sha256(f"{seed}:{key[0]}\x1f{key[1]}".encode("utf-8")).digest()
    return int.from_bytes(digest[:8], "big") / float(1 << 64)


def split_by_bank_template(
    records: Iterable[Mapping],
    *,
    val_ratio: float = 0.15,
    test_ratio: float = 0.15,
    seed: int = 42,
) -> dict[str, list[dict]]:
    """Split records into train/val/test so every (bank, template) pair lives in exactly one split."""
    if not (0.0 <= val_ratio < 1.0 and 0.0 <= test_ratio < 1.0 and val_ratio + test_ratio < 1.0):
        raise ValueError("val_ratio and test_ratio must be non-negative and sum to < 1")
    out: dict[str, list[dict]] = {"train": [], "val": [], "test": []}
    for rec in records:
        score = _bucket(group_key(rec), seed)
        if score < test_ratio:
            out["test"].append(dict(rec))
        elif score < test_ratio + val_ratio:
            out["val"].append(dict(rec))
        else:
            out["train"].append(dict(rec))
    return out


def assert_no_template_leakage(splits: Mapping[str, Iterable[Mapping]]) -> None:
    """Raise ValueError if any (bank, template) pair appears in more than one split."""
    seen: dict[tuple[str, str], str] = {}
    for name, items in splits.items():
        for rec in items:
            key = group_key(rec)
            prev = seen.get(key)
            if prev is not None and prev != name:
                raise ValueError(f"template leakage: {key} appears in both {prev!r} and {name!r}")
            seen[key] = name
