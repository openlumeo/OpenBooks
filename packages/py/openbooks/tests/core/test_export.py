import importlib.util
import json
from pathlib import Path
from types import SimpleNamespace

import openpyxl
import pytest

import openbooks.core.export as export_module
from openbooks.core import office_export
from openbooks.core.cli import main
from openbooks.core.errors import Refusal
from openbooks.core.export import COLUMNS, export_document
from openbooks.core.params import Params
from openbooks.core.process import dumps, process
from openbooks.core.schema import refusal_doc

needs_a_provider = pytest.mark.skipif(importlib.util.find_spec("openbooks.statements") is None,
                                      reason="releasing a bank statement needs openbooks.statements registered")
GOOD = (":20:STMT001\n:25:12345678/9876543\n:28C:1/1\n:60F:C260101INR1000,00\n"
        ":61:2601020102D100,00NTRFNONREF//B1\n:86:Pay\n:61:2601030103C50,00NTRFNONREF//B2\n:86:Dep\n:62F:C260103INR950,00\n")

pytestmark = needs_a_provider


@pytest.fixture
def doc(tmp_path):
    src = tmp_path / "good.sta"
    src.write_text(GOOD, encoding="utf-8")
    released = process(src, Params(currency="INR", date_order="dmy"))
    assert released["status"] == "ok", released
    return released


@pytest.fixture
def office_calls(monkeypatch):
    calls = []

    def record(document, fmt, out, source_checked=False):
        calls.append((fmt, source_checked))
        out.write_bytes(b"PK")

    monkeypatch.setattr(office_export, "export_office", record)
    return calls


def write_doc(tmp_path: Path, document: dict, name: str = "doc.json") -> Path:
    path = tmp_path / name
    path.write_text(dumps(document), encoding="utf-8")
    return path


def run_cli(argv, capsys):
    rc = main(argv)
    return rc, capsys.readouterr()


def test_json_is_the_main_export_by_default(doc, tmp_path, capsys):
    src = write_doc(tmp_path, doc)
    out = tmp_path / "out.json"
    rc, _ = run_cli(["export", str(src), "--out", str(out), "--trust-document"], capsys)
    assert rc == 0
    assert json.loads(out.read_text(encoding="utf-8")) == doc


def test_json_export_is_deterministic_and_keeps_a_null_reference_as_null(doc, tmp_path):
    doc["data"]["transactions"][0]["reference"] = None
    one, two = tmp_path / "1.json", tmp_path / "2.json"
    export_document(doc, "json", one, trust_document=True)
    export_document(doc, "json", two, trust_document=True)
    assert one.read_bytes() == two.read_bytes()
    assert json.loads(one.read_text(encoding="utf-8"))["data"]["transactions"][0]["reference"] is None


def test_the_removed_csv_and_markdown_writers_are_gone():
    assert not hasattr(export_module, "to_csv")
    assert not hasattr(export_module, "to_markdown")
    assert not hasattr(export_module, "write_xlsx")


def test_csv_and_markdown_are_no_longer_export_formats(doc, tmp_path):
    for fmt in ("csv", "md"):
        with pytest.raises(ValueError):
            export_document(doc, fmt, tmp_path / f"o.{fmt}", trust_document=True)
        assert not (tmp_path / f"o.{fmt}").exists()


def test_excel_goes_only_through_the_lumeo_office_path(doc, tmp_path, office_calls):
    out = tmp_path / "out.xlsx"
    export_document(doc, "xlsx", out, trust_document=True)
    assert office_calls == [("xlsx", False)]
    assert out.read_bytes() == b"PK"


def test_office_export_states_whether_the_source_was_checked(doc, tmp_path, office_calls):
    export_document(doc, "docx", tmp_path / "unchecked.docx", trust_document=True)
    export_document(doc, "pptx", tmp_path / "checked.pptx", source=tmp_path / "good.sta",
                    params=Params(currency="INR", date_order="dmy"))
    assert office_calls == [("docx", False), ("pptx", True)]


def test_a_lumeo_failure_is_refused_and_leaves_no_file(doc, tmp_path, monkeypatch):
    def failing_create(path, **kwargs):
        raise RuntimeError("engine down")

    monkeypatch.setattr(office_export, "importlib", SimpleNamespace(import_module=lambda _: SimpleNamespace(create=failing_create)))
    out = tmp_path / "out.xlsx"
    with pytest.raises(Refusal) as e:
        export_document(doc, "xlsx", out, trust_document=True)
    assert e.value.code == "OUTPUT_INVALID"
    assert "LUMEO Office xlsx export failed" in e.value.message
    assert not out.exists()
    assert not out.with_name(out.name + ".tmp").exists()


def test_real_lumeo_xlsx_keeps_amounts_as_strings(doc, tmp_path):
    pytest.importorskip("lumeo_xlsx")
    out = tmp_path / "out.xlsx"
    export_document(doc, "xlsx", out, trust_document=True)
    sheet = openpyxl.load_workbook(out, read_only=True)["Transactions"]
    amount = COLUMNS.index("amount") + 1
    assert sheet.cell(row=2, column=amount).value == "100.00"
    assert isinstance(sheet.cell(row=2, column=amount).value, str)


