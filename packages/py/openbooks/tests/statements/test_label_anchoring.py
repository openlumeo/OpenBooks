from decimal import Decimal

import pytest

from openbooks.core.params import Params
from openbooks.statements.parsers import _opening_for, _printed_opening
from openbooks.statements.pdf_front import _CLOSING_LABEL, _stated
from openbooks.statements.pdf_words import Word

IDX = {"date": 0, "desc": 1, "debit": 2, "credit": 3, "balance": 4}


@pytest.mark.parametrize("description", ["Opening balloon fee", "Opening balance fee", "Previous balance transfer fee"])
def test_a_fee_row_that_only_starts_like_an_opening_label_is_not_the_printed_opening(description):
    row = ["01/01/2026", description, "", "", "1000.00"]
    assert _printed_opening(2, row, IDX) is None


@pytest.mark.parametrize("description", ["Opening balance", "opening balance:", "Previous balance", "  Balance brought forward "])
def test_a_row_that_is_exactly_a_balance_label_is_the_printed_opening(description):
    row = ["01/01/2026", description, "", "", "1000.00"]
    assert _printed_opening(2, row, IDX) == Decimal("1000.00")


def test_opening_fee_row_is_not_consumed_as_the_opening_balance():
    body = [
        (2, ["01/01/2026", "Opening balloon fee", "", "", "1000.00"]),
        (3, ["02/01/2026", "Rent", "200.50", "", "799.50"]),
    ]
    rest, opening, loc = _opening_for(body, IDX, Params(opening=Decimal("1000.00")))
    assert rest == body
    assert opening == Decimal("1000.00")
    assert loc is None


def test_real_opening_balance_row_is_still_used_as_the_opening():
    body = [
        (2, ["01/01/2026", "Opening balance", "", "", "1000.00"]),
        (3, ["02/01/2026", "Rent", "200.50", "", "799.50"]),
    ]
    rest, opening, loc = _opening_for(body, IDX, Params(opening=Decimal("1000.00")))
    assert rest == [body[1]]
    assert opening == Decimal("1000.00")
    assert loc is not None


def _line(y: float, *parts: str) -> list[Word]:
    return [Word(text, 10.0 + 40.0 * i, y, 45.0 + 40.0 * i, y + 10.0, 1) for i, text in enumerate(parts)]


def test_undated_narrative_line_does_not_count_as_a_closing_balance():
    lines = [
        _line(100.0, "New", "balance", "transfer", "fee", "500.00"),
        _line(120.0, "Closing", "balance", "1,000.00"),
    ]
    found = _stated(lines, _CLOSING_LABEL, "closing balance")
    assert [value for value, _, _ in found] == [Decimal("1000.00")]


def test_closing_balance_row_is_stated_once():
    lines = [_line(120.0, "Closing", "balance:", "1,000.00")]
    found = _stated(lines, _CLOSING_LABEL, "closing balance")
    assert [value for value, _, _ in found] == [Decimal("1000.00")]
