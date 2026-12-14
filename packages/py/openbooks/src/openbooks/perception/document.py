"""Offline, opt-in projection of all dated financial rows in a supported scan."""

import re
from datetime import datetime
from hashlib import sha256
from time import monotonic

import cv2
import pypdfium2 as pdfium

from ..verify.viterbi_chain import solve
from .pdf_guard import _ERROR_CODES, inspect_pdf
from .printed import bounds, ink
from .scan import number, page_data, render
from .tesseract import recognize

MONEY = re.compile(r"(?:Rs\. )?-?(?:0|[1-9][0-9]{0,2}(?:,[0-9]{3})*)\.[0-9]{2}")
LIMIT = 0.62


class Block(ValueError):
    def __init__(self, code, *cells):
        super().__init__(code)
        self.cells = cells


def assess(cells, layout):
    def value(c):
        if (c["quality"] is not None and c["quality"] < LIMIT) or not MONEY.fullmatch(
            c["raw"]
        ):
            raise Block("UNREADABLE_AMOUNT", c)
        return number(c["raw"])

    opening, closing = map(value, cells[:2])
    balances = [[opening]]
    deltas = []
    rows = []
    posted = []
    failures = []
    for i in range(2, len(cells), 4):
        date, left, right, after = cells[i : i + 4]
        try:
            when = (
                datetime.strptime(
                    date["raw"], "%d-%m-%Y" if layout == 1 else "%d/%m/%Y"
                )
                .date()
                .isoformat()
            )
        except ValueError:
            raise Block("INVALID_DATE", date) from None
        if date["quality"] < LIMIT or (rows and when < rows[-1]["date"]):
            raise Block("DATE_ORDER", date)
        balance = value(after)
        for candidate in (left, right):
            if not candidate["raw"] and candidate["quality"] != 1.0:
                raise Block("UNREADABLE_AMOUNT", candidate)
        if layout == 1:
            if left["raw"] and right["raw"]:
                raise Block("COLUMN_CONFLICT", left, right)
            direction = "debit" if left["raw"] else "credit"
            amount = left if left["raw"] else right
        else:
            if left["quality"] < 0.72 or left["raw"] not in ("DR", "CR"):
                raise Block("COLUMN_CONFLICT", left)
            direction = "debit" if left["raw"] == "DR" else "credit"
            amount = right
        if not amount["raw"]:
            if right.get("failed_marker", 0) < 0.75:
                raise Block("MISSING_AMOUNT", left, right, after)
            if balance != balances[-1][0]:
                failures.append(after)
            direction = "failed"
            delta = None
        else:
            magnitude = value(amount)
            if magnitude <= 0:
                raise Block("COLUMN_CONFLICT", amount)
            delta = -magnitude if direction == "debit" else magnitude
            posted.append((cells[i - 1] if i > 2 else cells[0], amount, after))
            balances.append([balance])
            deltas.append([delta])
        rows.append(
            dict(
                date=when,
                direction=direction,
                delta_minor=None if delta is None else str(delta),
                balance_minor=str(balance),
                evidence=[c["id"] for c in cells[i : i + 4]],
            )
        )
    result = solve(balances, deltas)
    if result["status"] != "verified":
        affected = [c for n in result["rows"] for c in posted[n]]
        raise Block(result["code"], *affected)
    if failures:
        raise Block("BALANCE_MISMATCH", *failures)
    if closing != balances[-1][0]:
        raise Block("BALANCE_MISMATCH", cells[1], cells[-1])
    return dict(
        currency="INR",
        opening_minor=str(opening),
        closing_minor=str(closing),
        rows=rows,
    )


