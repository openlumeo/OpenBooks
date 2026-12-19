"""Create editable Office exports using the optional LUMEO Office engines."""
from __future__ import annotations

import importlib
import io
import textwrap
from pathlib import Path
from tempfile import TemporaryDirectory

from .errors import Refusal
from .output import write_atomic

FORMATS = frozenset({"docx", "xlsx", "pptx", "ods"})


def _metadata(doc, source_checked):
    return [
        ["Source", doc["file"]["name"]],
        ["SHA-256", doc["file"]["sha256"]],
        ["Verification", doc["verification"]],
        ["Extraction", doc["file"].get("method", "unknown")],
        *[[key, value] for key, value in doc["file"].get("model", {}).items()],
        ["Source checked", "yes" if source_checked else "no"],
        ["Assertions passed", str(sum(a["passed"] for a in doc["assertions"]))],
    ]


def _operations(doc, fmt, source_checked):
    from .export import COLUMNS, MAX_CELL, rows

    metadata = _metadata(doc, source_checked)
    transactions = rows(doc)
    assertions = [[a["rule"], a["expected"], a["computed"], str(a["passed"])] for a in doc["assertions"]]
    if fmt == "xlsx":
        if any(len(cell) > MAX_CELL for row in transactions for cell in row):
            raise Refusal("OUTPUT_INVALID", "a text cell is too long for xlsx")
        sheets = {
            "Transactions": [list(COLUMNS), *transactions],
            "Verification": [*metadata, [], ["Rule", "Expected", "Computed", "Passed"], *assertions],
        }
        return [
            {"op": "set_range", "target": f"{name}!A1:{chr(64 + max(map(len, data)))}{len(data)}", "values": data}
            for name, data in sheets.items()
        ]
    paragraphs = ["OpenBooks verification", *[f"{k}: {v}" for k, v in metadata], "Transactions"]
    paragraphs.extend(" | ".join(f"{key}: {value}" for key, value in zip(COLUMNS, row) if value) for row in transactions)
    paragraphs.append("Assertions")
    paragraphs.extend(" | ".join(row) for row in assertions)
    if fmt == "docx":
        return [{"op": "insert_paragraph", "before": "p1", "text": text} for text in reversed(paragraphs)]
    lines = [line for p in paragraphs[1:] for line in (textwrap.wrap(p, width=80) or [""])]
    return [
        {"op": "add_slide", "layout": "Title and Content", "title": "OpenBooks verification" if i == 0 else "Verification details",
         "body": lines[i:i + 8]}
        for i in range(0, len(lines), 8)
    ]


def export_office(doc: dict, fmt: str, out: Path, source_checked: bool = False) -> None:
    """Export an already rechecked document, verifying before atomic publication."""
    if fmt not in FORMATS:
        raise ValueError(f"unknown Office format {fmt!r}")
    try:
        if fmt == "ods":
            from odf.opendocument import OpenDocumentSpreadsheet, load
            from odf.table import Table, TableCell, TableRow
            from odf.text import P

            book = OpenDocumentSpreadsheet()
            for operation in _operations(doc, "xlsx", source_checked):
                sheet = Table(name=operation["target"].split("!")[0])
                book.spreadsheet.addElement(sheet)
                for values in operation["values"]:
                    row = TableRow()
                    sheet.addElement(row)
                    for value in values:
                        cell = TableCell(valuetype="string")
                        cell.addElement(P(text=value))
                        row.addElement(cell)
            buffer = io.BytesIO()
            book.save(buffer)
            data = buffer.getvalue()
            if len(load(io.BytesIO(data)).spreadsheet.getElementsByType(Table)) != 2:
                raise Refusal("OUTPUT_INVALID", "OpenDocument verification failed")
            write_atomic(out, data)
            return
        engine = importlib.import_module({"docx": "lumeo_docx", "xlsx": "lumeo_xlsx", "pptx": "lumeo_pptx"}[fmt])
        with TemporaryDirectory(prefix="openbooks-office-") as temp:
            path = Path(temp) / f"report.{fmt}"
            if fmt == "pptx":
                from pptx import Presentation

                template = io.BytesIO()
                Presentation().save(template)
                path.write_bytes(template.getvalue())
                session = engine.open(path)
            else:
                session = engine.create(path, **({"sheets": ["Transactions", "Verification"]} if fmt == "xlsx" else {}))
            session.commit(_operations(doc, fmt, source_checked), expect=session.revision)
            if session.verify().get("passed") is not True:
                raise Refusal("OUTPUT_INVALID", "LUMEO Office could not verify the export")
            session.save()
            if engine.open(path).verify().get("passed") is not True:
                raise Refusal("OUTPUT_INVALID", "LUMEO Office could not verify the saved export")
            data = path.read_bytes()
        write_atomic(out, data)
    except Refusal:
        raise
    except ImportError:
        raise Refusal("OUTPUT_INVALID", f"LUMEO Office {fmt} is unavailable. Install the Office export dependencies.") from None
    except Exception as error:
        raise Refusal("OUTPUT_INVALID", f"LUMEO Office {fmt} export failed ({type(error).__name__})") from None
