import io

import pytest

from openbooks.perception.pdf_guard import inspect_pdf


def _scan() -> bytes:
    image = pytest.importorskip("PIL.Image")
    stream = io.BytesIO()
    image.new("RGB", (320, 480), "white").save(stream, "PDF", resolution=72)
    return stream.getvalue()


def _with_text(source: bytes, text_ops: bytes) -> bytes:
    old = b"q 320.000000 0 0 480.000000 0 0 cm /image Do Q\n\n"
    assert old in source
    assert len(text_ops) <= len(old)
    return source.replace(old, text_ops.ljust(len(old), b" "), 1)


def test_accepts_benign_single_image_scan():
    assert inspect_pdf(_scan()) == 1


@pytest.mark.parametrize(
    "ops",
    [
        b"BT /F1 12 Tf 1 0 0 1 10 10 Tm (overlay) Tj ET",
        b"BT /F1 12 Tf 3 Tr 1 0 0 1 10 10 Tm (hide) Tj ET",
        b"BT /F1 12 Tf 1 0 0 1 10 10 Tm (\xfe\xff\x20\x2e) Tj ET",
    ],
)
def test_rejects_visible_invisible_and_bidi_text_objects(ops):
    with pytest.raises(ValueError):
        inspect_pdf(_with_text(_scan(), ops))


def test_rejects_active_catalog_action():
    source = _scan()
    needle = b"/Pages 4 0 R"
    assert needle in source
    hostile = source.replace(needle, needle + b" /OpenAction null", 1)
    with pytest.raises(ValueError, match="PDF_ACTIVE_CONTENT"):
        inspect_pdf(hostile)


def test_rejects_incremental_revision_marker():
    with pytest.raises(ValueError, match="PDF_REVISION"):
        inspect_pdf(_scan() + b"\n%%EOF\n")


@pytest.mark.parametrize("source", [b"not a PDF", b"%PDF-1.4\n%%EOF"])
def test_rejects_malformed_pdf(source):
    with pytest.raises(ValueError):
        inspect_pdf(source)


def test_rejects_oversize_source():
    with pytest.raises(ValueError, match="PDF_SIZE"):
        inspect_pdf(b"%PDF-" + b"0" * (100 * 1024 * 1024))
