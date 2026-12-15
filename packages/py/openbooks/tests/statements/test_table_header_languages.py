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

BALANCES = {
    "hindi": ("प्रारंभिक शेष", "अंतिम शेष"),
    "bengali": ("প্রারম্ভিক জের", "সমাপনী জের"),
}


@pytest.mark.parametrize("lang", SPLIT)
@pytest.mark.parametrize("reverse", [False, True])
@pytest.mark.parametrize("bad", [False, True])
def test_localized_statement_through_financial_gates(lang, reverse, bad):
    from openbooks.core import Params
    from openbooks.core.errors import Refusal
    from openbooks.core.gates import require_balance, run_gate
    from openbooks.core.registry import default_registry
    from openbooks.statements.pdf_front import extract_statement

    opening, closing = BALANCES[lang]
    lines = [opening.split() + ["1000.00"], SPLIT[lang].copy(),
             ["15/01/2026", "Rent", "100.00", "", "900.00"],
             ["16/01/2026", "Return", "", "50.00", "950.00"],
             closing.split() + ["951.00" if bad else "950.00"]]
    if reverse:
        for line in lines[1:4]:
            line[2], line[3] = line[3], line[2]
    page = [word for i, line in enumerate(lines) for word in _line(line, i * 24) if word.text]
    data, _, _, _ = extract_statement([page], Params(currency="INR", date_order="dmy"), "text")
    assert [(t["direction"], t["amount"]["amount"]) for t in data["transactions"]] == [
        ("debit", "100.00"), ("credit", "50.00")]
    assertions = run_gate(data, default_registry().gates({"statement"}))
    if bad:
        with pytest.raises(Refusal) as exc:
            require_balance(data, assertions)
        assert exc.value.code == "BALANCE_MISMATCH"
    else:
        assert require_balance(data, assertions) == "independent"


@pytest.mark.parametrize("lang", SPLIT)
def test_localized_balance_label_in_dated_row_does_not_hide_transaction(lang):
    from openbooks.statements.pdf_front import _statement_lines

    _, closing = BALANCES[lang]
    line = _line(closing.split() + ["16/01/2026", "50.00"])
    assert len(list(_statement_lines([line], "dmy"))) == 1


@pytest.mark.parametrize("lang", SPLIT)
def test_conflicting_localized_closing_balances_refuse(lang):
    from openbooks.core import Params
    from openbooks.core.errors import Refusal
    from openbooks.statements.pdf_front import extract_statement

    _, closing = BALANCES[lang]
    lines = [_line(closing.split() + ["950.00"], 0), _line(closing.split() + ["951.00"], 24)]
    with pytest.raises(Refusal, match="more than one closing balance") as exc:
        extract_statement([lines[0] + lines[1]], Params(currency="INR"), "text")
    assert exc.value.code == "PARSE_ERROR"
