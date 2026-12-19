"""Reader failures must never silently switch to a different extractor."""

import numpy as np
import pytest

from openbooks.perception import document, table


def test_extraction_error_does_not_fall_back_to_grid(monkeypatch):
    monkeypatch.setattr(document, "render", lambda *_: (np.zeros((2, 2)), {}))

    def failed_table(*_):
        raise ValueError("EXTRACTION_ERROR")

    def unexpected_grid(*_):
        pytest.fail("grid fallback concealed an extraction failure")

    monkeypatch.setattr(document, "table_page", failed_table)
    monkeypatch.setattr(document, "grid_page", unexpected_grid)
    with pytest.raises(ValueError, match="EXTRACTION_ERROR"):
        document.read_pages(None, 1, [], [])


def test_shared_tsv_parser_preserves_pixel_boxes():
    tsv = (
        "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\t"
        "left\ttop\twidth\theight\tconf\ttext\n"
        "5\t1\t1\t1\t1\t1\t12\t20\t30\t9\t94\tBalance\n"
    )
    assert table.pixel_words(tsv, np.zeros((50, 100))) == [
        (12, 20, 42, 29, 0.94, "Balance")
    ]


def test_malformed_tsv_fails_closed():
    tsv = "header\n5\t1\t1\t1\t1\t1\tbad\t20\t30\t9\t94\tBalance\n"
    with pytest.raises(ValueError, match="EXTRACTION_ERROR"):
        table.pixel_words(tsv, np.zeros((50, 100)))


@pytest.mark.parametrize("footer", ["Page 2 of 2", "Page 2"])
def test_swapped_footer_rejected_before_header_fallback(monkeypatch, footer):
    monkeypatch.setattr(table, "ocr", lambda _: ([], np.zeros((100, 100))))
    monkeypatch.setattr(table, "group", lambda _: [dict(top=90, text=footer)])
    with pytest.raises(ValueError, match="PAGE_ORDER"):
        table.table_page(None, 1, 2, None)


def test_page_order_error_is_not_hidden_by_grid(monkeypatch):
    monkeypatch.setattr(document, "render", lambda *_: (np.zeros((2, 2)), {}))

    def swapped(*_):
        raise ValueError("PAGE_ORDER")

    monkeypatch.setattr(document, "table_page", swapped)
    monkeypatch.setattr(
        document, "grid_page", lambda *_: pytest.fail("unexpected fallback")
    )
    with pytest.raises(ValueError, match="PAGE_ORDER"):
        document.read_pages(None, 1, [], [])


def test_invalid_adaptive_date_cannot_be_reinterpreted_as_grid_date():
    cells = [
        {"raw": "100.00", "quality": 1.0},
        {"raw": "100.00", "quality": 1.0},
        {"raw": "01-02-2026", "quality": 0.9, "role": "date", "iso": None},
        {}, {}, {},
    ]
    with pytest.raises(document.Block, match="INVALID_DATE"):
        document.assess(cells, 1)
