"""Fail-closed independent OCR verification for ambiguous financial cells.

Never mutates or substitutes financial digits: it only confirms an existing reading when an
independent OCR pass matches the exact decimal value above the confidence threshold.
"""
from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import asdict, dataclass
from decimal import Decimal

from openbooks.core.errors import Refusal
from openbooks.core.normalise import to_dec


@dataclass(frozen=True)
class CellCheck:
    page: int
    box: tuple[float, float, float, float]
    raw: str
    verified: str | None
    status: str  # "confirmed" | "mismatch" | "low_confidence" | "unavailable"
    primary_conf: float | None
    verifier_conf: float | None

    def to_dict(self) -> dict:
        return {**asdict(self), "box": [round(float(v), 1) for v in self.box]}


def _parse_money(raw: str | None) -> Decimal | None:
    if not raw or not raw.strip():
        return None
    try:
        return to_dec(raw.strip(), "cell_verify", dr_cr=True)
    except Refusal:
        return None


def verify_financial_cell(
    raw_text: str,
    primary_conf: float | None,
    reread_fn: Callable[[], tuple[str, float | None] | None],
    *,
    page: int = 1,
    box: tuple[float, float, float, float] = (0.0, 0.0, 0.0, 0.0),
    min_conf: float = 0.30,
) -> CellCheck:
    """Check one cell reading against an independent OCR call without rewriting the value."""
    primary_val = _parse_money(raw_text)
    if primary_val is None:
        return CellCheck(page, box, raw_text, None, "unavailable", primary_conf, None)
    try:
        res = reread_fn()
    except Exception:
        return CellCheck(page, box, raw_text, None, "unavailable", primary_conf, None)
    if res is None:
        return CellCheck(page, box, raw_text, None, "unavailable", primary_conf, None)
    ver_text, ver_conf = res
    ver_val = _parse_money(ver_text)
    if ver_val is None:
        return CellCheck(page, box, raw_text, ver_text, "mismatch", primary_conf, ver_conf)
    def marker(text: str) -> str:
        suffix = text.strip()[-2:].lower()
        return suffix if suffix in ("dr", "cr") else ""

    if marker(raw_text) != marker(ver_text) or ver_val != primary_val:
        return CellCheck(page, box, raw_text, ver_text, "mismatch", primary_conf, ver_conf)
    if ver_conf is None or not math.isfinite(ver_conf) or not min_conf <= ver_conf <= 1:
        return CellCheck(page, box, raw_text, ver_text, "low_confidence", primary_conf, ver_conf)
    return CellCheck(page, box, raw_text, ver_text, "confirmed", primary_conf, ver_conf)
