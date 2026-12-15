"""Header-driven reader for scans the fixed grid reader does not recognise."""

import re
import subprocess
from datetime import datetime
from decimal import Decimal, InvalidOperation
from os import environ
from time import monotonic

import cv2
import numpy as np

from ..statements.ocr_providers import (
    ProviderError,
    _resolve_tesseract,
    parse_tesseract_tsv,
)
from .printed import bounds, glyph, ink, score

ROLES = {
    "date": "date",
    "posting date": "date",
    "transaction date": "date",
    "value date": "date",
    "debit": "debit",
    "withdrawal": "debit",
    "paid out": "debit",
    "credit": "credit",
    "deposit": "credit",
    "paid in": "credit",
    "signed amount": "signed",
    "amount": "amount",
    "movement": "amount",
    "side": "direction",
    "cr/dr": "direction",
    "balance": "balance",
    "details": "text",
    "transaction details": "text",
    "description": "text",
    "transaction description": "text",
    "narration": "text",
    "particulars": "text",
    "reference": "text",
    "reference number": "text",
    "reference no": "text",
    "transaction id": "text",
}
SHAPES = {
    frozenset({"date", "balance", "debit", "credit"}): 1,
    frozenset({"date", "balance", "signed"}): 1,
    frozenset({"date", "balance", "direction", "amount"}): 2,
}
SIDES = {"CR": "CR", "CREDIT": "CR", "DR": "DR", "DEBIT": "DR", "FAILED": "FAILED"}
DATES = ("%d %b %Y", "%Y-%m-%d", "%d/%m/%Y", "%d.%m.%Y")
MONEY = re.compile(r"(?:Rs\. )?-?(?:0|[1-9][0-9]*|[1-9][0-9]{0,2}(?:,[0-9]{3})+)\.[0-9]{2}")
ROW_DATE = re.compile(
    r"(?:\b\d{1,2}\s+[A-Za-z]{3}\s+\d{4}\b|\b\d{4}-\d{2}-\d{2}\b|"
    r"\b\d{1,2}[/.]\d{1,2}[/.]\d{4}\b)"
)
ROW_MONEY = re.compile(r"(?<!\w)-?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}(?!\w)")


def pixel_words(tsv, image):
    """Read shared Tesseract TSV output in image pixel coordinates."""
    try:
        words = parse_tesseract_tsv(tsv, 1.0, 1, (image.shape[1], image.shape[0]))
    except ProviderError:
        raise ValueError("EXTRACTION_ERROR") from None
    return [(int(w.x0), int(w.y0), int(w.x1), int(w.y1), w.conf, w.text) for w in words]


def ocr(a):
    binary = _resolve_tesseract(environ)
    if not binary:
        raise ValueError("EXTRACTION_ERROR")
    img = a.copy()
    band = np.median(img, axis=1) < 190
    runs = np.flatnonzero(np.diff(np.r_[0, band.astype(np.int8), 0])).reshape(-1, 2)
    for top, bottom in runs:
        dark = np.median(img[top:bottom], axis=0) < 190
        region = img[top:bottom, dark].astype(np.float32)
        if not region.size:
            continue
        ground = np.median(region)
        strength = (region - ground) / max(np.percentile(region, 99.5) - ground, 1)
        img[top:bottom, dark] = (255 * (1 - np.clip(strength, 0, 1))).astype(np.uint8)
    command = [binary, "stdin", "stdout", "-l", "eng", "--psm", "6", "--dpi", "300"]
    try:
        out = subprocess.run(
            [*command, "tsv"],
            input=cv2.imencode(".png", img)[1].tobytes(),
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            check=True,
            timeout=30,
        ).stdout.decode("utf-8", "replace")
    except (OSError, subprocess.SubprocessError):
        raise ValueError("EXTRACTION_ERROR") from None
    words = [w for w in pixel_words(out, img) if re.search(r"[A-Za-z0-9]", w[5])]
    return words, img


def group(words):
    lines = []
    for word in sorted(words, key=lambda w: w[1] + w[3]):
        mid = (word[1] + word[3]) / 2
        if lines and mid - lines[-1]["mid"] <= 20:
            lines[-1]["words"].append(word)
        else:
            lines.append(dict(mid=mid, words=[word]))
    for line in lines:
        line["words"].sort()
        line["text"] = " ".join(w[5] for w in line["words"])
        line["top"] = min(w[1] for w in line["words"])
        line["bottom"] = max(w[3] for w in line["words"])
    return lines


