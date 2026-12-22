from __future__ import annotations

import pytest

from openbooks.statements.cell_verify import verify_financial_cell
from openbooks.statements.dataset_split import assert_no_template_leakage, split_by_bank_template
from openbooks.statements.pdf_words import Word
from openbooks.statements.table_header import assign_column, column_bounds, find_headers, layout_review_reason


def _w(text: str, x0: float, x1: float, y: float = 10.0) -> Word:
    return Word(text, x0, y, x1, y + 12.0, 1, 0.99, 600.0, 800.0)


def test_column_bounds_and_assign_column_use_header_intervals():
    cols = {
        "date": _w("Date", 40, 80),
        "debit": _w("Debit", 300, 340),
        "credit": _w("Credit", 400, 440),
        "balance": _w("Balance", 500, 560),
    }
    bounds = column_bounds(cols, ("debit", "credit", "balance"), page_width=600.0)
    assert bounds["debit"][0] == 0.0
    assert bounds["credit"] == pytest.approx((370.0, 470.0))
    assert bounds["balance"][1] == 600.0
    # Word sitting inside the wide balance cell right edge maps to balance.
    assert assign_column(_w("9,120.50", 565, 595, 40), cols, ("debit", "credit", "balance")) == "balance"
    assert assign_column(_w("250.00", 390, 430, 40), cols, ("debit", "credit", "balance")) == "credit"


def test_layout_review_reason_distinguishes_ambiguous_and_missing_headers():
    hdr1 = [_w("Date", 40, 80, 10), _w("Debit", 200, 240, 10), _w("Credit", 300, 340, 10), _w("Balance", 400, 450, 10)]
    hdr2 = [_w("Date", 40, 80, 300), _w("Amount", 250, 310, 300), _w("Balance", 400, 450, 300)]
    assert layout_review_reason([]) == "MISSING_HEADER"
    assert layout_review_reason([hdr1]) is None
    assert len(find_headers([hdr1, hdr2])) == 2
    assert layout_review_reason([hdr1, hdr2]) == "AMBIGUOUS_LAYOUT"


def test_verify_financial_cell_is_fail_closed():
    ok = verify_financial_cell("1,234.50", 0.25, lambda: ("1234.50", 0.92), page=2, box=(1, 2, 3, 4))
    assert ok.status == "confirmed"
    assert ok.raw == "1,234.50"
    assert ok.to_dict()["box"] == [1.0, 2.0, 3.0, 4.0]

    bad = verify_financial_cell("1,234.50", 0.90, lambda: ("1,234.51", 0.95))
    assert bad.status == "mismatch"
    assert bad.raw == "1,234.50" and bad.verified == "1,234.51"

    low = verify_financial_cell("1,234.50", 0.25, lambda: ("1,234.50", 0.12), min_conf=0.30)
    assert low.status == "low_confidence"

    unavail = verify_financial_cell("1,234.50", 0.25, lambda: None)
    assert unavail.status == "unavailable"


def test_split_by_bank_template_prevents_leakage():
    records = [
        {"bank": f"Bank{b}", "template": f"T{t}", "row": r}
        for b in range(10)
        for t in range(3)
        for r in range(2)
    ]
    splits = split_by_bank_template(records, val_ratio=0.2, test_ratio=0.2, seed=7)
    assert sum(len(v) for v in splits.values()) == len(records)
    assert_no_template_leakage(splits)

    # Injecting a leaked template across splits must raise.
    splits["test"].append(dict(splits["train"][0]))
    with pytest.raises(ValueError, match="template leakage"):
        assert_no_template_leakage(splits)


@pytest.mark.parametrize("amount", ["0.00", "10.00"])
def test_verifier_requires_matching_direction(amount):
    result = verify_financial_cell(amount + " Dr", 0.2, lambda: (amount + " Cr", 0.99))
    assert result.status == "mismatch"


def test_invalid_verifier_confidence():
    assert verify_financial_cell("1", 0.2, lambda: ("1", float("nan"))).status == "low_confidence"
