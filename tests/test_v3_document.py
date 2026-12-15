"""Independent, freshly rendered controls. Never read a frozen example."""

import io
import json
import os
from importlib.resources import files

import jsonschema
import pytest

pytest.importorskip("cv2")
pytest.importorskip("PIL")
from PIL import Image, ImageDraw, ImageFont

from openbooks.perception.document import verify_pdf


def statement(closing="1,050.00", direction="Credit", page="Page 1"):
    img = Image.new("RGB", (2481, 3508), "white")
    draw = ImageDraw.Draw(img)

    def text(x, y, s, size=28, bold=False, white=False):
        try:
            font = ImageFont.truetype(
                os.getenv(
                    "OPENBOOKS_BOLD_FONT" if bold else "OPENBOOKS_FONT",
                    "arialbd.ttf" if bold else "arial.ttf",
                ),
                round(4 * (27.5 if size == 28 else size)),
            )
        except OSError:
            pytest.skip("Arial fixture fonts unavailable")
        layer = Image.new("L", (round(font.getlength(s)) + 4, 180))
        ImageDraw.Draw(layer).text((0, 0), s, font=font, fill=255)
        mask = layer.resize((round(layer.width / 4), 45), Image.Resampling.LANCZOS)
        img.paste(
            "white" if white else "black", (x, y, x + mask.width, y + mask.height), mask
        )

    text(1040, 1580, "INR", 33)
    for y, label, amount in [
        (1791, "Opening Balance", "1,000.00"),
        (1866, "Closing Balance", closing),
    ]:
        text(290, y + 10, label, 33, True)
        text(1040, y + 10, "Rs. " + amount, 33)
    draw.rectangle((108, 2025, 2373, 2149), fill="#444444")
    for x, label in [(1650, "Debit"), (1910, direction), (2180, "Balance")]:
        text(x, 2040, label, 28, True, True)
    for y in (2149, 2241, 2333):
        draw.line((108, y, 2373, y), fill="gray", width=3)
    for x in (108, 1562, 1833, 2102, 2373):
        draw.line((x, 2149, x, 2333), fill="gray", width=2)
    text(120, 2161, "01-01-2025")
    text(1900, 2161, "Rs. 100.00")
    text(2140, 2161, "Rs. 1,100.00")
    text(120, 2253, "02-01-2025")
    text(1650, 2253, "Rs. 50.00")
    text(2140, 2253, "Rs. 1,050.00")
    text(350, 2510, "END OF STATEMENT", 29)
    text(2255, 3350, page, 33)
    buf = io.BytesIO()
    img.save(buf, "PDF", resolution=72, quality=92)
    return buf.getvalue()


def validate(doc):
    contract = files("openbooks.perception").joinpath("statement.v3.schema.json")
    jsonschema.validate(doc, json.loads(contract.read_text()))


def test_balanced_control():
    source = statement()
    assert verify_pdf(source)["code"] == "DISABLED"
    out = verify_pdf(source, enabled=True)
    validate(out)
    assert out["status"] == "verified", out.get("code")
    assert [r["delta_minor"] for r in out["rows"]] == ["10000", "-5000"]
    assert out["opening_minor"] == "100000" and out["closing_minor"] == "105000"


@pytest.mark.parametrize(
    "options,code",
    [
        (dict(closing="1,050.01"), "BALANCE_MISMATCH"),
        (dict(direction="Debit"), "COLUMN_ROLES"),
        (dict(page="Page 2"), "PAGE_ORDER"),
    ],
)
def test_controls_refuse(options, code):
    out = verify_pdf(statement(**options), enabled=True)
    validate(out)
    assert out["status"] == "refused" and out["code"] == code, out.get("code")
    assert "rows" not in out


def test_conflicting_blind_read_never_overwrites_a_printed_value(monkeypatch):
    from openbooks.perception import document

    seen = []

    def blind(png):
        seen.append(png[:8])
        return "999.99"

    monkeypatch.setattr(document, "recognize", blind)
    result = verify_pdf(statement(closing="1,050.01"), enabled=True)
    assert result["status"] == "refused" and result["code"] == "BALANCE_MISMATCH"
    assert result["retry_code"] == "AMBIGUOUS_VALUE"
    assert seen == [b"\x89PNG\r\n\x1a\n"]
    assert result["evidence"][1]["raw"] == "Rs. 1,050.01"


def test_invisible_operator_prepended_to_image_is_quarantined():
    original = statement()
    op = b"q 2481.000000 0 0 3508.000000 0 0 cm /image Do Q"
    assert op in original
    # Keep object offsets intact. A second operator must not pass the image-only grammar.
    replacement = b"BT 3 Tr ET q 2481 0 0 3508 0 0 cm /image Do Q"
    out = verify_pdf(original.replace(op, replacement.ljust(len(op))), enabled=True)
    assert out["status"] == "refused" and out["code"] == "PDF_NON_IMAGE"
