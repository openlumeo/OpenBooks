"""Optical reader for isolated cells in upright, fixed-pitch tabular figures.

No training samples or inferred digits. Templates come from an installed font.
"""

import os
from functools import lru_cache

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont


@lru_cache(16)
def font_for(size, bold):
    return ImageFont.truetype(
        os.getenv(
            "OPENBOOKS_BOLD_FONT" if bold else "OPENBOOKS_FONT",
            "arialbd.ttf" if bold else "arial.ttf",
        ),
        round(4 * size),
    )


def glyph(text, size, bold=False):
    # Keep transaction strings out of the process-wide template cache.
    if any(c.isdigit() for c in text) and len(text) > 1:
        return _draw(text, size, bold)
    return _cached(text, size, bold)


@lru_cache(128)
def _cached(text, size, bold):
    return _draw(text, size, bold)


def _draw(text, size, bold):
    font = font_for(size, bold)
    im = Image.new("L", (int(font.getlength(text)) + 30, int(7 * size)))
    ImageDraw.Draw(im).text((10, 5), text, font=font, fill=255)
    im = im.crop(im.getbbox())
    return cv2.resize(
        np.asarray(im),
        (round(im.width / 4), round(im.height / 4)),
        interpolation=cv2.INTER_AREA,
    )


def score(a, b):
    if min(a.shape[0] - b.shape[0], a.shape[1] - b.shape[1]) < 0:
        return -1.0
    return float(cv2.minMaxLoc(cv2.matchTemplate(a, b, cv2.TM_CCOEFF_NORMED))[1])


def ink(img):
    sm = cv2.GaussianBlur(img, (3, 3), 0)
    bg = cv2.morphologyEx(sm, cv2.MORPH_CLOSE, np.ones((11, 11), np.uint8))
    return bg - sm


def bounds(a):
    level = max(34, 0.48 * float(np.percentile(a, 99.6)))
    y, x = np.where(a > level)
    if len(x) < 95:
        return None
    return int(x.min()), int(y.min()), int(x.max()) + 1, int(y.max()) + 1


def read(img, size, kind):
    a = ink(img)
    box = bounds(a)
    if box is None:
        return "", 1.0
    left, t, r, b = box
    if kind == "date":
        pattern = "##-##-####" if size < 29 else "##/##/####"
    else:
        prefix = "Rs. " if kind == "rs" else ""
        choices = [
            prefix + sign + format(int("8" * n), ",") + ".88"
            for n in range(1, 10)
            for sign in ("", "-")
        ]
        patterns = [
            s.replace("8", "#")
            for s in choices
            if abs(width(s, size) - (r - left + 3)) <= 9
        ]
        return max(
            (decode(a, box, size, p) for p in patterns),
            key=lambda v: score(a, glyph(v[0], size)),
            default=("", 0.0),
        )
    return decode(a, box, size, pattern)


def decode(a, box, size, pattern):
    left, t, r, b = box
    pitch = size * 0.556
    origin = (left + r - width(pattern, size)) / 2
    text = ""
    quality = 1.0
    for c in pattern:
        advance = width(c, size)
        if c == "#":
            center = round(origin + advance / 2)
            window = a[
                max(0, t - 3) : b + 3,
                max(0, center - round(pitch / 2) - 2) : center + round(pitch / 2) + 3,
            ]
            scores = sorted(
                ((score(window, glyph(d, size)), d) for d in "0123456789"), reverse=True
            )
            best, c = scores[0]
            quality = min(quality, best, 0.60 + scores[0][0] - scores[1][0])
        text += c
        origin += advance
    return text, min(quality, score(a, glyph(text, size)))


def width(text, size):
    return (
        sum(
            0.556
            if c in "0123456789#"
            else 0.333
            if c == "-"
            else 0.722
            if c == "R"
            else 0.5
            if c == "s"
            else 0.278
            for c in text
        )
        * size
    )
