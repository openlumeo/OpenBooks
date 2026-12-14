"""Local, single-observation reader for already isolated signed decimal cells."""

import os
import subprocess

from ..statements.ocr_providers import _resolve_tesseract


def recognize(png: bytes) -> str:
    binary = _resolve_tesseract(os.environ)
    if not binary:
        raise RuntimeError("Tesseract unavailable")
    return (
        subprocess.run(
            [binary, "stdin", "stdout", "-l", "eng", "--psm", "7"],
            input=png,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            check=True,
            timeout=2,
        )
        .stdout.decode("ascii")
        .strip()
    )
