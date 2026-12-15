"""Reading PDFs and images with permissively licensed libraries: pypdfium2 (Apache-2.0 / BSD-3, wrapping Google's PDFium) for
PDFs and Pillow for images. Nothing here is AGPL.

The rest of the engine sees only two things per page: its words as (text, x0, y0, x1, y1) in points with the origin at the
top-left (y grows downward), and an RGB render for OCR. The word rules are the ones the engine was built and measured with:
words break at whitespace and wherever one text object ends and the next begins (a table cell is its own text object), and text
that is not horizontal (watermarks, rotated stamps) is ignored. A page dominated by single-glyph objects
gets a second pass that rejoins adjacent glyphs within PDFium's whitespace boundaries.
"""
from __future__ import annotations

import ctypes
import io
import math
from collections.abc import Iterator
from pathlib import Path
from typing import Any

from openbooks.core.errors import EngineFault, Refusal

HORIZONTAL_COS, HORIZONTAL_SIN = 0.9, 0.05


def _pdfium():
    try:
        import pypdfium2 as pdfium
    except ImportError as e:
        raise EngineFault("PDF and image statements need pypdfium2: pip install openbooks") from e
    return pdfium


def _upright(angle: float) -> bool:
    """True for a character whose baseline runs left to right (neither rotated nor vertical)."""
    return angle == 0 or not (math.cos(angle) < HORIZONTAL_COS or abs(math.sin(angle)) > HORIZONTAL_SIN)


def _char_extent(tp, i: int, left: float, top: float) -> tuple[float, float, float, float]:
    """Character i's loose box in page coordinates with a top-left origin, as (x0, y0, x1, y1)."""
    x_left, y_bottom, x_right, y_top = tp.get_charbox(i, loose=True)
    return x_left - left, top - y_top, x_right - left, top - y_bottom


class PdfPage:
    def __init__(self, page: Any, pdfium: Any) -> None:
        self._page, self._pdfium = page, pdfium
        left, bottom, right, top = page.get_bbox()
        self._left, self._top = left, top
        self.width, self.height = right - left, top - bottom
        self.rotation = page.get_rotation()

    def words(self) -> list[tuple[str, float, float, float, float]]:
        if self.rotation:
            raise Refusal("UNSUPPORTED_INPUT", "a page with a rotated text layer is not supported; export it upright or scan it")
        raw = self._pdfium.raw
        tp = self._page.get_textpage()
        try:
            words = self._words(tp, raw)
            if sum(len(word[0]) == 1 for word in words) * 2 > len(words):
                return self._words(tp, raw, join_glyphs=True)
            return words
        finally:
            tp.close()

    def _words(self, tp, raw, *, join_glyphs: bool = False) -> list[tuple[str, float, float, float, float]]:
        n = tp.count_chars()
        ptr = tp.raw
        rect = raw.FS_RECTF()

        def extent(i):
            if not raw.FPDFText_GetLooseCharBox(ptr, i, rect):
                raise self._pdfium.PdfiumError("Failed to get charbox.")
            return rect.left - self._left, self._top - rect.top, rect.right - self._left, self._top - rect.bottom

        out: list[tuple[str, float, float, float, float]] = []
        cur: list[str] = []
        box: list[float] = []
        obj = None

        def flush() -> None:
            if cur:
                out.append(("".join(cur), *box))
            cur.clear()
            box.clear()

        high = 0
        for i in range(n):
            code = raw.FPDFText_GetUnicode(ptr, i)
            if 0xDC00 <= code <= 0xDFFF and high:
                code, high = 0x10000 + ((high - 0xD800) << 10) + (code - 0xDC00), 0
                if cur:
                    cur[-1] = chr(code)
                    x0, y0, x1, y1 = extent(i)
                    box[0], box[1] = min(box[0], x0), min(box[1], y0)
                    box[2], box[3] = max(box[2], x1), max(box[3], y1)
                continue
            high = 0
            if 0xD800 <= code <= 0xDBFF:
                high = code
            if 0xD800 <= code <= 0xDFFF:
                code = 0xFFFD
            ch = chr(code) if code else " "
            if ch.isspace() or code == 0:
                flush()
                continue
            if not _upright(raw.FPDFText_GetCharAngle(ptr, i)):
                flush()
                continue
            text_object = raw.FPDFText_GetTextObject(ptr, i)
            this_obj = ctypes.addressof(text_object.contents) if text_object else None
            x0, y0, x1, y1 = extent(i)
            if cur and this_obj != obj:
                height = y1 - y0
                if not (join_glyphs and height > 0 and abs(y0 - box[1]) <= height * 0.1
                        and -height * 0.2 <= x0 - box[2] <= height * 0.15):
                    flush()
            obj = this_obj
            if not cur:
                box.extend([x0, y0, x1, y1])
            else:
                box[0], box[1], box[2], box[3] = min(box[0], x0), min(box[1], y0), max(box[2], x1), max(box[3], y1)
            cur.append(ch)
        flush()
        return out

    def render_rgb(self, scale: float):
        bitmap = self._page.render(scale=scale, rev_byteorder=True)
        try:
            return bitmap.to_numpy()[:, :, :3].copy()
        finally:
            bitmap.close()


class ImagePage:
    """A photo or scan as a one-page document. Its size in points follows the image's own DPI (72 if it states none)."""

    def __init__(self, image: Any) -> None:
        dpi = image.info.get("dpi", (72, 72))[0] or 72
        self._image = image.convert("RGB")
        self.width, self.height = image.width * 72 / dpi, image.height * 72 / dpi

    def words(self) -> list[tuple[str, float, float, float, float]]:
        return []

    def render_rgb(self, scale: float):
        import numpy as np

        w, h = max(1, round(self.width * scale)), max(1, round(self.height * scale))
        img = self._image if (w, h) == self._image.size else self._image.resize((w, h))
        return np.asarray(img, dtype=np.uint8).copy()


class Document:
    def __init__(self, pages: Iterator[Any], count: int, close) -> None:
        self._pages, self.page_count, self._close = pages, count, close

    def pages(self) -> Iterator[Any]:
        return self._pages

    def close(self) -> None:
        self._close()


def open_document(source: Path | bytes, *, image: bool = False) -> Document:
    if image:
        try:
            from PIL import Image
        except ImportError as e:
            raise EngineFault("images need Pillow: pip install 'openbooks[scan]'") from e
        try:
            img = Image.open(io.BytesIO(source) if isinstance(source, (bytes, bytearray)) else source)
            img.load()
        except Exception:
            raise Refusal("UNSUPPORTED_INPUT", "unreadable document") from None
        return Document(iter([ImagePage(img)]), 1, img.close)
    pdfium = _pdfium()
    try:
        pdf = pdfium.PdfDocument(bytes(source) if isinstance(source, (bytes, bytearray)) else str(source))
    except pdfium.PdfiumError as e:
        if getattr(e, "err_code", None) == pdfium.raw.FPDF_ERR_PASSWORD:
            raise Refusal("UNSUPPORTED_INPUT", "encrypted document") from None
        raise Refusal("UNSUPPORTED_INPUT", "unreadable document") from None
    except Exception:
        raise Refusal("UNSUPPORTED_INPUT", "unreadable document") from None

    def pages() -> Iterator[PdfPage]:
        for i in range(len(pdf)):
            page = pdf[i]
            try:
                yield PdfPage(page, pdfium)
            finally:
                page.close()

    return Document(pages(), len(pdf), pdf.close)
