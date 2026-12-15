"""Local, source-checked bank statement handoffs. No network or posting."""
import csv
import io
import unicodedata
from datetime import date
from xml.etree import ElementTree as ET

from .errors import Refusal

EXTENSIONS = {"sap": "csv", "tally": "xml"}


def _label(value):
    if (not isinstance(value, str) or not value.strip() or len(value) > 100
            or value != value.strip() or any(unicodedata.category(c).startswith("C") for c in value)):
        raise Refusal("OUTPUT_INVALID", "Provide valid ledger names without control characters.")
    return value


def handoff(doc, fmt, mapping):
    batches = doc["data"]["batches"]
    rows = doc["data"]["transactions"]
    if (doc["verification"] != "independent" or len(batches) != 1 or batches[0]["kind"] != "statement"
            or not rows or not isinstance(mapping, dict)):
        raise Refusal("OUTPUT_INVALID", "Accounting export requires one independently verified bank statement.")
    currency = rows[0]["amount"]["currency"]
    if mapping.get("currency") != currency:
        raise Refusal("OUTPUT_INVALID", "Confirm the statement currency before accounting export.")
    digest = doc["file"]["sha256"]
    if fmt == "sap":
        stream = io.StringIO(newline="")
        writer = csv.writer(stream)
        writer.writerow(["StatementSHA256", "Line", "Date", "Currency", "Debit", "Credit"])
    elif fmt == "tally":
        bank, clearing = (_label(mapping.get(k)) for k in ("bank", "clearing"))
        if bank.casefold() == clearing.casefold():
            raise Refusal("OUTPUT_INVALID", "Choose distinct bank and clearing ledgers.")
        root = ET.Element("ENVELOPE")
        header = ET.SubElement(root, "HEADER")
        for key, value in (("VERSION", "1"), ("TALLYREQUEST", "Import"), ("TYPE", "Data"), ("ID", "Vouchers")):
            ET.SubElement(header, key).text = value
        body = ET.SubElement(root, "BODY")
        ET.SubElement(body, "DESC")
        data = ET.SubElement(body, "DATA")
    else:
        raise ValueError("unknown accounting target")
    for index, row in enumerate(rows, 1):
        amount = row["amount"]["amount"]
        if (row.get("direction") not in ("credit", "debit") or row["amount"]["currency"] != currency
                or not amount.strip("0.") or not row.get("date") or row["batch_id"] != batches[0]["id"]):
            raise Refusal("OUTPUT_INVALID", "Every movement must have a date, direction and positive amount.")
        day = date.fromisoformat(row["date"])
        incoming = row["direction"] == "credit"
        if fmt == "sap":
            writer.writerow([digest, index, day.isoformat(), currency, "" if incoming else amount, amount if incoming else ""])
            continue
        voucher = ET.SubElement(ET.SubElement(data, "TALLYMESSAGE"), "VOUCHER")
        ET.SubElement(voucher, "DATE").text = day.strftime("%Y%m%d")
        ET.SubElement(voucher, "NARRATION").text = f"OpenBooks {digest} line {index} {currency}"
        ET.SubElement(voucher, "VOUCHERTYPENAME").text = "Receipt" if incoming else "Payment"
        for ledger, debit in ((bank, incoming), (clearing, not incoming)):
            entry = ET.SubElement(voucher, "ALLLEDGERENTRIES.LIST")
            ET.SubElement(entry, "LEDGERNAME").text = ledger
            ET.SubElement(entry, "ISDEEMEDPOSITIVE").text = "Yes" if debit else "No"
            ET.SubElement(entry, "AMOUNT").text = ("-" if debit else "") + amount
    return stream.getvalue().encode() if fmt == "sap" else ET.tostring(root, encoding="utf-8", xml_declaration=True)