def test_an_edited_amount_is_refused_and_nothing_is_written(doc, tmp_path, capsys):
    doc["data"]["transactions"][0]["amount"]["amount"] = "100.01"
    out = tmp_path / "out.json"
    with pytest.raises(Refusal) as e:
        export_document(doc, "json", out, trust_document=True)
    assert e.value.code == "OUTPUT_INVALID"
    src = write_doc(tmp_path, doc)
    rc, _ = run_cli(["export", str(src), "--out", str(out), "--trust-document"], capsys)
    assert rc == 1
    assert not out.exists()


def test_refused_and_downgraded_documents_are_refused_with_nothing_written(doc, tmp_path, capsys):
    refused = refusal_doc("BALANCE_MISMATCH", "x", "0" * 64)
    downgraded = {**doc, "verification": "conditional"}
    wrong_version = {**doc, "schema_version": "openbooks.v0"}
    for index, bad in enumerate((refused, downgraded, wrong_version)):
        out = tmp_path / f"out{index}.json"
        src = write_doc(tmp_path, bad, f"bad{index}.json")
        rc, _ = run_cli(["export", str(src), "--out", str(out), "--trust-document"], capsys)
        assert rc == 1
        assert not out.exists()
        assert not out.with_name(out.name + ".tmp").exists()


def _source_args(tmp_path: Path, document: dict, out: Path, statement: Path) -> list[str]:
    return ["export", str(write_doc(tmp_path, document)), "--out", str(out), "--source", str(statement),
            "--currency", "INR", "--date-order", "dmy"]


def test_source_check_accepts_the_matching_statement(doc, tmp_path, capsys):
    statement = tmp_path / "good.sta"
    out = tmp_path / "out.json"
    rc, _ = run_cli(_source_args(tmp_path, doc, out, statement), capsys)
    assert rc == 0
    assert out.exists()


def test_source_check_refuses_a_doc_edited_in_a_field_the_gates_do_not_cover(doc, tmp_path, capsys):
    doc["data"]["transactions"][0]["description"] = "forged"
    out = tmp_path / "out.json"
    rc, captured = run_cli(_source_args(tmp_path, doc, out, tmp_path / "good.sta"), capsys)
    assert rc == 1
    assert "does not reproduce" in captured.err
    assert not out.exists()


def test_source_check_refuses_a_different_statement(doc, tmp_path, capsys):
    other = tmp_path / "other.sta"
    other.write_text(GOOD.replace("Pay", "Other"), encoding="utf-8")
    out = tmp_path / "out.json"
    rc, captured = run_cli(_source_args(tmp_path, doc, out, other), capsys)
    assert rc == 1
    assert "does not reproduce" in captured.err
    assert not out.exists()


def test_source_check_refuses_an_unreadable_source(doc, tmp_path, capsys):
    out = tmp_path / "out.json"
    rc, _ = run_cli(_source_args(tmp_path, doc, out, tmp_path / "missing.sta"), capsys)
    assert rc != 0
    assert not out.exists()


def test_a_doc_alone_is_refused_without_the_trust_flag(doc, tmp_path, capsys):
    out = tmp_path / "out.json"
    rc, captured = run_cli(["export", str(write_doc(tmp_path, doc)), "--out", str(out)], capsys)
    assert rc == 1
    assert "--source" in captured.err
    assert not out.exists()


def test_a_checked_export_uses_the_rerun_document_not_the_forged_name(doc, tmp_path):
    doc["file"]["name"] = "forged.pdf"
    out = tmp_path / "out.json"
    export_document(doc, "json", out, source=tmp_path / "good.sta", params=Params(currency="INR", date_order="dmy"))
    text = out.read_text(encoding="utf-8")
    assert "forged.pdf" not in text
    assert "good.sta" in text


def test_mixed_currencies_are_refused(doc, tmp_path):
    doc["data"]["transactions"][0]["amount"]["currency"] = "USD"
    with pytest.raises(Refusal):
        export_document(doc, "json", tmp_path / "o.json", trust_document=True)


def test_out_may_not_overwrite_the_input(doc, tmp_path, capsys):
    src = write_doc(tmp_path, doc)
    rc, _ = run_cli(["export", str(src), "--out", str(src), "--trust-document"], capsys)
    assert rc == 2
    assert '"status"' in src.read_text(encoding="utf-8")


@pytest.mark.parametrize("damage", ["coverage", "assertions", "data"])
def test_a_damaged_document_is_a_refusal_not_a_crash(doc, tmp_path, damage):
    del doc[damage]
    with pytest.raises(Refusal):
        export_document(doc, "json", tmp_path / "o.json", trust_document=True)


def test_a_binary_document_exits_cleanly(tmp_path, capsys):
    path = tmp_path / "bin.json"
    path.write_bytes(b"\xff\xfe\x00")
    rc, _ = run_cli(["export", str(path), "--out", str(tmp_path / "o.json"), "--trust-document"], capsys)
    assert rc == 2
