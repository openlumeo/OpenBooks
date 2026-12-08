from types import ModuleType, SimpleNamespace
import sys

import pytest

from openbooks.core.errors import EngineFault
from openbooks.core.params import Params
from openbooks.core.process import process
from openbooks.statements import pdf_backend, pdf_front
from pdfmaker import statement_pdf


class ScannedPage:
    width, height = 612, 792

    def words(self):
        return []


class ScannedDocument:
    page_count = 1

    def pages(self):
        return iter([ScannedPage()])

    def close(self):
        pass


@pytest.mark.parametrize(("width", "dpi"), [(612, 200), (3000, 76)])
def test_ocria_maps_word_boxes_and_keeps_neural_layout_enabled(monkeypatch, width, dpi):
    monkeypatch.setenv("OPENBOOKS_OCR_PROVIDER", "ocria-nano")
    monkeypatch.setattr(ScannedPage, "width", width)
    monkeypatch.setattr(pdf_backend, "open_document", lambda *args, **kwargs: ScannedDocument())
    word = SimpleNamespace(text="Coffee", x=12, y=20, width=32, height=8)
    page = SimpleNamespace(page_num=1, width=612, height=792,
                           text_items=[SimpleNamespace(confidence=0.98, words=[word])])
    calls = {}

    class LiteParse:
        def __init__(self, **kwargs):
            calls.update(kwargs)

        def parse(self, source):
            calls["source"] = source
            return SimpleNamespace(pages=[page])

    liteparse = ModuleType("liteparse")
    liteparse.LiteParse = LiteParse
    monkeypatch.setitem(sys.modules, "liteparse", liteparse)

    pages, method = pdf_front.read_words(b"pdf bytes", Params())

    assert method == "ocria"
    assert pages[0][0].text == "Coffee"
    assert (pages[0][0].x0, pages[0][0].y0, pages[0][0].x1, pages[0][0].y1) == (12, 20, 44, 28)
    assert pages[0][0].conf == 0.98
    assert calls["ocr_backend"] == "ocria-nano" and not calls["extract_blocks"] and calls["emit_word_boxes"]
    assert calls["dpi"] == dpi
    assert pdf_front.last_ocr_engines() == ("ocria-nano",)


def test_ocria_refuses_pages_without_positioned_words(monkeypatch):
    monkeypatch.setenv("OPENBOOKS_OCR_PROVIDER", "ocria-nano")
    monkeypatch.setattr(pdf_backend, "open_document", lambda *args, **kwargs: ScannedDocument())
    liteparse = ModuleType("liteparse")
    liteparse.LiteParse = lambda **kwargs: SimpleNamespace(
        parse=lambda source: SimpleNamespace(pages=[SimpleNamespace(page_num=1, text_items=[], width=612, height=792)]))
    monkeypatch.setitem(sys.modules, "liteparse", liteparse)

    with pytest.raises(EngineFault, match="no positioned words"):
        pdf_front.read_words(b"pdf bytes", Params())


def test_ocria_word_extraction_produces_a_schema_valid_receipt(tmp_path, monkeypatch):
    path = tmp_path / "statement.pdf"
    path.write_bytes(statement_pdf())
    params = Params(date_order="dmy")
    pages, _ = pdf_front.read_words(path, params)
    monkeypatch.setattr(pdf_front, "read_words", lambda *_: (pages, "ocria"))

    receipt = process(path, params, strict=True)

    assert receipt["status"] == "ok", receipt.get("error")
    assert receipt["file"]["method"] == "ocr"
    assert receipt["data"]["batches"][0]["source_method"] == "ocr"
    assert receipt["data"]["accounts"][0]["currency"] == "INR"
    assert any(field["method"] == "ocr" and field.get("bbox") for field in receipt["evidence"].values())


@pytest.mark.parametrize("complete", [False, True])
def test_ocria_readiness_checks_the_selected_model_package(monkeypatch, complete):
    monkeypatch.setenv("OPENBOOKS_OCR_PROVIDER", "ocria-nano")
    monkeypatch.setitem(sys.modules, "easyocr", None)
    liteparse = ModuleType("liteparse")
    liteparse.models = SimpleNamespace(list=lambda: [SimpleNamespace(name="ocria-nano", complete=complete)])
    monkeypatch.setitem(sys.modules, "liteparse", liteparse)

    if complete:
        pdf_front.ocr_runtime()
    else:
        with pytest.raises(EngineFault, match="missing or incomplete"):
            pdf_front.ocr_runtime()