def retry(doc, affected):
    # Once, image only. A second recognizer can resolve illegibility, never
    # silently override a conflicting high-quality reading.
    start = monotonic()
    pixels = 0
    if not 1 <= len(affected) <= 15:
        raise Block("RETRY_LIMIT", *affected)
    for c in affected:
        if c["role"] not in {
            "debit",
            "credit",
            "amount",
            "balance",
            "opening",
            "closing",
        }:
            raise Block("REVIEW_REQUIRED", c)
        a, _ = render(doc, c["page"] - 1)
        left, t, r, b = c["box"]
        region = a[t:b, left:r]
        rect = bounds(ink(region))
        if not rect:
            raise Block("RETRY_UNREADABLE", c)
        x, y, x2, y2 = rect
        dx, dy = round((x2 - x) * 0.15), round((y2 - y) * 0.15)
        crop = region[max(0, y - dy) : y2 + dy, max(0, x - dx) : x2 + dx]
        pixels += crop.size
        if pixels > 4_000_000 or monotonic() - start > 8:
            raise Block("RETRY_LIMIT", c)
        try:
            raw = recognize(cv2.imencode(".png", crop)[1].tobytes())
        except Exception:
            raise Block("RETRY_UNAVAILABLE", c) from None
        c["reread"] = dict(provider="tesseract", raw=raw, score=None)
        if not MONEY.fullmatch(raw):
            raise Block("RETRY_UNREADABLE", c)
        if c["quality"] >= LIMIT and number(c["raw"]) != number(raw):
            raise Block("AMBIGUOUS_VALUE", c)
        if c["quality"] < LIMIT:
            c["initial"] = dict(raw=c["raw"], quality=c["quality"])
            c.update(raw=raw, quality=None)


def verify_pdf(source: bytes, *, enabled=False, retries=True):
    result = dict(
        version="openbooks.statement.v3",
        status="refused",
        document_hash=sha256(source).hexdigest(),
        scope="ordered dated INR postings and printed balances",
        retry_count=0,
    )
    if enabled is not True:
        return dict(result, code="DISABLED")
    try:
        count = inspect_pdf(source)
        transforms = []
        cells = []
        layout = None
        with pdfium.PdfDocument(source) as doc:
            for i in range(count):
                a, mat = render(doc, i)
                transforms.append(mat)
                layout, part, rules = page_data(a, i + 1, layout)
                last = part[-1]
                if last["page_match"] != i + 1 or last["page_score"] < 0.70:
                    raise Block("PAGE_ORDER")
                if i == count - 1:
                    if last["end_score"] < 0.70:
                        raise Block("MISSING_END")
                elif last["bottom"] < 3180 or last["end_score"] > 0.70:
                    raise Block("INCOMPLETE_PAGE")
                for c in part:
                    c["id"] = f"p{i + 1}-c{len(cells) + 1}"
                    cells.append(c)
            result.update(
                pages=count,
                layout=layout,
                transforms=transforms,
                provider="arial-template-v1",
                score_kind="uncalibrated optical similarity",
                evidence=cells,
            )
            try:
                data = assess(cells, layout)
            except Block as err:
                if not retries or str(err) not in (
                    "BALANCE_MISMATCH",
                    "UNREADABLE_AMOUNT",
                ):
                    raise
                result["retry_count"] = 1
                result["initial_code"] = str(err)
                try:
                    retry(doc, err.cells)
                except Block as retry_err:
                    result["retry_code"] = str(retry_err)
                    if str(err) == "BALANCE_MISMATCH":
                        raise err from None
                    raise
                data = assess(cells, layout)
            return dict(result, status="verified", **data)
    except Block as err:
        return dict(result, code=str(err), affected=[c["id"] for c in err.cells])
    except ValueError as err:
        allowed = _ERROR_CODES | {
            "ROW_GEOMETRY",
            "UNKNOWN_LAYOUT",
            "NO_GRID",
            "EXCESS_SKEW",
            "COLUMN_ROLES",
            "ANCHOR_LABELS",
            "NO_ROWS",
        }
        return dict(
            result, code=str(err) if str(err) in allowed else "INVALID_EVIDENCE"
        )
    except (OSError, cv2.error, pdfium.PdfiumError, OverflowError):
        return dict(result, code="EXTRACTION_ERROR")