def header(line):
    phrases = []
    for word in line["words"]:
        if phrases and word[0] - phrases[-1][1] < 24:
            phrases[-1] = [phrases[-1][0], word[2], phrases[-1][2] + " " + word[5]]
        else:
            phrases.append([word[0], word[2], word[5]])
    roles = [ROLES.get(p[2].lower().strip("|[]: ")) for p in phrases]
    if None in roles:
        return None
    money = [r for r in roles if r != "text"]
    if len(set(money)) != len(money) or frozenset(money) not in SHAPES:
        return None
    return [(r, p[0]) for r, p in zip(roles, phrases)]


def recover_header(lines, img):
    """Re-OCR the band above the first dated amount row when full-page OCR misses it."""
    rows = [
        line
        for line in lines
        if ROW_DATE.search(line["text"])
        and (ROW_MONEY.search(line["text"]) or "FAILED" in line["text"].upper())
        and not re.search(r"\b(?:opening|closing)\s+balance\b", line["text"], re.I)
    ]
    if not rows:
        return None
    first = min(rows, key=lambda line: line["top"])
    height = first["bottom"] - first["top"]
    bottom = max(1, first["top"] - max(8, height // 2))
    top = max(0, first["top"] - max(120, 5 * height))
    if bottom <= top:
        return None

    binary = _resolve_tesseract(environ)
    if not binary:
        raise ValueError("EXTRACTION_ERROR")
    crop = img[top:bottom, 100:2370]
    try:
        output = subprocess.run(
            [
                binary,
                "stdin",
                "stdout",
                "-l",
                "eng",
                "--psm",
                "6",
                "--dpi",
                "300",
                "tsv",
            ],
            input=cv2.imencode(".png", crop)[1].tobytes(),
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            check=True,
            timeout=10,
        ).stdout.decode("utf-8", "replace")
    except (OSError, subprocess.SubprocessError):
        raise ValueError("EXTRACTION_ERROR") from None

    words = [
        (x0 + 100, y0 + top, x1 + 100, y1 + top, confidence, text)
        for x0, y0, x1, y1, confidence, text in pixel_words(output, crop)
        if re.search(r"[A-Za-z0-9]", text)
    ]
    if not words:
        return None
    recovered = {
        "words": sorted(words),
        "text": " ".join(word[5] for word in sorted(words)),
        "top": min(word[1] for word in words),
        "bottom": max(word[3] for word in words),
    }
    recovered["mid"] = (recovered["top"] + recovered["bottom"]) / 2
    return recovered


def covered(img, lines, top, bottom):
    ink = (img[top:bottom, 100:2370] < 165).sum(axis=1) > 3
    edges = np.flatnonzero(np.diff(np.r_[0, ink.astype(np.int8), 0]))
    return all(
        any(ln["top"] < top + end and ln["bottom"] > top + start for ln in lines)
        for start, end in edges.reshape(-1, 2)
        if end - start >= 10
    )


def labelled(lines, name, page):
    hits = [
        line["words"][i + 2]
        for line in lines
        for i in range(len(line["words"]) - 2)
        if (line["words"][i][5].lower(), line["words"][i + 1][5].lower())
        == (name, "balance")
    ]
    if len(hits) != 1:
        raise ValueError("ANCHOR_LABELS")
    x, y, r, b, q, raw = hits[0]
    box = [x - 8, y - 8, r + 8, b + 8]
    return dict(page=page, role=name, box=box, raw=raw, quality=round(q, 4))


def cell(page, role, box, words):
    raw = " ".join(w[5] for w in words)
    quality = round(min((w[4] for w in words), default=1.0), 4)
    return dict(page=page, role=role, box=box, raw=raw, quality=quality)


def split_signed(source):
    raw = "" if source["raw"] == "FAILED" else source["raw"]
    negative = raw.startswith("-")
    empty = dict(source, raw="", quality=1.0)
    debit = dict(source, raw=raw[1:], sign="-") if negative else empty
    credit = source if raw and not negative else empty
    return (
        dict(debit, role="debit", signed=True),
        dict(credit, raw=credit["raw"], role="credit", signed=True),
    )


def parse_date(raw):
    for pattern in DATES:
        try:
            return datetime.strptime(raw, pattern).date().isoformat()
        except ValueError:
            continue
    raise ValueError("ROW_CONTENT")


def tight_crop(region):
    rect = bounds(ink(region))
    if not rect:
        raise ValueError("RETRY_UNREADABLE")
    x, y, right, bottom = rect
    return region[
        max(0, y - 5) : min(region.shape[0], bottom + 5),
        max(0, x - 8) : min(region.shape[1], right + 8),
    ]


def read_crop_view(image, role, binary, deadline):
    command = [binary, "stdin", "stdout", "-l", "eng", "--psm", "7"]
    if role != "date":
        command += ["-c", "tessedit_char_whitelist=0123456789,.-"]
    timeout = min(2, deadline - monotonic()) if deadline is not None else 2
    if timeout <= 0:
        raise ValueError("RETRY_LIMIT")
    try:
        output = subprocess.run(
            [*command, "tsv"],
            input=cv2.imencode(".png", image)[1].tobytes(),
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            check=True,
            timeout=timeout,
        ).stdout.decode("utf-8", "replace")
    except (OSError, subprocess.SubprocessError):
        raise ValueError("EXTRACTION_ERROR") from None
    words = [
        (x0, text, confidence)
        for x0, _, _, _, confidence, text in pixel_words(output, image)
    ]
    words.sort()
    raw = " ".join(word for _, word, _ in words).strip()
    confidence = min((value for _, _, value in words), default=0.0)
    if confidence < 0.8:
        return None
    try:
        if role == "date":
            canonical = parse_date(raw)
        elif MONEY.fullmatch(raw):
            canonical = Decimal(raw.removeprefix("Rs. ").replace(",", ""))
        else:
            return None
    except (ValueError, InvalidOperation):
        return None
    return raw, confidence, canonical


def visual_choice(region, readings, deadline):
    """Check OCR candidates against printed glyphs without using balances."""
    candidates = {raw: confidence for raw, confidence, _ in readings if raw}
    pixels = ink(region)
    ranked = []
    try:
        for raw, confidence in candidates.items():
            best = -1.0
            for half_size in range(50, 77):
                if deadline is not None and monotonic() >= deadline:
                    raise ValueError("RETRY_LIMIT")
                best = max(best, score(pixels, glyph(raw, half_size / 2)))
            ranked.append((best, raw, confidence))
    except OSError:
        raise ValueError("RETRY_UNREADABLE") from None
    ranked.sort(reverse=True)
    if not ranked or ranked[0][0] < 0.90:
        raise ValueError("RETRY_UNREADABLE")
    if len(ranked) > 1 and ranked[0][0] - ranked[1][0] < 0.08:
        raise ValueError("RETRY_UNREADABLE")
    best, raw, confidence = ranked[0]
    return (
        raw,
        min(best, confidence),
        dict(
            provider="tesseract-glyph-confirmation-v1",
            glyph_score=round(best, 4),
            candidates=[dict(raw=r, glyph_score=round(s, 4)) for s, r, _ in ranked],
        ),
    )


def recognize_cell(region, role, *, deadline=None):
    """Require crop consensus or a strong, unique printed-glyph match."""
    binary = _resolve_tesseract(environ)
    if not binary:
        raise ValueError("EXTRACTION_ERROR")
    original = region
    region = tight_crop(region)
    readings = []
    views = (
        [(1, False), (1, True), (2, True), (3, True)]
        if role != "date"
        else [(1, False), (2, False), (3, False)]
    )
    for scale, threshold in views:
        image = (
            cv2.resize(region, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
            if scale > 1
            else region
        )
        if threshold:
            image = cv2.threshold(image, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
        reading = read_crop_view(image, role, binary, deadline)
        if reading:
            readings.append(reading)
    if len(readings) == len(views) and len({item[2] for item in readings}) == 1:
        return (
            readings[0][0],
            min(item[1] for item in readings),
            dict(provider="tesseract-crop-consensus-v1"),
        )
    if role == "date":
        raise ValueError("RETRY_UNREADABLE")
    full = []
    for scale in (1, 2, 3):
        image = cv2.resize(
            original, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC
        )
        image = cv2.threshold(image, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
        reading = read_crop_view(image, role, binary, deadline)
        if reading:
            full.append(reading)
    if len(full) != 3 or len({item[2] for item in full}) != 1:
        raise ValueError("RETRY_UNREADABLE")
    raw, quality, evidence = visual_choice(original, readings + full, deadline)
    if Decimal(raw.removeprefix("Rs. ").replace(",", "")) != full[0][2]:
        raise ValueError("RETRY_UNREADABLE")
    return raw, quality, evidence


def row(page, line, columns, shape):
    top, bottom = line["top"] - 10, line["bottom"] + 10
    starts = [x - 30 for _, x in columns]
    ends = starts[1:] + [2400]
    if any(not starts[0] <= w[0] < ends[-1] for w in line["words"]):
        raise ValueError("ROW_CONTENT")
    cells = {}
    for (role, x), left, right in zip(columns, starts, ends):
        words = [w for w in line["words"] if left <= w[0] < right]
        if role != "text" and words:
            if abs(words[0][0] - x) > 40 or any(w[2] > right + 12 for w in words):
                raise ValueError("COLUMN_ROLES")
        cells[role] = cell(page, role, [left, top, right, bottom], words)
    date = cells["date"]
    try:
        date["iso"] = parse_date(date["raw"])
    except ValueError:
        # Keep the column geometry for the bounded date reread.
        date["iso"] = None
    if "signed" in cells:
        cells["debit"], cells["credit"] = split_signed(cells.pop("signed"))
    if shape == 2:
        side = cells["direction"]
        side["raw"] = SIDES.get(side["raw"].upper(), side["raw"])
    names = ("debit", "credit") if shape == 1 else ("direction", "amount")
    out = [date, cells[names[0]], cells[names[1]], cells["balance"]]
    failed = [w[4] for w in line["words"] if w[5] == "FAILED"]
    if failed:
        out[2]["failed_marker"] = round(min(failed), 4)
    return out


def table_page(a, page, count, expected):
    words, img = ocr(a)
    lines = group(words)
    # A positively read footer can reject a swapped page before header detection.
    footer = " ".join(
        line["text"] for line in lines if line["top"] >= img.shape[0] * 0.85
    )
    numbers = re.findall(r"\bPage (\d+)(?: of (\d+))?\b", footer)
    if numbers and (
        len(numbers) != 1
        or numbers[0][0] != str(page)
        or numbers[0][1] not in ("", str(count))
    ):
        raise ValueError("PAGE_ORDER")
    found = [(i, header(ln)) for i, ln in enumerate(lines)]
    found = [(i, h) for i, h in found if h]
    if not found:
        rescued = recover_header(lines, img)
        if rescued:
            lines.append(rescued)
            lines.sort(key=lambda line: line["mid"])
            found = [(i, header(line)) for i, line in enumerate(lines)]
            found = [(i, h) for i, h in found if h]
    if len(found) != 1:
        raise ValueError("COLUMN_ROLES")
    index, columns = found[0]
    roles = frozenset(r for r, _ in columns if r != "text")
    if expected not in (None, roles):
        raise ValueError("COLUMN_ROLES")
    above, below = lines[:index], lines[index + 1 :]
    if not any("INR" in (w[5] for w in ln["words"]) for ln in above):
        raise ValueError("ANCHOR_LABELS")
    marker = "end of statement" if page == count else "continued"
    ends = [i for i, ln in enumerate(below) if ln["text"].lower().startswith(marker)]
    if len(ends) != 1:
        raise ValueError("MISSING_END" if page == count else "INCOMPLETE_PAGE")
    body, footer = below[: ends[0]], below[ends[0] :]
    numbers = re.findall(r"Page (\d) of (\d)", " ".join(ln["text"] for ln in footer))
    if numbers != [(str(page), str(count))]:
        raise ValueError("PAGE_ORDER")
    if not body:
        raise ValueError("NO_ROWS")
    gaps = np.diff([ln["mid"] for ln in body])
    if len(gaps) and gaps.max() > 1.5 * gaps.min():
        raise ValueError("ROW_GEOMETRY")
    if not covered(img, body, lines[index]["bottom"] + 20, footer[0]["top"] - 6):
        raise ValueError("ROW_CONTENT")
    shape = SHAPES[roles]
    cells = []
    if page == 1:
        cells += [labelled(above, "opening", page), labelled(above, "closing", page)]
    for line in body:
        cells += row(page, line, columns, shape)
    return shape, cells, roles
