from types import SimpleNamespace

import numpy as np
import pytest

from openbooks.perception import table
from openbooks.perception.document import Block, update_signed_cell
from openbooks.perception.table import header, row


def words(items):
    """Build OCR token tuples for one synthetic table line."""
    return [(x, 100, x + len(text) * 9, 124, 0.97, text) for x, text in items]


def test_header_resolves_roles_independent_of_order_and_position():
    line = {
        "words": words(
            [
                (120, "Details"),
                (610, "Date"),
                (1110, "Signed"),
                (1175, "amount"),
                (1880, "Balance"),
            ]
        )
    }

    assert header(line) == [
        ("text", 120),
        ("date", 610),
        ("signed", 1110),
        ("balance", 1880),
    ]


def test_rows_are_split_using_detected_semantic_columns():
    columns = [("text", 120), ("date", 610), ("signed", 1110), ("balance", 1880)]
    line = {
        "top": 200,
        "bottom": 225,
        "words": words(
            [
                (120, "Purchase"),
                (610, "2025-08-02"),
                (1110, "-125.55"),
                (1880, "4,000.00"),
            ]
        ),
    }

    parsed = row(1, line, columns, 1)

    assert [cell["role"] for cell in parsed] == ["date", "debit", "credit", "balance"]
    assert [cell["raw"] for cell in parsed] == ["2025-08-02", "125.55", "", "4,000.00"]
    assert parsed[0]["iso"] == "2025-08-02"


def tsv(value, confidence="95.0"):
    return (
        "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\t"
        "left\ttop\twidth\theight\tconf\ttext\n"
        f"5\t1\t1\t1\t1\t1\t0\t0\t100\t20\t{confidence}\t{value}\n"
    ).encode()


def tsv_words(items):
    rows = [
        "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\t"
        "left\ttop\twidth\theight\tconf\ttext"
    ]
    for index, (x, text) in enumerate(items, 1):
        rows.append(f"5\t1\t1\t1\t1\t{index}\t{x}\t20\t50\t18\t96.0\t{text}")
    return ("\n".join(rows) + "\n").encode()


def test_crop_retry_requires_three_scale_consensus(monkeypatch):
    values = iter(("125.00",) * 4)
    monkeypatch.setattr(table, "_resolve_tesseract", lambda _env: "tesseract")
    monkeypatch.setattr(table, "tight_crop", lambda region: region)
    monkeypatch.setattr(
        table.subprocess,
        "run",
        lambda *_args, **_kwargs: SimpleNamespace(stdout=tsv(next(values))),
    )

    assert table.recognize_cell(np.full((40, 120), 255, dtype=np.uint8), "amount") == (
        "125.00",
        0.95,
        {"provider": "tesseract-crop-consensus-v1"},
    )


def test_crop_retry_refuses_conflicting_high_confidence_reads(monkeypatch):
    values = iter(
        ("125.00", "125.00", "125.00", "129.00", "125.00", "125.00", "125.00")
    )
    monkeypatch.setattr(table, "_resolve_tesseract", lambda _env: "tesseract")
    monkeypatch.setattr(table, "tight_crop", lambda region: region)
    monkeypatch.setattr(
        table,
        "visual_choice",
        lambda *_args: (_ for _ in ()).throw(ValueError("RETRY_UNREADABLE")),
    )
    monkeypatch.setattr(
        table.subprocess,
        "run",
        lambda *_args, **_kwargs: SimpleNamespace(stdout=tsv(next(values))),
    )

    with pytest.raises(ValueError, match="RETRY_UNREADABLE"):
        table.recognize_cell(np.full((40, 120), 255, dtype=np.uint8), "amount")


def test_visual_confirmation_requires_a_strong_unique_match(monkeypatch):
    monkeypatch.setattr(table, "ink", lambda image: image)
    monkeypatch.setattr(table, "glyph", lambda raw, _size: raw)
    monkeypatch.setattr(
        table, "score", lambda _pixels, raw: {"12.00": 0.94, "19.00": 0.72}[raw]
    )
    raw, quality, evidence = table.visual_choice(
        np.zeros((40, 120), dtype=np.uint8),
        [("12.00", 0.96, None), ("19.00", 0.95, None)],
        None,
    )
    assert raw == "12.00" and quality == 0.94
    assert evidence["provider"] == "tesseract-glyph-confirmation-v1"
    assert len(evidence["candidates"]) == 2


def test_visual_confirmation_refuses_close_glyph_matches(monkeypatch):
    monkeypatch.setattr(table, "ink", lambda image: image)
    monkeypatch.setattr(table, "glyph", lambda raw, _size: raw)
    monkeypatch.setattr(
        table, "score", lambda _pixels, raw: {"12.00": 0.94, "19.00": 0.90}[raw]
    )
    with pytest.raises(ValueError, match="RETRY_UNREADABLE"):
        table.visual_choice(
            np.zeros((40, 120), dtype=np.uint8),
            [("12.00", 0.96, None), ("19.00", 0.95, None)],
            None,
        )


def test_signed_reread_preserves_printed_sign_and_both_projections():
    source = dict(page=1, box=[100, 100, 300, 150], raw="1,026.32", quality=0.0)
    debit, credit = table.split_signed(source)

    update_signed_cell(credit, "-1,026.32", 0.95, [debit, credit])

    assert debit["raw"] == "1,026.32" and debit["sign"] == "-"
    assert credit["raw"] == ""
    assert debit["reread"]["raw"] == "-1,026.32"


def test_signed_reread_cannot_override_a_confident_read():
    source = dict(page=1, box=[100, 100, 300, 150], raw="1,026.32", quality=0.95)
    debit, credit = table.split_signed(source)

    with pytest.raises(Block, match="AMBIGUOUS_VALUE"):
        update_signed_cell(credit, "-1,026.32", 0.95, [debit, credit])


def test_recover_header_reocr_from_first_body_row_position(monkeypatch):
    monkeypatch.setattr(table, "_resolve_tesseract", lambda _env: "tesseract")
    monkeypatch.setattr(
        table.subprocess,
        "run",
        lambda *_args, **_kwargs: SimpleNamespace(
            stdout=tsv_words(
                [
                    (10, "Date"),
                    (300, "Details"),
                    (700, "Signed"),
                    (760, "amount"),
                    (1200, "Balance"),
                ]
            )
        ),
    )
    first_body = {
        "text": "28 May 2028 Purchase 1.00 2.00",
        "top": 600,
        "bottom": 640,
        "mid": 620,
        "words": [],
    }

    recovered = table.recover_header(
        [first_body], np.full((800, 2481), 255, dtype=np.uint8)
    )

    assert header(recovered) == [
        ("date", 110),
        ("text", 400),
        ("signed", 800),
        ("balance", 1300),
    ]


@pytest.mark.parametrize("raw", ["1234.50", "1,234.50", "Rs. -1234.50"])
def test_money_accepts_grouped_and_ungrouped_decimal_renderings(raw):
    assert table.MONEY.fullmatch(raw)


@pytest.mark.parametrize("raw", ["12,34.50", "1234.5", "01234.50", "1234 50"])
def test_money_refuses_malformed_decimal_renderings(raw):
    assert not table.MONEY.fullmatch(raw)
