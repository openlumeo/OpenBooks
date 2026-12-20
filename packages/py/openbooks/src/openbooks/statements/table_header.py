"""Column detection for a statement table: header-line roles and which header column a word belongs to."""
from __future__ import annotations

import re

from openbooks.statements.pdf_words import _MONEY, Word


HEADER = {
    "date": {"date", "दिनांक", "तारीख", "তারিখ"},
    "desc": {"description", "narration", "particulars", "details", "remarks", "विवरण", "ब्योरा", "বিবরণ"},
    "debit": {"debit", "debits", "withdrawal", "withdrawals", "dr", "नामे", "डेबिट", "निकासी", "ডেবিট", "উত্তোলন"},
    "credit": {"credit", "credits", "deposit", "deposits", "cr", "जमा", "क्रेडिट", "জমা", "ক্রেডিট"},
    "balance": {"balance", "शेष", "बैलेंस", "ব্যালেন্স", "জের"},
    "amount": {"amount", "amt", "राशि", "পরিমাণ"},
    "ind": {"crdr", "drcr", "dc", "cd", "type"},
}
_IND = {"cr": "credit", "credit": "credit", "dr": "debit", "debit": "debit"}


def _header_cols(line: list[Word]):
    """(mode, {role: Word}) for a header line. mode 'split' = Debit and Credit columns; 'single' = one Amount column
    plus a Cr/Dr marker. None if the line is not a header."""
    if any(_MONEY.match(w.text) for w in line):
        return None
    found: dict[str, list[tuple[int, Word]]] = {}
    for i, w in enumerate(line):
        t = re.sub(r"[^a-zऀ-ॿঀ-৿]", "", w.text.lower())
        for role, names in HEADER.items():
            if t in names:
                found.setdefault(role, []).append((i, w))
    split = {"date", "debit", "credit", "balance"} <= found.keys()
    single = {"date", "amount", "balance"} <= found.keys() and not ({"debit", "credit"} & found.keys())
    if not (split or single):
        return None
    cols = {}
    for role, hits in found.items():
        pick = hits[0][1]
        if role == "date":
            pick = next((w for i, w in hits if not (i and line[i - 1].text.lower() == "value")), pick)
        cols[role] = pick
    return ("split" if split else "single"), cols


def _near(w: Word, cols: dict[str, Word], roles: tuple[str, ...]) -> str:
    return min(roles, key=lambda r: min(abs(w.cx - cols[r].cx), abs(w.x1 - cols[r].x1)))


def column_bounds(cols: dict[str, Word], roles: tuple[str, ...], page_width: float | None = None) -> dict[str, tuple[float, float]]:
    """Horizontal [x0, x1] intervals derived from sorted header anchor midpoints."""
    present = sorted((r for r in roles if r in cols), key=lambda r: cols[r].cx)
    if not present:
        return {}
    bounds: dict[str, tuple[float, float]] = {}
    for i, role in enumerate(present):
        left = 0.0 if i == 0 else (cols[present[i - 1]].x1 + cols[role].x0) / 2.0
        right = (page_width if page_width is not None else float("inf")) if i == len(present) - 1 else (cols[role].x1 + cols[present[i + 1]].x0) / 2.0
        bounds[role] = (left, right)
    return bounds


def assign_column(w: Word, cols: dict[str, Word], roles: tuple[str, ...]) -> str:
    """Assign a word to a role using header midpoint intervals, falling back to nearest anchor."""
    bounds = column_bounds(cols, roles, getattr(w, "pw", None))
    for role, (lo, hi) in bounds.items():
        if lo <= w.cx < hi:
            return role
    return _near(w, cols, roles)


def find_headers(lines: list[list[Word]]) -> list[tuple[int, tuple[str, dict[str, Word]]]]:
    """Return every candidate header line on a page with its (mode, cols)."""
    return [(i, h) for i, ln in enumerate(lines) if (h := _header_cols(ln))]


def layout_review_reason(lines: list[list[Word]]) -> str | None:
    """Distinguish multiple header candidates (AMBIGUOUS_LAYOUT) from a missing header without altering error codes."""
    count = len(find_headers(lines))
    if count > 1:
        return "AMBIGUOUS_LAYOUT"
    if count == 0:
        return "MISSING_HEADER"
    return None


def find_header(lines: list[list[Word]]):
    """(line index, (mode, cols)) of the first line that is a table header, or None."""
    return next(((i, h) for i, ln in enumerate(lines) if (h := _header_cols(ln))), None)
