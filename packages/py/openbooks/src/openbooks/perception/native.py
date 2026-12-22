"""Opt-in exact-chain verification for native CSV statements."""

from __future__ import annotations

import os
import re
from decimal import Decimal
from hashlib import sha256
from pathlib import Path

from ..core.builders import body_rows
from ..core.guard import decode, read_text_input
from ..core.iso4217 import exponent_of
from ..core.normalise import to_dec
from ..core.params import Params
from ..core.process import process
from ..core.provenance import Provenance
from ..core.registry import bank_cols, detect, signed_bank_cols
from ..verify.viterbi_chain import solve

FLAG = "OPENBOOKS_V3"
_OPENING_ROW = re.compile(
    r"(?:opening balance|balance brought forward|balance b/?f|opening bal)\s*:?", re.IGNORECASE
)


class FeatureDisabled(RuntimeError):
    """Raised when the experimental verifier is not explicitly enabled."""


def _minor(amount: str, currency: str, where: str) -> int:
    value = Decimal(amount).scaleb(exponent_of(currency))
    if value != value.to_integral_value():
        raise ValueError(f"{where}: amount is not in the currency's minor unit")
    return int(value)


def _source_minor(evidence: dict, evidence_id: str, currency: str) -> int:
    record = evidence.get(evidence_id)
    raw = record.get("raw_text") if isinstance(record, dict) else None
    if not isinstance(raw, str) or not raw.strip():
        raise ValueError(f"{evidence_id}: missing printed source text")
    return _minor(str(to_dec(raw, evidence_id, dr_cr=True)), currency, evidence_id)


def _printed_opening(path: Path, currency: str, digest: str) -> int:
    source = read_text_input(path)
    if sha256(source).hexdigest() != digest:
        raise ValueError("source changed")
    text = decode(source)
    detected = detect(text)
    if detected.format != "csv" or detected.layout not in (
        "bank_csv.v1",
        "bank_csv_signed.v1",
    ):
        raise ValueError("native verifier requires a supported bank CSV")
    rows, header_index, headers = detected.args
    columns = bank_cols(headers)
    signed_columns = signed_bank_cols(headers)
    body = body_rows(rows, header_index, headers)
    for row_number, row in body:
        description = row[columns["desc"]]
        if _OPENING_ROW.fullmatch(description.strip()):
            if signed_columns:
                has_amount = bool(row[signed_columns["amount"]].strip())
            else:
                has_amount = any(
                    row[columns[role]].strip()
                    for role in ("debit", "credit")
                    if role in columns
                )
            if has_amount:
                raise ValueError(
                    f"row {row_number}: opening row contains a transaction amount"
                )
            raw = row[columns["balance"]]
            return _minor(
                str(to_dec(raw, f"row {row_number} opening", dr_cr=True)),
                currency,
                f"row {row_number} opening",
            )
    raise ValueError("printed opening row is missing")


def verify_native(path: str | Path, params: Params | None = None) -> dict:
    """Verify a successful v1 native CSV using only source-observed values.

    Any v1 refusal is returned unchanged; this experiment never upgrades one.
    """
    if os.environ.get(FLAG) != "1":
        raise FeatureDisabled(f"native v3 verification is off; set {FLAG}=1 to opt in")
    path = Path(path)
    if path.suffix.lower() != ".csv":
        return {"status": "refused", "code": "UNSUPPORTED_INPUT"}
    doc = process(path, params)
    if doc["status"] != "ok":
        return doc
    if (
        path.suffix.lower() != ".csv"
        or doc["file"].get("method") != "parser"
        or doc["file"].get("layout_version")
        not in ("bank_csv.v1", "bank_csv_signed.v1")
    ):
        return {"status": "refused", "code": "UNSUPPORTED_INPUT", "file": doc["file"]}
    data, evidence = doc["data"], doc["evidence"]
    batches = data["batches"]
    if (
        len(batches) != 1
        or batches[0]["kind"] != "statement"
        or not data["transactions"]
    ):
        return {"status": "refused", "code": "UNSUPPORTED_INPUT", "file": doc["file"]}
    batch = batches[0]
    currency = batch["currency"]
    if batch.get("opening_provenance") != Provenance.SOURCE_OBSERVED.value:
        return {"status": "refused", "code": "BALANCE_MISMATCH", "file": doc["file"]}
    try:
        opening_id = "batch-1.opening"
        opening = _minor(batch["opening"]["amount"], currency, opening_id)
        # The parser's evidence record describes the opening row but does not
        # preserve its numeric cell; read that cell from the original CSV.
        if _printed_opening(path, currency, doc["file"]["sha256"]) != opening:
            raise ValueError(f"{opening_id}: parsed amount differs from printed text")
        balances = [[opening]]
        deltas = []
        for transaction in data["transactions"]:
            txid = transaction["id"]
            amount_id = f"{txid}.amount"
            amount = _minor(transaction["amount"]["amount"], currency, amount_id)
            raw_amount = _source_minor(evidence, amount_id, currency)
            if amount <= 0 or abs(raw_amount) != amount:
                raise ValueError(
                    f"{amount_id}: parsed amount differs from printed text"
                )
            direction = transaction["direction"]
            if direction not in ("credit", "debit"):
                raise ValueError(f"{amount_id}: unsupported direction")
            delta = amount if direction == "credit" else -amount
            if raw_amount != (
                delta
                if doc["file"]["layout_version"] == "bank_csv_signed.v1"
                else amount
            ):
                raise ValueError("inconsistent sign")
            deltas.append([delta])
            balance_id = f"{txid}.balance_after"
            if (
                transaction.get(
                    "balance_after_provenance", Provenance.SOURCE_OBSERVED.value
                )
                != Provenance.SOURCE_OBSERVED.value
                or "balance_after" not in transaction
            ):
                raise ValueError(f"{balance_id}: printed balance is required")
            balance = _minor(
                transaction["balance_after"]["amount"], currency, balance_id
            )
            if _source_minor(evidence, balance_id, currency) != balance:
                raise ValueError(
                    f"{balance_id}: parsed amount differs from printed text"
                )
            balances.append([balance])
        if "stated_closing" in batch:
            closing_id = "batch-1.stated_closing"
            closing = _minor(batch["stated_closing"]["amount"], currency, closing_id)
            if _source_minor(evidence, closing_id, currency) != closing:
                raise ValueError(
                    f"{closing_id}: parsed amount differs from printed text"
                )
            if closing != balances[-1][0]:
                return {
                    "status": "refused",
                    "code": "BALANCE_MISMATCH",
                    "file": doc["file"],
                }
        result = solve(balances, deltas)
    except Exception:
        return {"status": "refused", "code": "PARSE_ERROR", "file": doc["file"]}
    if result["status"] != "verified":
        return {
            "status": "refused",
            "code": result["code"],
            "rows": result.get("rows", []),
            "file": doc["file"],
        }
    return {
        "status": "verified",
        "file": doc["file"],
        "currency": currency,
        "balances_minor": list(map(str, result["balances"])),
        "deltas_minor": list(map(str, result["deltas"])),
    }
