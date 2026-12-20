"""Repair OCR separators only when the printed table establishes the convention."""
from __future__ import annotations

import re
from collections import Counter, defaultdict
from dataclasses import replace

from openbooks.statements.pdf_words import _EU, _MONEY, Word, _date_spans, _lines
from openbooks.statements.table_header import _near, find_header


_OCR_COMMA_DECIMAL = re.compile(r"\d{1,3},\d{2}")
_GROUPED = re.compile(r"[1-9]\d{0,2}(?:,\d{3})+\.\d{2}")
_PLAIN = re.compile(r"\d+\.\d{2}")
_DOTTED_GROUPS = re.compile(r"[1-9]\d{0,2}(?:\.\d{3})+\.\d{2}")
OCR_MIN_MONEY_CONF = 0.30


def _repair_scan_decimal_commas(words: list[Word], previous: list[Word] | None = None) -> list[Word]:
    """Preserve the original token and never use a computed balance to choose a reading."""
    lines = _lines(words)
    heading = find_header(lines)
    if heading is not None:
        i, (mode, cols) = heading
    else:
        # A continuation page may lose a header. Borrow geometry only, never numeric evidence.
        if not previous or not words or not any(_DOTTED_GROUPS.fullmatch(w.text) for w in words):
            return words
        first, prior = words[0], previous[0]
        if (first.page, first.pw, first.ph) != (prior.page + 1, prior.pw, prior.ph):
            return words
        prior_header = find_header(_lines(previous))
        if not prior_header:
            return words
        i, (mode, cols) = -1, prior_header[1]
    amounts = ("debit", "credit") if mode == "split" else ("amount",)
    roles = (*amounts, "balance")
    spacing = {r: min(abs(cols[r].cx - cols[other].cx) for other in roles if r != other) for r in roles}
    grouped: dict[str, list[Word]] = defaultdict(list)
    misplaced: list[tuple[Word, str]] = []
    examples: Counter[str] = Counter()
    candidates: list[tuple[Word, str]] = []
    for line in lines[i + 1:]:
        if not _date_spans(line):
            continue
        if any(_EU.fullmatch(w.text) for w in line):
            return words
        money = [w for w in line if _MONEY.fullmatch(w.text)]
        dotted = [_near(w, cols, roles) for w in money]
        suspect = [w for w in line if _DOTTED_GROUPS.fullmatch(w.text)]
        if len(money) + len(suspect) == 2 and money and all(
            _PLAIN.fullmatch(w.text) or _GROUPED.fullmatch(w.text) for w in money
        ):
            cells = list(zip(money, dotted)) + [(w, _near(w, cols, roles)) for w in suspect]
            if sum(role == "balance" for _, role in cells) == 1 and all(
                w.conf is not None and OCR_MIN_MONEY_CONF <= w.conf <= 1
                and abs(w.cx - cols[role].cx) < spacing[role] / 2 for w, role in cells
            ):
                for word, role in cells:
                    if word in suspect:
                        misplaced.append((word, role))
                    elif not suspect and _GROUPED.fullmatch(word.text):
                        grouped[role].append(word)
        if suspect or heading is None:
            continue
        if dotted.count("balance") != 1:
            continue
        present = [r for r in dotted if r in amounts]
        if present:
            if len(present) == 1:
                examples.update(present)
            continue
        matches = [(w, r) for w in line if _OCR_COMMA_DECIMAL.fullmatch(w.text)
                   for r in amounts if abs(w.cx - cols[r].cx) < spacing[r] / 3]
        if len(matches) == 1:
            candidates.extend(matches)
    repaired = {w: replace(w, text=w.text.replace(",", "."), orig=w.orig or w.text)
                for w, role in candidates if examples[role] >= 2}
    for word, role in misplaced:
        aligned = sum(min(abs(w.x1 - word.x1), abs(w.cx - word.cx)) <= min(w.h, word.h)
                      for w in grouped[role])
        if aligned >= 2:
            text = word.text[:-3].replace(".", ",") + word.text[-3:]
            repaired[word] = replace(word, text=text, orig=word.orig or word.text)
    return [repaired.get(w, w) for w in words] if repaired else words
