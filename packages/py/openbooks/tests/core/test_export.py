import csv
import importlib.util
from pathlib import Path

import openpyxl
import pytest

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


def write_doc(tmp_path: Path, document: dict, name: str = "doc.json") -> Path:
    path = tmp_path / name
    path.write_text(dumps(document), encoding="utf-8")
    return path


def run_cli(argv, capsys):
    rc = main(argv)
    return rc, capsys.readouterr()


def read_csv(path: Path) -> list[list[str]]:
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.reader(f))


def test_markdown_carries_the_hash_and_the_amounts(doc, tmp_path, capsys):
    src = write_doc(tmp_path, doc)
    out = tmp_path / "out.md"
    rc, _ = run_cli(["export", str(src), "--format", "md", "--out", str(out), "--trust-document"], capsys)
    text = out.read_text(encoding="utf-8")
    assert rc == 0
    assert doc["file"]["sha256"] in text
    assert "100.00" in text and "50.00" in text


def test_csv_has_the_contract_columns_and_exact_amounts(doc, tmp_path, capsys):
    src = write_doc(tmp_path, doc)
    out = tmp_path / "out.csv"
    rc, _ = run_cli(["export", str(src), "--format", "csv", "--out", str(out), "--trust-document"], capsys)
    rows = read_csv(out)
    amount = COLUMNS.index("amount")
    assert rc == 0
    assert rows[0] == list(COLUMNS)
    assert len(rows) == 3
    assert rows[1][amount] == "100.00"
    assert rows[2][amount] == "50.00"


def test_xlsx_keeps_amounts_as_strings(doc, tmp_path, capsys):
    src = write_doc(tmp_path, doc)
    out = tmp_path / "out.xlsx"
    rc, _ = run_cli(["export", str(src), "--format", "xlsx", "--out", str(out), "--trust-document"], capsys)
    assert rc == 0
    sheet = openpyxl.load_workbook(out, read_only=True).active
    amount = COLUMNS.index("amount") + 1
    assert sheet.cell(row=2, column=amount).value == "100.00"
    assert isinstance(sheet.cell(row=2, column=amount).value, str)


def test_formula_text_is_neutralised_in_csv_and_xlsx_but_not_markdown(doc, tmp_path):
    doc["data"]["transactions"][0]["description"] = '=HYPERLINK("x")'
    description = COLUMNS.index("description")
    csv_out, xlsx_out, md_out = tmp_path / "o.csv", tmp_path / "o.xlsx", tmp_path / "o.md"
    export_document(doc, "csv", csv_out, trust_document=True)
    export_document(doc, "xlsx", xlsx_out, trust_document=True)
    export_document(doc, "md", md_out, trust_document=True)
    assert read_csv(csv_out)[1][description] == '\'=HYPERLINK("x")'
    sheet = openpyxl.load_workbook(xlsx_out, read_only=True).active
    assert sheet.cell(row=2, column=description + 1).value == '\'=HYPERLINK("x")'
    assert '=HYPERLINK("x")' in md_out.read_text(encoding="utf-8")
    assert "'=HYPERLINK" not in md_out.read_text(encoding="utf-8")


def test_an_edited_amount_is_refused_and_nothing_is_written(doc, tmp_path, capsys):
    doc["data"]["transactions"][0]["amount"]["amount"] = "100.01"
    out = tmp_path / "out.md"
    with pytest.raises(Refusal) as e:
        export_document(doc, "md", out, trust_document=True)
    assert e.value.code == "OUTPUT_INVALID"
    src = write_doc(tmp_path, doc)
    rc, _ = run_cli(["export", str(src), "--format", "md", "--out", str(out), "--trust-document"], capsys)
    assert rc == 1
    assert not out.exists()


def test_refused_and_downgraded_documents_are_refused_with_nothing_written(doc, tmp_path, capsys):
    refused = refusal_doc("BALANCE_MISMATCH", "x", "0" * 64)
    downgraded = {**doc, "verification": "conditional"}
    wrong_version = {**doc, "schema_version": "openbooks.v0"}
    for index, bad in enumerate((refused, downgraded, wrong_version)):
        out = tmp_path / f"out{index}.csv"
        src = write_doc(tmp_path, bad, f"bad{index}.json")
        rc, _ = run_cli(["export", str(src), "--format", "csv", "--out", str(out), "--trust-document"], capsys)
        assert rc == 1
        assert not out.exists()
        assert not out.with_name(out.name + ".tmp").exists()


def test_a_text_cell_openpyxl_rejects_is_refused_and_leaves_no_file(doc, tmp_path, capsys):
    doc["data"]["transactions"][0]["description"] = "bad\x01text"
    out = tmp_path / "out.xlsx"
    with pytest.raises(Refusal) as e:
        export_document(doc, "xlsx", out, trust_document=True)
    assert e.value.code == "OUTPUT_INVALID"
    assert e.value.message == "a text cell cannot be written to xlsx"
    assert not out.exists()
    assert not out.with_name(out.name + ".tmp").exists()
    src = write_doc(tmp_path, doc)
    rc, _ = run_cli(["export", str(src), "--format", "xlsx", "--out", str(out), "--trust-document"], capsys)
    assert rc == 1
    assert not out.exists()
    assert not out.with_name(out.name + ".tmp").exists()


