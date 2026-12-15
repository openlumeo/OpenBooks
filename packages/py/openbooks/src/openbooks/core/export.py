from __future__ import annotations

import csv
import io
from datetime import datetime
from pathlib import Path

from openpyxl import Workbook
from openpyxl.utils.exceptions import IllegalCharacterError

from .accounting import EXTENSIONS, handoff
from .errors import Refusal
from .gates import coverage, require_balance, run_gate
from .output import write_atomic
from .params import Params
from .process import process
from .registry import default_registry
from .schema import SCHEMA_VERSION, validate_output

COLUMNS = ("id", "batch_id", "account_id", "date", "direction", "kind", "amount", "balance_after", "gross", "fee", "tax",
           "net", "currency", "description", "reference")
MONEY = ("amount", "balance_after", "gross", "fee", "tax", "net")
TEXT = ("id", "batch_id", "account_id", "kind", "description", "reference")
MAX_CELL = 32767
FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def recheck(doc) -> None:
    if not isinstance(doc, dict) or doc.get("status") != "ok" or doc.get("schema_version") != SCHEMA_VERSION:
        raise Refusal("OUTPUT_INVALID", "only a released openbooks.v1 document can be exported")
    validate_output(doc)
    data = doc["data"]
    assertions = run_gate(data, default_registry().gates({b["kind"] for b in data["batches"]}))
    if assertions != doc["assertions"]:
        raise Refusal("OUTPUT_INVALID", "assertions do not match the data")
    verification = require_balance(data, assertions)
    if verification != doc["verification"] or coverage(data) != doc["coverage"]:
        raise Refusal("OUTPUT_INVALID", "verification or coverage does not match the data")
    currencies = {t[k]["currency"] for t in data["transactions"] for k in MONEY if k in t}
    if len(currencies) > 1:
        raise Refusal("OUTPUT_INVALID", "a document mixes currencies and cannot be exported")
    if any(t["amount"]["amount"].startswith("-") for t in data["transactions"]):
        raise Refusal("OUTPUT_INVALID", "a transaction amount is negative")


def check_source(doc: dict, source: Path, params: Params) -> dict:
    again = process(source, params, strict=True)
    if again["status"] != "ok" or again["file"]["sha256"] != doc["file"]["sha256"] or again["data"] != doc["data"]:
        raise Refusal("OUTPUT_INVALID", "the original statement does not reproduce this document")
    return again


def _safe(value: str) -> str:
    return "'" + value if value[:1] in FORMULA_PREFIXES else value


def rows(doc: dict, safe: bool) -> list[list[str]]:
    out: list[list[str]] = []
    for t in doc["data"]["transactions"]:
        present = [k for k in MONEY if k in t]
        currency = t[present[0]]["currency"] if present else ""
        row: list[str] = []
        for k in COLUMNS:
            if k in MONEY:
                cell = t[k]["amount"] if k in t else ""
            elif k == "currency":
                cell = currency
            else:
                cell = "" if t.get(k) is None else str(t[k])
            if safe and k in TEXT:
                cell = _safe(cell)
            row.append(cell)
        out.append(row)
    return out


def _md_cell(value: str) -> str:
    value = value.replace("\r", " ").replace("\n", " ")
    for char in ("\\", "[", "]", "|"):
        value = value.replace(char, "\\" + char)
    return value.replace("<", "&lt;")


def _stamp(source_checked: bool) -> str:
    return "source-checked: " + ("yes" if source_checked else "no")


def to_markdown(doc: dict, source_checked: bool = False) -> str:
    file = doc["file"]
    passed = sum(1 for a in doc["assertions"] if a["passed"])
    lines = [f"# {_md_cell(file['name'])}", "", f"- sha256: {file['sha256']}", f"- verification: {doc['verification']}",
             f"- {_stamp(source_checked)}", f"- assertions passed: {passed}",
             f"- transactions: {len(doc['data']['transactions'])}", ""]
    lines.append("| " + " | ".join(COLUMNS) + " |")
    lines.append("| " + " | ".join("---" for _ in COLUMNS) + " |")
    for row in rows(doc, False):
        lines.append("| " + " | ".join(_md_cell(cell) for cell in row) + " |")
    return "\n".join(lines) + "\n"


def to_csv(doc: dict) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(COLUMNS)
    writer.writerows(rows(doc, True))
    return buffer.getvalue()


def write_xlsx(doc: dict, path: Path, source_checked: bool = False) -> None:
    book = Workbook()
    sheet = book.active
    sheet.title = "transactions"
    book.properties.created = book.properties.modified = datetime(2000, 1, 1)
    book.properties.description = _stamp(source_checked)
    try:
        sheet.append(list(COLUMNS))
        for row in rows(doc, True):
            if any(len(cell) > MAX_CELL for cell in row):
                raise Refusal("OUTPUT_INVALID", "a text cell is too long for xlsx")
            sheet.append(row)
    except IllegalCharacterError:
        raise Refusal("OUTPUT_INVALID", "a text cell cannot be written to xlsx") from None
    buffer = io.BytesIO()
    book.save(buffer)
    write_atomic(path, buffer.getvalue())


def export_document(doc: dict, fmt: str, out: Path, *, source: Path | None = None, params: Params | None = None,
                    trust_document: bool = False, office_engine: str | None = None, mapping: dict | None = None) -> None:
    if fmt not in ("md", "csv", "xlsx", "docx", "pptx", "ods", *EXTENSIONS):
        raise ValueError(f"unknown export format {fmt!r}")
    if office_engine not in (None, "lumeo") or (office_engine and fmt not in ("xlsx", "docx", "pptx")):
        raise Refusal("OUTPUT_INVALID", "the selected Office engine requires an Office format")
    if fmt in EXTENSIONS and source is None:
        raise Refusal("OUTPUT_INVALID", "Accounting exports require the original statement.")
    if source is None and not trust_document:
        raise Refusal("OUTPUT_INVALID", "give the original statement with --source, or pass --trust-document to export "
                                        "this document unchecked against its source")
    try:
        recheck(doc)
        if source is not None:
            doc = check_source(doc, source, params or Params())
            recheck(doc)
        checked = source is not None
        if fmt in EXTENSIONS:
            write_atomic(out, handoff(doc, fmt, mapping))
        elif fmt in ("docx", "pptx", "ods") or office_engine == "lumeo":
            from .office_export import export_office

            export_office(doc, fmt, out, source_checked=checked)
        elif fmt == "md":
            write_atomic(out, to_markdown(doc, checked))
        elif fmt == "csv":
            write_atomic(out, to_csv(doc))
        else:
            write_xlsx(doc, out, checked)
    except Refusal:
        raise
    except (KeyError, TypeError, ValueError, AttributeError, ArithmeticError, RecursionError) as e:
        raise Refusal("OUTPUT_INVALID", f"the document is malformed ({type(e).__name__})") from None
