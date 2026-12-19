from __future__ import annotations

from types import SimpleNamespace
from zipfile import ZipFile

import pytest

from openbooks.core import office_export as office
from openbooks.core.errors import Refusal


@pytest.fixture
def document():
    return {
        "file": {"name": "statement.sta", "sha256": "a" * 64},
        "verification": "independent",
        "assertions": [{"rule": "balance", "expected": "12.30 INR", "computed": "12.30 INR", "passed": True}],
        "data": {"transactions": [{
            "id": "txn-1", "batch_id": "batch-1", "account_id": "acct-1", "date": "2026-01-02",
            "direction": "credit", "amount": {"amount": "12.30", "currency": "INR"},
            "balance_after": {"amount": "112.30", "currency": "INR"}, "description": "=1+1",
        }]},
    }


def test_missing_sdk_does_not_touch_output(document, tmp_path, monkeypatch):
    def unavailable(_):
        raise ModuleNotFoundError("missing")

    monkeypatch.setattr(office, "importlib", SimpleNamespace(import_module=unavailable))
    output = tmp_path / "report.docx"
    output.write_bytes(b"previous")
    with pytest.raises(Refusal, match="unavailable") as err:
        office.export_office(document, "docx", output)
    assert err.value.code == "OUTPUT_INVALID" and output.read_bytes() == b"previous"


def test_failed_verification_never_publishes(document, tmp_path, monkeypatch):
    session = SimpleNamespace(revision="r0", commit=lambda *a, **kw: None, verify=lambda: {"passed": False})
    engine = SimpleNamespace(create=lambda *a, **kw: session)
    monkeypatch.setattr(office, "importlib", SimpleNamespace(import_module=lambda _: engine))
    output = tmp_path / "report.xlsx"
    with pytest.raises(Refusal, match="could not verify"):
        office.export_office(document, "xlsx", output)
    assert not output.exists()


@pytest.mark.parametrize("fmt", ["docx", "xlsx", "pptx"])
def test_real_sdk_exports_exact_values(document, tmp_path, fmt):
    pytest.importorskip(f"lumeo_{fmt}")
    if fmt == "pptx":
        pytest.importorskip("pptx")
    output = tmp_path / f"report.{fmt}"
    office.export_office(document, fmt, output, source_checked=True)
    with ZipFile(output) as package:
        assert "[Content_Types].xml" in package.namelist()
        contents = b"".join(package.read(name) for name in package.namelist() if name.endswith(".xml"))
    assert b"12.30" in contents and b"112.30" in contents and b"a" * 64 in contents
    assert b"independent" in contents and b"Source checked" in contents
    if fmt == "xlsx":
        from openpyxl import load_workbook

        book = load_workbook(output, data_only=False)
        try:
            sheet = book["Transactions"]
            headers = [cell.value for cell in sheet[1]]
            cell = sheet.cell(2, headers.index("description") + 1)
            assert cell.value == "=1+1" and cell.data_type == "s"
            amount = sheet.cell(2, headers.index("amount") + 1)
            assert amount.value == "12.30" and amount.data_type == "s"
        finally:
            book.close()