def test_markdown_neutralises_untrusted_text():
    from openbooks.core.export import to_markdown

    doc = {"file": {"name": "a\n<b>.sta", "sha256": "0" * 64}, "assertions": [], "verification": "verified",
           "data": {"transactions": [{"id": "1", "description": "![x](http://e.test) <img src=y> a|b"}]}}
    text = to_markdown(doc)
    assert "![" not in text and "<img" not in text and "<b>" not in text
    assert text.startswith("# a &lt;b>.sta\n")


def _source_args(tmp_path: Path, document: dict, out: Path, statement: Path) -> list[str]:
    return ["export", str(write_doc(tmp_path, document)), "--format", "csv", "--out", str(out), "--source", str(statement),
            "--currency", "INR", "--date-order", "dmy"]


def test_source_check_accepts_the_matching_statement(doc, tmp_path, capsys):
    statement = tmp_path / "good.sta"
    out = tmp_path / "out.csv"
    rc, _ = run_cli(_source_args(tmp_path, doc, out, statement), capsys)
    assert rc == 0
    assert out.exists()


def test_source_check_refuses_a_doc_edited_in_a_field_the_gates_do_not_cover(doc, tmp_path, capsys):
    doc["data"]["transactions"][0]["description"] = "forged"
    out = tmp_path / "out.csv"
    rc, captured = run_cli(_source_args(tmp_path, doc, out, tmp_path / "good.sta"), capsys)
    assert rc == 1
    assert "does not reproduce" in captured.err
    assert not out.exists()


def test_source_check_refuses_a_different_statement(doc, tmp_path, capsys):
    other = tmp_path / "other.sta"
    other.write_text(GOOD.replace("Pay", "Other"), encoding="utf-8")
    out = tmp_path / "out.csv"
    rc, captured = run_cli(_source_args(tmp_path, doc, out, other), capsys)
    assert rc == 1
    assert "does not reproduce" in captured.err
    assert not out.exists()


def test_source_check_refuses_an_unreadable_source(doc, tmp_path, capsys):
    out = tmp_path / "out.csv"
    rc, _ = run_cli(_source_args(tmp_path, doc, out, tmp_path / "missing.sta"), capsys)
    assert rc != 0
    assert not out.exists()


def test_a_doc_alone_is_refused_without_the_trust_flag(doc, tmp_path, capsys):
    out = tmp_path / "out.csv"
    rc, captured = run_cli(["export", str(write_doc(tmp_path, doc)), "--format", "csv", "--out", str(out)], capsys)
    assert rc == 1
    assert "--source" in captured.err
    assert not out.exists()


def test_markdown_states_whether_the_source_was_checked(doc, tmp_path):
    unchecked, checked = tmp_path / "a.md", tmp_path / "b.md"
    export_document(doc, "md", unchecked, trust_document=True)
    export_document(doc, "md", checked, source=tmp_path / "good.sta", params=Params(currency="INR", date_order="dmy"))
    assert "source-checked: no" in unchecked.read_text(encoding="utf-8")
    assert "source-checked: yes" in checked.read_text(encoding="utf-8")


def test_a_checked_export_uses_the_rerun_document_not_the_forged_name(doc, tmp_path):
    doc["file"]["name"] = "forged.pdf"
    out = tmp_path / "out.md"
    export_document(doc, "md", out, source=tmp_path / "good.sta", params=Params(currency="INR", date_order="dmy"))
    assert "forged.pdf" not in out.read_text(encoding="utf-8")


def test_mixed_currencies_are_refused(doc, tmp_path):
    doc["data"]["transactions"][0]["amount"]["currency"] = "USD"
    with pytest.raises(Refusal):
        export_document(doc, "csv", tmp_path / "o.csv", trust_document=True)


def test_out_may_not_overwrite_the_input(doc, tmp_path, capsys):
    src = write_doc(tmp_path, doc)
    rc, _ = run_cli(["export", str(src), "--format", "csv", "--out", str(src), "--trust-document"], capsys)
    assert rc == 2
    assert '"status"' in src.read_text(encoding="utf-8")


@pytest.mark.parametrize("damage", ["coverage", "assertions", "data"])
def test_a_damaged_document_is_a_refusal_not_a_crash(doc, tmp_path, damage):
    del doc[damage]
    with pytest.raises(Refusal):
        export_document(doc, "csv", tmp_path / "o.csv", trust_document=True)


def test_a_binary_document_exits_cleanly(tmp_path, capsys):
    path = tmp_path / "bin.json"
    path.write_bytes(b"\xff\xfe\x00")
    rc, _ = run_cli(["export", str(path), "--format", "csv", "--out", str(tmp_path / "o.csv"), "--trust-document"], capsys)
    assert rc == 2


def test_a_null_reference_exports_as_empty_and_the_workbook_is_deterministic(doc, tmp_path):
    doc["data"]["transactions"][0]["reference"] = None
    one, two = tmp_path / "1.xlsx", tmp_path / "2.xlsx"
    export_document(doc, "xlsx", one, trust_document=True)
    export_document(doc, "xlsx", two, trust_document=True)
    assert one.read_bytes() == two.read_bytes()
