import numpy as np

from openbooks.perception import scan


def header_page(monkeypatch, layout, headings):
    image = np.full((3508, 2481), 255, dtype=np.uint8)
    y = 2149 if layout == 1 else 1891
    top = y - 124 + 6
    phrases = {
        "Date": 1,
        "Debit": 2,
        "Credit": 3,
        "Balance": 4,
        "Cr/Dr": 5,
        "Amount": 6,
        "Posting date": 7,
        "Transaction date": 8,
        "Value date": 9,
        "Withdrawal": 10,
        "Paid out": 11,
        "Outflow": 12,
        "Deposit": 13,
        "Paid in": 14,
        "Inflow": 15,
        "Movement": 16,
        "Signed amount": 17,
        "Transaction amount": 18,
        "Available balance": 19,
        "Direction": 20,
        "Side": 21,
        "Type": 22,
    }

    def fake_glyph(phrase, _size, _bold):
        seed = phrases[phrase]
        rng = np.random.default_rng(seed)
        return rng.integers(0, 256, size=(9, 11 + seed % 3), dtype=np.uint8)

    monkeypatch.setattr(scan, "glyph", fake_glyph)
    for role, x in headings:
        phrase = {
            "date": "Date",
            "debit": "Debit",
            "credit": "Credit",
            "balance": "Balance",
            "direction": "Cr/Dr",
            "amount": "Amount",
        }[role]
        target = fake_glyph(phrase, 27.5 if layout == 1 else 29.17, True)
        image[top : top + target.shape[0], x : x + target.shape[1]] = (
            target if layout == 1 else 255 - target
        )
    return image, y


def test_detect_columns_maps_layout_one_roles_to_exact_midpoint_spans(monkeypatch):
    page, y = header_page(
        monkeypatch, 1, [("debit", 1575), ("credit", 1850), ("balance", 2128)]
    )

    assert scan.detect_columns(page, y, 1) == {
        "debit": (1569, 1827),
        "credit": (1840, 2094),
        "balance": (2109, 2367),
    }


def test_detect_columns_maps_layout_two_roles_to_exact_midpoint_spans(monkeypatch):
    page, y = header_page(
        monkeypatch,
        2,
        [("direction", 1810), ("amount", 1918), ("balance", 2145)],
    )

    assert scan.detect_columns(page, y, 2) == {
        "direction": (1808, 1903),
        "amount": (1915, 2127),
        "balance": (2140, 2367),
    }
