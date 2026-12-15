import pytest

from openbooks.statements import table_header
from openbooks.statements.pdf_words import Word

SPLIT = {
    "hindi": ["तारीख", "विवरण", "नामे", "जमा", "शेष"],
    "bengali": ["তারিখ", "বিবরণ", "ডেবিট", "জমা", "ব্যালেন্স"],
}
SPLIT_ROLES = {"date": 0, "desc": 1, "debit": 2, "credit": 3, "balance": 4}
SINGLE = {
    "hindi": ["तारीख", "विवरण", "राशि", "शेष"],
    "bengali": ["তারিখ", "বিবরণ", "পরিমাণ", "জের"],
}
SINGLE_ROLES = {"date": 0, "desc": 1, "amount": 2, "balance": 3}
DATE_DEBIT = {"hindi": ["तारीख", "नामे"], "bengali": ["তারিখ", "ডেবিট"]}
PROSE = {
    "hindi": "यह एक सामान्य वाक्य है",
    "bengali": "এটি একটি সাধারণ বাক্য",
}


def _line(texts, y=0.0):
    return [Word(t, 100.0 * i, y, 100.0 * i + 80.0, y + 10.0, 1) for i, t in enumerate(texts)]


def _roles(cols, words, roles):
    return {role: cols[role] for role in roles}, {role: words[i] for role, i in roles.items()}


@pytest.mark.parametrize("lang", SPLIT)
def test_split_header_maps_each_role_to_its_word(lang):
    words = _line(SPLIT[lang])
    mode, cols = table_header._header_cols(words)
    assert mode == "split"
    got, want = _roles(cols, words, SPLIT_ROLES)
    assert got == want


@pytest.mark.parametrize("lang", SINGLE)
def test_single_amount_header_resolves_to_single_mode(lang):
    words = _line(SINGLE[lang])
    mode, cols = table_header._header_cols(words)
    assert mode == "single"
    got, want = _roles(cols, words, SINGLE_ROLES)
    assert got == want


@pytest.mark.parametrize("lang", SPLIT)
def test_split_header_with_money_token_is_not_a_header(lang):
    assert table_header._header_cols(_line(SPLIT[lang] + ["1,000.00"])) is None


@pytest.mark.parametrize("lang", SINGLE)
def test_single_header_with_money_token_is_not_a_header(lang):
    assert table_header._header_cols(_line(SINGLE[lang] + ["1,000.00"])) is None


@pytest.mark.parametrize("lang", DATE_DEBIT)
def test_date_and_debit_alone_is_not_a_header(lang):
    assert table_header._header_cols(_line(DATE_DEBIT[lang])) is None


@pytest.mark.parametrize("lang", PROSE)
def test_ordinary_prose_is_not_a_header(lang):
    assert table_header._header_cols(_line(PROSE[lang].split())) is None


def test_latin_split_header_still_resolves():
    words = _line(["Date", "Narration", "Debit", "Credit", "Balance"])
    mode, cols = table_header._header_cols(words)
    assert mode == "split"
    assert cols == {"date": words[0], "desc": words[1], "debit": words[2], "credit": words[3], "balance": words[4]}


def test_latin_value_date_picks_the_transaction_date_column():
    words = _line(["Value", "Date", "Date", "Narration", "Debit", "Credit", "Balance"])
    mode, cols = table_header._header_cols(words)
    assert mode == "split"
    assert cols["date"] is words[2]


@pytest.mark.parametrize(("texts", "mode", "index"), [
    (SPLIT["hindi"], "split", 1),
    (SINGLE["bengali"], "single", 2),
])
def test_find_header_returns_index_of_header_not_on_first_line(texts, mode, index):
    lines = [_line(PROSE["bengali"].split(), y=20.0 * k) for k in range(index)]
    lines.append(_line(texts, y=20.0 * index))
    found = table_header.find_header(lines)
    assert found is not None
    assert found[0] == index
    assert found[1][0] == mode
