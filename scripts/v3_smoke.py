"""Synthetic single-page crop retry and independent solver benchmark."""

import hashlib
import json
import os
import time
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from openbooks.perception.lattice import CandidateLattice, Cell
from openbooks.perception.router import Reader, verify
from openbooks.perception.tesseract import recognize
from openbooks.statements.ocr_providers import _resolve_tesseract
from openbooks.verify.viterbi_chain import solve


def main():
    page = Image.new("RGB", (600, 600), "white")
    font = ImageFont.truetype(os.environ.get("V3_FONT", "arial.ttf"), 88)
    cells = []
    for i, amount in enumerate(["10.00", "2.00", "12.00"]):
        ImageDraw.Draw(page).text(
            (300, 100 + 200 * i), amount, font=font, anchor="mm", fill="black"
        )
        cells.append(
            Cell(
                str(i),
                "delta" if i == 1 else "balance",
                (100, 30 + 200 * i, 500, 170 + 200 * i),
                ("1.00" if i == 1 else amount,),
            )
        )
    buf = BytesIO()
    page.save(buf, format="PNG")
    png = buf.getvalue()
    data = CandidateLattice(
        hashlib.sha256(png).hexdigest(), "INR", "synthetic", "fixture-v1", tuple(cells)
    )
    binary = Path(_resolve_tesseract(os.environ))
    reader = Reader(
        "tesseract", hashlib.sha256(binary.read_bytes()).hexdigest(), recognize
    )
    result = verify(
        png,
        data,
        enabled=True,
        row_count=1,
        roles_checked=True,
        visible_checked=True,
        security="clear",
        reader=reader,
    )
    balances = [[i] for i in range(5001)]
    deltas = [[1] for _ in range(5000)]
    times = []
    for _ in range(21):
        start = time.perf_counter()
        answer = solve(balances, deltas)
        times.append(1000 * (time.perf_counter() - start))
        assert answer["status"] == "verified" and answer["deltas"] == [1] * 5000
    print(json.dumps(dict(retry=result, solver_ms=times), indent=2))
    if result.get("minor_units") != ["1000", "200", "1200"]:
        raise SystemExit("retry failed")


if __name__ == "__main__":
    main()
