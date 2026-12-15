import pytest

from openbooks.core.params import Params
from openbooks.core.process import process
from openbooks.perception import native

HEADER = "Date,Narration,Withdrawal Amt.,Deposit Amt.,Closing Balance\n"
ROWS = (
    "01/01/2026,Opening Balance,,,1000.00\n"
    "02/01/2026,Salary,,500.00,1500.00\n"
    "03/01/2026,Rent,200.50,,1299.50\n"
)


@pytest.fixture
def statement(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENBOOKS_V3", "1")
    path = tmp_path / "statement.csv"
    path.write_text(HEADER + ROWS, encoding="utf-8")
    return path


def test_flag_off(statement, monkeypatch):
    monkeypatch.delenv("OPENBOOKS_V3")
    with pytest.raises(native.FeatureDisabled):
        native.verify_native(statement, Params(currency="INR"))


def test_native_csv_uses_printed_opening_and_row_balances(statement):
    result = native.verify_native(statement, Params(currency="INR", date_order="dmy"))
    assert result["status"] == "verified", result
    assert result["balances_minor"] == ["100000", "150000", "129950"]
    assert result["deltas_minor"] == ["50000", "-20050"]


def test_native_signed_amount_csv(statement):
    signed = statement.with_name("signed.csv")
    signed.write_text(
        "Date,Description,Amount,Balance\n"
        "01/01/2026,Opening Balance,,1000.00\n"
        "02/01/2026,Salary,500.00,1500.00\n"
        "03/01/2026,Rent,-200.50,1299.50\n",
        encoding="utf-8",
    )
    result = native.verify_native(signed, Params(currency="INR", date_order="dmy"))
    assert result["status"] == "verified", result
    assert result["deltas_minor"] == ["50000", "-20050"]


def test_opening_is_checked_against_original_csv(statement, monkeypatch):
    original = process(statement, Params(currency="INR", date_order="dmy"))
    assert original["status"] == "ok"
    original["data"]["batches"][0]["opening"]["amount"] = "1001.00"
    monkeypatch.setattr(native, "process", lambda *_: original)
    result = native.verify_native(statement, Params(currency="INR", date_order="dmy"))
    assert result["status"] == "refused"
    assert result["code"] == "PARSE_ERROR"


def test_v1_refusal_is_returned_unchanged(statement, monkeypatch):
    bad = (
        HEADER
        + "01/01/2026,Opening Balance,,,1000.00\n02/01/2026,Rent,200.50,,1200.00\n"
    )
    statement.write_text(bad, encoding="utf-8")
    expected = process(statement, Params(currency="INR", date_order="dmy"))
    assert expected["status"] == "refused"
    monkeypatch.setattr(native, "process", lambda *_: expected)
    assert native.verify_native(statement, Params(currency="INR")) is expected


def test_non_csv_is_refused(statement, monkeypatch):
    doc = process(statement, Params(currency="INR", date_order="dmy"))
    path = statement.with_suffix(".ofx")
    path.write_text("not an ofx", encoding="utf-8")
    monkeypatch.setattr(native, "process", lambda *_: doc)
    result = native.verify_native(path, Params(currency="INR"))
    assert result["code"] == "UNSUPPORTED_INPUT"


def test_changed_source_after_parse_is_refused(statement, monkeypatch):
    parsed = process(statement, Params(currency="INR", date_order="dmy"))
    statement.write_text(HEADER + ROWS.replace("Salary", "Deposit"), encoding="utf8")
    monkeypatch.setattr(native, "process", lambda *_: parsed)
    assert (
        native.verify_native(statement, Params(currency="INR"))["status"] == "refused"
    )
