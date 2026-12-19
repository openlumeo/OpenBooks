from __future__ import annotations

from pathlib import Path

from .accounting import EXTENSIONS, handoff
from .errors import Refusal
from .gates import coverage, require_balance, run_gate
from .output import write_atomic
from .params import Params
from .process import dumps, process
from .registry import default_registry
from .schema import SCHEMA_VERSION, validate_output

COLUMNS = ("id", "batch_id", "account_id", "date", "direction", "kind", "amount", "balance_after", "gross", "fee", "tax",
           "net", "currency", "description", "reference")
MONEY = ("amount", "balance_after", "gross", "fee", "tax", "net")
MAX_CELL = 32767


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


def rows(doc: dict) -> list[list[str]]:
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
            row.append(cell)
        out.append(row)
    return out


def export_document(doc: dict, fmt: str = "json", out: Path | None = None, *, source: Path | None = None,
                    params: Params | None = None, trust_document: bool = False, office_engine: str | None = None,
                    mapping: dict | None = None) -> None:
    if out is None:
        raise ValueError("an output path is required")
    if fmt not in ("json", "xlsx", "docx", "pptx", "ods", *EXTENSIONS):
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
        if fmt == "json":
            write_atomic(out, dumps(doc))
        elif fmt in EXTENSIONS:
            write_atomic(out, handoff(doc, fmt, mapping))
        else:
            from .office_export import export_office

            export_office(doc, fmt, out, source_checked=source is not None)
    except Refusal:
        raise
    except (KeyError, TypeError, ValueError, AttributeError, ArithmeticError, RecursionError) as e:
        raise Refusal("OUTPUT_INVALID", f"the document is malformed ({type(e).__name__})") from None
