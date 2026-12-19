"""Trusted host observations for one upright PNG. Identity pixel transform."""

import re
from dataclasses import dataclass
from hashlib import sha256

from ..verify.viterbi_chain import MAX_I64, MIN_I64


@dataclass(frozen=True)
class Cell:
    evidence_id: str
    role: str
    box: tuple[int, int, int, int]
    raw: tuple[str, ...]


@dataclass(frozen=True)
class CandidateLattice:
    document_hash: str
    currency: str
    provider: str
    checkpoint: str
    cells: tuple[Cell, ...]  # opening, signed delta, balance, ..., closing


def minor(raw):
    if (
        type(raw) is not str
        or len(raw) > 22
        or not re.fullmatch(r"-?[0-9]+\.[0-9]{2}", raw)
    ):
        raise ValueError("unsupported format")
    value = int(raw.replace(".", ""))
    if not MIN_I64 <= value <= MAX_I64:
        raise OverflowError
    return value


def validate(data, source, size, row_count):
    if (
        type(row_count) is not int
        or not 1 <= row_count <= 5000
        or len(data.cells) != 2 * row_count + 1
        or data.document_hash != sha256(source).hexdigest()
        or data.currency not in ("INR", "USD", "EUR")
        or not all(
            type(s) is str and s.strip() and len(s) <= 128
            for s in (data.provider, data.checkpoint)
        )
    ):
        raise ValueError
    ids = set()
    # Require disjoint printed regions, including distinct opening and closing.
    active = []
    for i, cell in enumerate(data.cells):
        x, y, right, bottom = cell.box
        if (
            any(type(v) is not int for v in cell.box)
            or not (0 <= x < right <= size[0] and 0 <= y < bottom <= size[1])
            or type(cell.evidence_id) is not str
            or not cell.evidence_id.strip()
            or len(cell.evidence_id) > 128
            or cell.evidence_id in ids
            or cell.role != ("delta" if i % 2 else "balance")
            or type(cell.raw) is not tuple
            or not 1 <= len(cell.raw) <= 5
        ):
            raise ValueError
        ids.add(cell.evidence_id)
        if active and y < active[-1][1]:
            raise ValueError
        active = [b for b in active if b[3] > y]
        if any(x < b[2] and right > b[0] for b in active):
            raise ValueError
        active.append(cell.box)
    return [[minor(raw) for raw in cell.raw] for cell in data.cells]
