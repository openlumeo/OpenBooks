"""Generate synthetic INR controls without importing the recognizer or reading scans."""

import hashlib
import io
import json
import os
import random
from datetime import date, timedelta
from decimal import Decimal
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path("out/v3-positive-v1")
MANIFEST = Path("docs/evidence/v3-positive-v1.json")
SEED = 20261214
IDS = [f"control-{i:02}" for i in range(1, 21)]


def ledger(index):
    rng = random.Random(SEED + index)
    start = date(2025, 1, 1) + timedelta(days=index * 11)
    opening = rng.randrange(2000000, 8000000)
    balance = opening
    rows = []
    for n in range(25 + index % 10):
        delta = rng.randrange(100, 150000) * rng.choice([-1, 1])
        if n == 0:
            delta = 1
        if n == 1:
            delta = -1
        if n == 7 and index % 3 == 0:
            delta = None
        balance += delta or 0
        rows.append(
            dict(
                date=(start + timedelta(days=n)).isoformat(),
                direction="failed"
                if delta is None
                else "credit"
                if delta > 0
                else "debit",
                delta_minor=None if delta is None else str(delta),
                balance_minor=str(balance),
            )
        )
    return dict(
        currency="INR",
        opening_minor=str(opening),
        closing_minor=str(balance),
        rows=rows,
    )


def reconcile(truth):
    """Walk backwards in decimal rupees, then separately sum debits and credits."""

    def rupees(raw):
        if not isinstance(raw, str) or str(int(raw)) != raw:
            raise ValueError("minor units")
        return Decimal(raw) / 100

    cursor = rupees(truth["closing_minor"])
    opening = rupees(truth["opening_minor"])
    debits = credits = Decimal(0)
    dates = []
    for row in reversed(truth["rows"]):
        dates.append(date.fromisoformat(row["date"]))
        if cursor != rupees(row["balance_minor"]):
            raise ValueError("row balance")
        if row["direction"] == "failed" and row["delta_minor"] is None:
            continue
        delta = rupees(row["delta_minor"])
        if row["direction"] == "credit" and delta > 0:
            credits += delta
        elif row["direction"] == "debit" and delta < 0:
            debits -= delta
        else:
            raise ValueError("sign")
        cursor -= delta
    if (
        not dates
        or dates != sorted(dates, reverse=True)
        or truth["currency"] != "INR"
        or cursor != opening
        or opening + credits - debits != rupees(truth["closing_minor"])
    ):
        raise ValueError("unreconciled ledger")


@lru_cache(None)
def font(size, bold):
    return ImageFont.truetype(
        os.getenv(
            "OPENBOOKS_BOLD_FONT" if bold else "OPENBOOKS_FONT",
            "arialbd.ttf" if bold else "arial.ttf",
        ),
        round(4 * size),
    )


def page(index, truth, number):
    split = index % 2 == 1
    first = number == 1
    boundary = 12 if split else 14
    rows = truth["rows"][:boundary] if first else truth["rows"][boundary:]
    size = 27.5 if split else 29.17
    image = Image.new("RGB", (2481, 3508), "white")
    draw = ImageDraw.Draw(image)

    def text(x, y, s, pt=size, bold=False, color="black"):
        face = font(pt, bold)
        mask = Image.new("L", (round(face.getlength(s)) + 4, round(pt * 6)))
        ImageDraw.Draw(mask).text((0, 0), s, font=face, fill=255)
        mask = mask.resize(
            (round(mask.width / 4), round(mask.height / 4)), Image.Resampling.LANCZOS
        )
        image.paste(color, (x, y, x + mask.width, y + mask.height), mask)

    def money(raw):
        return ("Rs. " if split else "") + format(abs(Decimal(raw)) / 100, ",.2f")

    text(
        112,
        50,
        f"OpenBooks     /     Synthetic statement     /     {index:02}",
        37,
        True,
    )
    if first:
        offset = 1791 if split else 1566
        for pos, label, value in [
            (-225, "Currency", "INR"),
            (0, "Opening Balance", money(truth["opening_minor"])),
            (75, "Closing Balance", money(truth["closing_minor"])),
        ]:
            text(290, offset + pos + 10, label, 33, True)
            text(1040, offset + pos + 10, value, 33)
    top = (2149 if split else 1891) if first else 275
    height = 92 if split else 100
    draw.rectangle((108, top - 124, 2373, top), fill="#455970" if split else "#e2ebf4")
    heads = (
        [
            (120, "Date"),
            (490, "Description"),
            (1650, "Debit"),
            (1910, "Credit"),
            (2180, "Balance"),
        ]
        if split
        else [
            (130, "Reference"),
            (615, "Date"),
            (1215, "Description"),
            (1810, "Cr/Dr"),
            (1920, "Amount"),
            (2150, "Balance"),
        ]
    )
    for x, s in heads:
        text(x, top - 96, s, size, True, "white" if split else "black")
    for x in (
        [108, 450, 1562, 1833, 2102, 2373]
        if split
        else [108, 596, 1200, 1802, 1908, 2134, 2373]
    ):
        draw.line((x, top, x, top + height * len(rows)), fill="gray", width=2)
    for k, row in enumerate(rows):
        y = top + k * height
        draw.line((108, y, 2373, y), fill="gray", width=3)
        label = date.fromisoformat(row["date"]).strftime(
            "%d-%m-%Y" if split else "%d/%m/%Y"
        )
        text(120 if split else 616, y + 12, label)
        debit = row["direction"] == "debit"
        if not split:
            text(130, y + 12, f"REF-{index:02}-{number}-{k:02}")
            text(1817, y + 12, "DR" if debit else "CR")
        if row["delta_minor"] is None:
            text(740 if split else 1216, y + 12, "FAILED")
        else:
            text(
                490 if split else 1216,
                y + 12,
                "Card purchase" if debit else "Transfer received",
            )
            text(
                (1590 if debit else 1850) if split else 1922,
                y + 12,
                money(row["delta_minor"]),
            )
        text(2150, y + 12, money(row["balance_minor"]))
    bottom = top + len(rows) * height
    draw.line((108, bottom, 2373, bottom), fill="gray", width=3)
    if not first:
        text(350, bottom + 120, "END OF STATEMENT", 29)
    text(2255, 3350, f"Page {number}", 33)
    return image


def generate():
    ROOT.mkdir(parents=True, exist_ok=True)
    roster = {}
    for i, name in enumerate(IDS, 1):
        truth = ledger(i)
        reconcile(truth)
        buf = io.BytesIO()
        page(i, truth, 1).save(
            buf,
            "PDF",
            save_all=True,
            append_images=[page(i, truth, 2)],
            resolution=72,
            quality=85 + i % 11,
            creationDate=None,
            modDate=None,
        )
        files = {
            ".pdf": buf.getvalue(),
            ".json": json.dumps(truth, sort_keys=True).encode(),
        }
        roster[name] = {
            ext: hashlib.sha256(blob).hexdigest() for ext, blob in files.items()
        }
        for ext, blob in files.items():
            path = (ROOT / name).with_suffix(ext)
            if path.exists():
                if path.read_bytes() != blob:
                    raise ValueError(f"existing control differs: {name}{ext}")
            else:
                with path.open("xb") as f:
                    f.write(blob)
    if MANIFEST.exists():
        if json.loads(MANIFEST.read_text()) != roster:
            raise ValueError("positive corpus drift")
    else:
        with MANIFEST.open("x") as f:
            print(json.dumps(roster, indent=2), file=f)


if __name__ == "__main__":
    generate()
