"""Read the two image-only Agami grid formats. No filename or truth input."""

import cv2
import numpy as np

from .lattice import minor
from .printed import glyph, read, score


def align(a):
    if a.shape != (3508, 2481):
        raise ValueError("UNKNOWN_LAYOUT")
    # Estimate rotation from long printed rules, without using OCR content.
    small = cv2.resize(a, (1240, 1754), interpolation=cv2.INTER_AREA)
    lines = cv2.createLineSegmentDetector().detect(small)[0]
    if lines is None:
        raise ValueError("NO_GRID")
    x, y, u, v = lines.reshape(-1, 4).T
    long = np.abs(x - u) > 150
    if not long.any():
        raise ValueError("NO_GRID")
    slope = float(np.median((v - y)[long] / (u - x)[long]))
    if abs(slope) > 0.05:
        raise ValueError("EXCESS_SKEW")
    vertical = np.abs(v - y) > 100
    shear = (
        float(np.median((u - x)[vertical] / (v - y)[vertical]))
        if vertical.any()
        else 0.0
    )
    if abs(shear) > 0.05:
        raise ValueError("EXCESS_SKEW")
    if abs(slope) < 0.00035:
        slope = 0.0
    if abs(shear) < 0.00035:
        shear = 0.0
    mat = np.array([[1.0, -shear, shear * 1754], [-slope, 1.0, slope * 1240.5]])
    return (
        cv2.warpAffine(a, mat, (2481, 3508), borderValue=255) if slope or shear else a
    ), mat.tolist()


def label(a, text, sz=29.17, bold=True):
    return score(255 - a, glyph(text, sz, bold))


def detect_columns(a, y, layout):
    """Validate semantic headers in known column bands and retain their fixed spans."""
    head = a[y - 124 + 6 : y - 9]
    if layout == 1:
        specs = (("Debit",), ("Credit",), ("Balance",))
        bands = ((1570, 1820), (1840, 2080), (2120, 2360))
        spans = {
            "debit": (1569, 1827),
            "credit": (1840, 2094),
            "balance": (2109, 2367),
        }
        size = 27.5
    else:
        specs = (("Cr/Dr",), ("Amount",), ("Balance",))
        bands = ((1806, 1904), (1913, 2128), (2140, 2360))
        spans = {
            "direction": (1808, 1903),
            "amount": (1915, 2127),
            "balance": (2140, 2367),
        }
        size = 29.17
    for phrases, (left, right) in zip(specs, bands):
        confidence = max(
            score(head[:, left:right], glyph(phrase, size, True))
            if layout == 1
            else label(head[:, left:right], phrase, size, True)
            for phrase in phrases
        )
        if confidence < 0.52:
            raise ValueError("COLUMN_ROLES")
    return spans


def grid(a, first, layout):
    m = a[:, 130:2350].reshape(3508, 20, 111).mean(2)
    contrast = (np.roll(m, 5, axis=0) + np.roll(m, -5, axis=0)) / 2 - m
    v = np.median(contrast, axis=1)
    v[np.percentile(contrast, 15, axis=1) < 13] = 0
    if first:
        layout = 1 if label(a[1540:1680, 1020:1180], "INR", 33.33, False) > 0.68 else 2
        y = 2149 if layout == 1 else 1891
    else:
        y = 275
    columns = detect_columns(a, y, layout)
    if first:
        offset = 1791 if layout == 1 else 1566
        if (
            min(
                label(a[offset + 6 : offset + 67, 270:680], "Opening Balance", 33.33),
                label(a[offset + 81 : offset + 143, 270:680], "Closing Balance", 33.33),
                label(a[offset - 219 : offset - 155, 1020:1180], "INR", 33.33, False),
            )
            < 0.65
        ):
            raise ValueError("ANCHOR_LABELS")
    rules = [y]
    while y < 3360:
        # Skip text within a cell. Only full-width rules qualify.
        options = [
            i
            for i in range(y + 65, min(y + 160, 3370))
            if (layout != 1 or min(abs(i - y - j) for j in (92, 125, 158)) <= 4)
            and v[i] > 24
            and v[i] == max(v[i - 10 : i + 11])
        ]
        if not options:
            break
        y = options[0]
        rules.append(y)
    if len(rules) < 2:
        raise ValueError("NO_ROWS")
    return layout, rules, columns


def number(raw):
    return minor(raw.removeprefix("Rs. ").replace(",", ""))


def page_data(a, page, layout):
    layout, rules, columns = grid(a, page == 1, layout)
    rs = layout == 1
    kind = "rs" if rs else "num"
    sz = 27.5 if rs else 29.17
    cells = []

    def cell(role, x, y, r, b, mode=kind, size=sz):
        raw, q = read(a[y:b, x:r], size, mode)
        cells.append(
            dict(page=page, role=role, box=[x, y, r, b], raw=raw, quality=round(q, 4))
        )
        return raw

    if page == 1:
        top = 1791 if rs else 1566
        for i, s in enumerate(("opening", "closing")):
            y = top + 75 * i
            cell(s, 1027, y + 7, 1530, y + 67, kind, 33.33)
    for y, b in zip(rules, rules[1:]):
        end = y + 49 if rs else b - 7
        if rs:
            cell("date", 114, y + 7, 264, end, "date")
            for role in ("debit", "credit", "balance"):
                left, right = columns[role]
                cell(role, left, y + 7, right, end)
        else:
            cell("date", 610, y + 7, 765, end, "date")
            direction = a[y + 6 : b - 6, 1808:1903]
            scores = sorted((label(direction, s, sz, False), s) for s in ("DR", "CR"))
            cells.append(
                dict(
                    page=page,
                    role="direction",
                    box=[1808, y + 6, 1903, b - 6],
                    raw=scores[1][1],
                    quality=round(scores[1][0], 4),
                )
            )
            cell("amount", 1915, y + 7, 2127, end)
            cell("balance", 2140, y + 7, 2367, end)
        if not cells[-2]["raw"] and (not rs or not cells[-3]["raw"]):
            start, stop = (714, 1420) if rs else (1208, 1795)
            cells[-2]["failed_marker"] = round(
                label(a[y + 5 : b - 5, start:stop], "FAILED", sz, False), 4
            )
    if any(not 70 <= b - y <= 160 for y, b in zip(rules, rules[1:])):
        raise ValueError("ROW_GEOMETRY")
    footer = a[-155:-70, 2335:2370]
    page_scores = [label(footer, str(n), 33, False) for n in range(1, 10)]
    page_score = min(
        page_scores[page - 1], label(a[-180:, 2150:], f"Page {page}", 33, False)
    )
    end_score = label(
        a[rules[-1] + 5 : 3400, 100:1600], "END OF STATEMENT", 29.17, False
    )
    cells[-1].update(
        page_score=round(page_score, 4),
        page_match=page_scores.index(max(page_scores)) + 1,
        end_score=round(end_score, 4),
        bottom=rules[-1],
    )
    return layout, cells, rules


def render(doc, i):
    page = doc[i]
    if page.get_size() != (2481.0, 3508.0):
        raise ValueError("UNKNOWN_LAYOUT")
    return align(np.asarray(page.render(scale=1, grayscale=True).to_pil()))
