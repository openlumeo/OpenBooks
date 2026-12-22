"""Fail-closed inspection for image-only scanned PDFs."""

from __future__ import annotations

import math
import re
from io import BytesIO

import pypdfium2 as pdfium

_MAX_BYTES = 100 * 1024 * 1024
_MAX_PAGES = 9
_MAX_SIDE = 14_400.0
_BAD_NAMES = {
    b"AA",
    b"AcroForm",
    b"Annot",
    b"Annots",
    b"EmbeddedFiles",
    b"Encrypt",
    b"ExtGState",
    b"Filespec",
    b"Font",
    b"JavaScript",
    b"JS",
    b"Launch",
    b"Link",
    b"Metadata",
    b"Movie",
    b"OCG",
    b"OCGs",
    b"OpenAction",
    b"Outlines",
    b"Pattern",
    b"Prev",
    b"RichMedia",
    b"Shading",
    b"Sound",
    b"StructTreeRoot",
    b"XFA",
    b"XRefStm",
    b"ObjStm",
}
_ERROR_CODES = {
    "PDF_SIZE",
    "PDF_INVALID",
    "PDF_REVISION",
    "PDF_ACTIVE_CONTENT",
    "PDF_UNSUPPORTED",
    "PDF_STREAM_LIMIT",
    "PDF_PAGE_COUNT",
    "PDF_GEOMETRY",
    "PDF_NON_IMAGE",
}


def _pdf_names_without_streams(data: bytes) -> set[bytes]:
    """Read PDF names while excluding comments, strings, and length-delimited streams."""
    if not data.startswith(b"%PDF-"):
        raise ValueError("PDF_INVALID")

    # The supported Pillow scan PDFs have direct stream lengths. Requiring them lets
    # us skip binary image data exactly, without mistaking image bytes for syntax.
    streams = re.finditer(rb"(?<!end)\bstream\r?\n", data)
    ranges: list[tuple[int, int]] = []
    for match in streams:
        if len(ranges) >= 2 * _MAX_PAGES:
            raise ValueError("PDF_STREAM_LIMIT")
        start = match.end()
        prefix_start = max(
            data.rfind(b"obj", 0, match.start()),
            data.rfind(b"stream", 0, match.start()),
        )
        prefix = data[prefix_start : match.start()]
        lengths = re.findall(rb"/Length\s+(\d+)\b", prefix)
        if not lengths:
            raise ValueError("PDF_UNSUPPORTED")
        end = start + int(lengths[-1])
        if b"/Subtype /Image" in prefix:
            from PIL import Image

            if b"/Filter /DCTDecode" not in prefix:
                raise ValueError("PDF_UNSUPPORTED")
            with Image.open(BytesIO(data[start:end]), formats=["JPEG"]) as image:
                if image.width * image.height > 16_000_000:
                    raise ValueError("PDF_GEOMETRY")
        elif end - start > 128 or not re.fullmatch(
            rb"q [0-9.]+ 0 0 [0-9.]+ 0 0 cm /image Do Q\s*", data[start:end]
        ):
            raise ValueError("PDF_NON_IMAGE")
        while end < len(data) and data[end] in b"\r\n":
            end += 1
        if data[end : end + 9] != b"endstream":
            raise ValueError("PDF_INVALID")
        ranges.append((match.start(), end + 9))

    if len(data) - sum(end - start for start, end in ranges) > 1024 * 1024:
        raise ValueError("PDF_SIZE")
    names: set[bytes] = set()
    i = 0
    stream_i = 0
    while i < len(data):
        if stream_i < len(ranges) and i == ranges[stream_i][0]:
            i = ranges[stream_i][1]
            stream_i += 1
            continue
        c = data[i]
        if c == 37:  # comment
            nl = data.find(b"\n", i + 1)
            i = len(data) if nl < 0 else nl + 1
        elif c == 40:  # literal string, including nested parentheses
            depth = 1
            i += 1
            while i < len(data) and depth:
                if data[i] == 92:
                    i += 2
                elif data[i] == 40:
                    depth += 1
                    i += 1
                elif data[i] == 41:
                    depth -= 1
                    i += 1
                else:
                    i += 1
            if depth:
                raise ValueError("PDF_INVALID")
        elif c == 60:
            if data[i : i + 2] == b"<<":
                i += 2
            else:  # hex string
                end = data.find(b">", i + 1)
                if end < 0:
                    raise ValueError("PDF_INVALID")
                i = end + 1
        elif c == 47:  # name object
            j = i + 1
            raw = bytearray()
            while j < len(data) and data[j] not in b"\x00\t\n\x0c\r ()<>[]{}/%":
                if data[j] == 35 and j + 2 < len(data):
                    try:
                        raw.append(int(data[j + 1 : j + 3], 16))
                        j += 3
                        continue
                    except ValueError:
                        pass
                raw.append(data[j])
                j += 1
            names.add(bytes(raw))
            i = j
        else:
            i += 1
    return names


def inspect_pdf(source: bytes) -> int:
    """Return page count for a bounded image-only PDF, or raise a typed ValueError."""
    document = None
    try:
        if not isinstance(source, bytes) or not source or len(source) > _MAX_BYTES:
            raise ValueError("PDF_SIZE")
        if (
            source.count(b"%%EOF") != 1
            or source.count(b"startxref") != 1
            or not source.rstrip().endswith(b"%%EOF")
        ):
            raise ValueError("PDF_REVISION")
        if _BAD_NAMES.intersection(_pdf_names_without_streams(source)):
            raise ValueError("PDF_ACTIVE_CONTENT")

        document = pdfium.PdfDocument(source)
        count = len(document)
        if count < 1 or count > _MAX_PAGES:
            raise ValueError("PDF_PAGE_COUNT")
        for page_number in range(count):
            page = document[page_number]
            width, height = page.get_size()
            if (
                not math.isfinite(width)
                or not math.isfinite(height)
                or width <= 0
                or height <= 0
                or width > _MAX_SIDE
                or height > _MAX_SIDE
            ):
                raise ValueError("PDF_GEOMETRY")
            from itertools import islice

            objects = list(islice(page.get_objects(), 2))
            # FPDF_PAGEOBJ_IMAGE is 3. Reject every other visible or hidden page
            # object, including text, paths, forms, and shading.
            if len(objects) != 1 or objects[0].type != 3:
                raise ValueError("PDF_NON_IMAGE")
            image = objects[0]
            size = image.get_px_size() if hasattr(image, "get_px_size") else image.get_size()
            if min(size) <= 0 or math.prod(size) > 16_000_000:
                raise ValueError("PDF_GEOMETRY")
            x0, y0, x1, y1 = (
                image.get_bounds() if hasattr(image, "get_bounds") else image.get_pos()
            )
            vals = (x0, y0, x1, y1)
            if any(not math.isfinite(v) for v in vals) or x1 <= x0 or y1 <= y0:
                raise ValueError("PDF_GEOMETRY")
            tolerance = max(width, height) * 0.002
            if (
                abs(x0) > tolerance
                or abs(y0) > tolerance
                or abs(x1 - width) > tolerance
                or abs(y1 - height) > tolerance
            ):
                raise ValueError("PDF_GEOMETRY")
        return count
    except ValueError as exc:
        if str(exc) in _ERROR_CODES:
            raise
        raise ValueError("PDF_INVALID") from exc
    except Exception as exc:
        raise ValueError("PDF_INVALID") from exc
    finally:
        if document is not None:
            document.close()
