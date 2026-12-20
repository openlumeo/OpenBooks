"""Edge cases for the helpers extracted from pdf_front, pdf_backend, parsers and cli. Each test documents what the helper does today."""
import math
from dataclasses import replace
from decimal import Decimal

import pytest

from openbooks.core import Params
from openbooks.core.errors import Refusal
from openbooks.statements import parsers, pdf_backend, pdf_front, scan_decimals, table_header
from openbooks.statements.pdf_words import Word, _date_spans, _lines

P = Params(currency="INR")


def w(text, x0, y, x1=None, h=10, page=1):
    return Word(text, x0, y, x0 + 40 if x1 is None else x1, y + h, page)


def header_line(y=0):
    """Date | Description | Debit | Credit | Balance, the split-column layout the OCR repair reads."""
    return [w("Date", 0, y), w("Description", 100, y, 160), w("Debit", 300, y, 340), w("Credit", 400, y, 440),
            w("Balance", 500, y, 550)]


def txn_line(y, debit=None, balance="100.00", date="01/01/2024", credit=None):
    line = [w(date, 0, y, 70), w("Coffee", 100, y, 160)]
    if debit is not None:
        line.append(w(debit, 300, y, 340))
    if credit is not None:
        line.append(w(credit, 400, y, 440))
    line.append(w(balance, 500, y, 550))
    return line


def test_lines_of_nothing_is_nothing():
    assert _lines([]) == []


def test_words_on_one_baseline_share_a_line_and_are_sorted_left_to_right():
    line = _lines([w("b", 100, 0), w("a", 0, 1), w("c", 0, 50)])
    assert [[x.text for x in ln] for ln in line] == [["a", "b"], ["c"]]


def test_date_spans_find_numeric_hyphen_and_spelled_dates_and_ignore_plain_text():
    words = [w("01-Jan-2024", 0, 0, 80), w("Coffee", 100, 0), w("5", 200, 0), w("March", 210, 0), w("2024", 260, 0)]
    assert _date_spans(words) == [(0, 1, "01-Jan-2024"), (2, 3, "5 March 2024")]


def test_date_spans_of_an_empty_line_is_empty():
    assert _date_spans([]) == []


def test_word_is_immutable_and_its_centre_is_the_midpoint():
    word = w("x", 10, 0, 30, h=20)
    assert (word.cx, word.cy, word.h) == (20, 10, 20)
    with pytest.raises(Exception):
        word.text = "y"


def test_word_height_is_never_below_one_point():
    assert Word("x", 0, 5, 1, 5, 1).h == 1.0


def test_a_split_debit_credit_header_is_recognised_with_its_columns():
    mode, cols = table_header._header_cols(header_line())
    assert mode == "split" and cols["debit"].text == "Debit" and cols["balance"].text == "Balance"


def test_a_single_amount_header_with_a_balance_is_recognised_as_single():
    mode, cols = table_header._header_cols([w("Date", 0, 0), w("Amount", 300, 0), w("Balance", 500, 0)])
    assert mode == "single" and "amount" in cols


def test_a_header_missing_a_balance_is_not_a_header():
    assert table_header._header_cols([w("Date", 0, 0), w("Debit", 300, 0), w("Credit", 400, 0)]) is None


def test_a_money_amount_on_the_line_disqualifies_it_as_a_header():
    assert table_header._header_cols(header_line() + [w("4.25", 320, 0)]) is None


def test_header_match_ignores_case_and_punctuation():
    mode, _ = table_header._header_cols([w("DATE:", 0, 0), w("DEBIT.", 300, 0), w("Credit", 400, 0), w("BALANCE", 500, 0)])
    assert mode == "split"


def test_find_header_returns_the_line_index_and_none_when_absent():
    assert table_header.find_header([txn_line(0), header_line(20)])[0] == 1
    assert table_header.find_header([txn_line(0)]) is None
    assert table_header.find_header([]) is None


def test_near_picks_the_closest_role_by_centre_or_right_edge():
    _, cols = table_header._header_cols(header_line())
    roles = ("debit", "credit", "balance")
    assert table_header._near(w("1.00", 300, 0, 340), cols, roles) == "debit"
    assert table_header._near(w("1.00", 480, 0, 552), cols, roles) == "balance"


def repaired_texts(words):
    return [x.text for x in scan_decimals._repair_scan_decimal_commas(words)]


def grouped_scan(*rows):
    words = header_line()
    for i, row in enumerate(rows, 1):
        words.extend(txn_line(i * 20, **row))
    return [replace(word, conf=0.95) for word in words]


def test_grouping_keeps_original_ocr_digits_boxes_and_confidence():
    words = grouped_scan(dict(credit="12,345.00", balance="20,000.00"),
                         dict(credit="10,000.00", balance="30,000.00"),
                         dict(credit="62.079.62", balance="92,079.62"),
                         dict(credit="10.00", balance="2.533.441.82"))
    fixed = scan_decimals._repair_scan_decimal_commas(words)
    for original, text in [("62.079.62", "62,079.62"), ("2.533.441.82", "2,533,441.82")]:
        i = next(i for i, w in enumerate(words) if w.text == original)
        assert fixed[i] == replace(words[i], text=text, orig=original)


@pytest.mark.parametrize("last", ["7.000.00", "7.000.01"])
def test_grouping_still_requires_exact_reconciliation(last):
    from openbooks.core.gates import require_balance, run_gate

    page = [w("Opening", 0, -20), w("Balance", 100, -20), w("10,000.00", 500, -20)]
    page += grouped_scan(dict(debit="1,000.00", balance="9,000.00"),
                         dict(debit="1,000.00", balance="8,000.00", date="02/01/2024"),
                         dict(debit="1,000.00", balance=last, date="03/01/2024"))
    page += [w("Closing", 0, 80), w("Balance", 100, 80), w("7,000.00", 500, 80)]
    fixed = scan_decimals._repair_scan_decimal_commas(page)
    data, _, _, _ = pdf_front.extract_statement([fixed], Params(currency="INR", date_order="dmy"), "ocr")
    assert len(data["transactions"]) == 3
    if last == "7.000.00":
        require_balance(data, run_gate(data))
    else:
        with pytest.raises(Refusal) as refusal:
            require_balance(data, run_gate(data))
        assert refusal.value.code == "BALANCE_MISMATCH"


@pytest.mark.parametrize("bad", ["12.34.56", "12.345.6", "1.23.456.78", "1.234,56", "-1.234.56"])
def test_nonstandard_groups_are_untouched(bad):
    words = grouped_scan(dict(debit="1.00", balance="1,200.00"), dict(debit="1.00", balance="1,199.00"),
                         dict(debit="1.00", balance=bad))
    assert scan_decimals._repair_scan_decimal_commas(words) == words


def test_grouping_requires_unambiguous_rows_and_same_column_evidence():
    example = dict(debit="1,200.00", balance="2,300.00")
    second = dict(debit="1,100.00", balance="1,200.00")
    target = dict(debit="1.00", balance="1.199.00")
    uncertain = grouped_scan(example, second, target)
    uncertain[-1] = replace(uncertain[-1], conf=0.1)
    shifted = grouped_scan(example, second, target)
    shifted[-2] = replace(shifted[-2], x0=100, x1=140)
    for words in (grouped_scan(example, target),
                  grouped_scan(example, second, dict(credit="1.199.00")),
                  grouped_scan(example, second, dict(**target, credit="1.00")),
                  grouped_scan(example, second, dict(debit="1.234,56"), target),
                  grouped_scan(example, second, dict(debit="1,,000.00", balance="1.199.00")),
                  shifted, uncertain):
        assert scan_decimals._repair_scan_decimal_commas(words) == words


def test_continuation_borrows_only_geometry_from_immediately_previous_scan():
    previous = grouped_scan(dict(debit="1,123.45"), dict(debit="2,345.00"))
    rows = grouped_scan(dict(debit="1,000.00"), dict(debit="2,000.00"),
                        dict(debit="1.234.56"))[len(header_line()):]
    rows = [replace(word, page=2) for word in rows]
    repair = scan_decimals._repair_scan_decimal_commas
    assert repair(rows, previous)[-2].text == "1,234.56"
    assert repair(rows, None) == rows
    assert repair(rows[-4:], previous) == rows[-4:]
    for changes in ({"page": 3}, {"pw": 900}, {"ph": 800}):
        changed = [replace(word, **changes) for word in rows]
        assert repair(changed, previous) == changed
    off_axis = rows[:-2] + [replace(rows[-2], x0=325, x1=365), rows[-1]]
    assert repair(off_axis, previous) == off_axis


def statement(*debits, ocr=None):
    """Header, then one row per (debit) amount with a dotted balance; `ocr` is an extra row with a comma amount."""
    rows = [txn_line(20 * (i + 1), debit=d, balance=f"{100 + i}.00") for i, d in enumerate(debits)]
    if ocr is not None:
        rows.append(txn_line(20 * (len(debits) + 1), debit=ocr, balance="999.00"))
    return [*header_line(), *[x for r in rows for x in r]]


def test_a_comma_amount_is_repaired_once_two_dotted_debits_prove_the_convention():
    words = statement("4.25", "7.50", ocr="4,25")
    assert repaired_texts(words)[-2] == "4.25"


def test_the_repair_keeps_the_original_text_on_the_repaired_word():
    words = scan_decimals._repair_scan_decimal_commas(statement("4.25", "7.50", ocr="4,25"))
    fixed = next(x for x in words if x.orig == "4,25")
    assert fixed.text == "4.25"


def test_one_dotted_example_is_not_enough_to_repair_anything():
    words = statement("4.25", ocr="4,25")
    assert repaired_texts(words)[-2] == "4,25"


def test_a_thousands_comma_shape_is_not_repaired_because_it_is_not_a_decimal():
    words = statement("4.25", "7.50", ocr="1,234")
    assert repaired_texts(words)[-2] == "1,234"


def test_a_zero_comma_amount_is_repaired_like_any_other():
    assert repaired_texts(statement("4.25", "7.50", ocr="0,00"))[-2] == "0.00"


def test_a_negative_comma_amount_is_never_repaired():
    assert repaired_texts(statement("4.25", "7.50", ocr="-4,25"))[-2] == "-4,25"


def test_a_european_thousands_amount_anywhere_disables_the_repair_entirely():
    words = statement("4.25", "7.50", ocr="4,25") + txn_line(900, debit="1.234,56")
    assert repaired_texts(words) == [x.text for x in words]


def test_no_header_means_the_words_come_back_unchanged():
    words = [txn_line(0, debit="4,25")][0]
    assert scan_decimals._repair_scan_decimal_commas(words) == words


def test_empty_input_comes_back_empty():
    assert scan_decimals._repair_scan_decimal_commas([]) == []


def test_repair_is_done_by_the_same_objects_the_pdf_front_module_exposes():
    assert pdf_front._repair_scan_decimal_commas is scan_decimals._repair_scan_decimal_commas
    assert pdf_front._OCR_COMMA_DECIMAL is scan_decimals._OCR_COMMA_DECIMAL
    assert pdf_front.Word is Word and pdf_front.HEADER is table_header.HEADER


def test_description_words_and_fragments_join_in_reading_order():
    row = {"desc_words": [w("Card", 100, 20), w("payment", 160, 20)], "frags": [(5.0, "Ref 1")]}
    pdf_front._join_descriptions([row])
    assert row == {"desc": "Ref 1 Card payment"}


def test_a_row_with_no_words_gets_an_empty_description():
    row = {"desc_words": [], "frags": []}
    pdf_front._join_descriptions([row])
    assert row["desc"] == ""


def test_joining_nothing_is_a_no_op():
    rows: list = []
    pdf_front._join_descriptions(rows)
    assert rows == []


def test_rows_over_no_pages_yields_no_rows_and_no_model_use():
    assert pdf_front._rows([], None) == ([], [], [], False)


def test_rows_with_no_header_and_no_model_are_skipped_silently():
    assert pdf_front._rows([[txn_line(0, debit="4.25")]], None) == ([], [], [], False)


@pytest.mark.parametrize("angle,upright", [
    (0.0, True), (-0.0, True), (1e-9, True), (math.radians(2.0), True),
    (math.pi / 2, False), (math.pi, False), (-math.pi / 2, False), (math.radians(10), False),
])
def test_only_near_horizontal_characters_are_kept(angle, upright):
    assert pdf_backend._upright(angle) is upright


class FakeTextPage:
    def __init__(self, boxes):
        self.boxes = boxes

    def get_charbox(self, i, loose):
        assert loose is True
        return self.boxes[i]


def test_a_char_box_is_moved_to_the_page_origin_and_flipped_to_top_left():
    tp = FakeTextPage([(110.0, 40.0, 120.0, 50.0)])
    assert pdf_backend._char_extent(tp, 0, 100.0, 200.0) == (10.0, 150.0, 20.0, 160.0)


def test_a_char_box_can_sit_left_of_the_page_origin_and_stays_a_tuple_of_four():
    tp = FakeTextPage([(90.0, 0.0, 95.0, 10.0)])
    box = pdf_backend._char_extent(tp, 0, 100.0, 10.0)
    assert box == (-10.0, 0.0, -5.0, 10.0) and len(box) == 4


def test_mt_fields_of_empty_text_is_empty():
    assert parsers._mt_fields("") == []


def test_mt_fields_join_continuation_lines_and_drop_blank_and_dash_lines():
    text = ":86:first\n\n-\nsecond\n-}\n"
    assert parsers._mt_fields(text) == [("86", "first\nsecond", 1)]


def test_mt_fields_treat_cr_and_crlf_line_endings_alike():
    assert parsers._mt_fields(":20:A\r\n:25:X\r:62F:C") == [("20", "A", 1), ("25", "X", 2), ("62F", "C", 3)]


def test_text_before_the_first_tag_is_ignored():
    assert parsers._mt_fields("{1:F01BANK}\nno tag here\n:20:A") == [("20", "A", 3)]


def test_statements_need_a_20_tag_before_anything_else_counts():
    assert parsers._mt_statements(":61:xx\n:86:y") == []
    assert parsers._mt_statements("") == []


def test_a_balance_with_a_comma_decimal_and_iso_date_is_read_with_its_sign():
    value, date, currency = parsers._mt_bal("C240101INR1234,56", "x")
    assert (value, date, currency) == (Decimal("1234.56"), "2024-01-01", "INR")


def test_a_debit_balance_is_negative():
    assert parsers._mt_bal("D240101INR10,00", "x")[0] == Decimal("-10.00")


def test_a_dot_decimal_balance_is_refused_as_unreadable():
    with pytest.raises(Refusal, match="unreadable balance"):
        parsers._mt_bal("C240101INR1234.56", "x")


def test_a_thousands_separated_balance_is_refused_rather_than_guessed():
    with pytest.raises(Refusal, match="unreadable balance"):
        parsers._mt_bal("C240101INR1.234,56", "x")


def test_an_impossible_date_is_refused_with_its_location():
    with pytest.raises(Refusal, match="where: unreadable date '230229'"):
        parsers._mt_date("230229", "where")


def test_a_leap_day_in_a_leap_year_is_accepted():
    assert parsers._mt_date("240229", "x") == "2024-02-29"


MT = """:20:STMT001
:25:12345678/9876543
:28C:1/1
:60F:C260101INR1000,00
:61:2601050105C500,00NTRFNONREF//BANKREF1
:86:Salary January
:61:2601060106D200,50NTRFINV1001//BR2
:86:Rent
:62F:C260106INR1299,50
"""


def test_the_sample_statement_releases_two_transactions_with_their_references():
    data, ev = parsers.parse_mt940(MT, P)
    refs = [t["reference"] for t in data["transactions"]]
    assert refs == [None, "INV1001"] and [t["description"] for t in data["transactions"]] == ["Salary January", "Rent"]
    assert data["batches"][0]["closing"]["amount"] == "1299.50"


def test_an_empty_file_is_refused_for_having_no_transactions():
    with pytest.raises(Refusal, match="no :61: transactions"):
        parsers.parse_mt940("", P)


def test_a_statement_without_its_closing_balance_is_refused_with_its_number():
    text = MT.replace(":62F:C260106INR1299,50\n", "")
    with pytest.raises(Refusal, match="statement 1: missing :25:, :60F: or :62F:"):
        parsers.parse_mt940(text, P)


def test_a_currency_change_inside_a_statement_is_refused():
    text = MT.replace(":62F:C260106INR1299,50", ":62F:C260106USD1299,50")
    with pytest.raises(Refusal, match="currency changes inside statement"):
        parsers.parse_mt940(text, P)


def test_a_malformed_61_line_is_refused_and_quotes_the_line():
    text = MT.replace(":61:2601060106D200,50NTRFINV1001//BR2", ":61:not a transaction")
    with pytest.raises(Refusal, match=r"unreadable 'not a transaction'"):
        parsers.parse_mt940(text, P)


def test_a_86_line_before_any_61_is_ignored_rather_than_attached():
    text = MT.replace(":61:2601050105", ":86:orphan\n:61:2601050105")
    data, _ = parsers.parse_mt940(text, P)
    assert data["transactions"][0]["description"] == "Salary January"


def test_multi_line_86_text_is_joined_with_single_spaces():
    text = MT.replace(":86:Salary January", ":86:Salary\n  January 2026")
    data, _ = parsers.parse_mt940(text, P)
    assert data["transactions"][0]["description"] == "Salary January 2026"


def test_a_large_statement_is_read_in_full_with_padded_transaction_ids():
    lines = [":20:BIG", ":25:1", ":60F:C260101INR0,00"]
    lines += [f":61:2601050105C1,00NTRFR{i}//X" for i in range(5000)]
    lines.append(":62F:C260102INR5000,00")
    data, _ = parsers.parse_mt940("\n".join(lines), P)
    assert len(data["transactions"]) == 5000
    assert data["transactions"][0]["id"] == "txn-1-00001" and data["transactions"][-1]["id"] == "txn-1-05000"


def test_a_negative_zero_debit_balance_is_formatted_the_same_as_zero():
    from openbooks.core.normalise import fmt

    value, _, _ = parsers._mt_bal("D240101INR0,00", "x")
    assert fmt(value, "INR") == fmt(Decimal("0"), "INR")


def test_the_parser_has_every_builtin_command_and_returns_plugins_by_name(monkeypatch):
    from openbooks.core import cli

    monkeypatch.setattr(cli, "_entry_points", lambda group: [])
    ap, plugins = cli._build_parser()
    assert plugins == {}
    for name in ("run", "eval", "link", "report", "engine-info"):
        assert ap.parse_args([name, *(["x"] if name in ("run", "eval", "link", "report") else [])]).cmd == name


def test_link_without_a_linker_is_a_usage_message_not_a_crash(monkeypatch, capsys):
    from openbooks.core import cli
    import argparse

    class NoLinker:
        def linker(self):
            return None

    monkeypatch.setattr(cli, "default_registry", lambda: NoLinker())
    rc = cli._link(argparse.Namespace(files=[], out="links.json"))
    assert rc != 0 and "no linker is installed" in capsys.readouterr().err


def test_mt940_evidence_points_to_physical_tag_rows():
    text = "{1:header}\r\n:20:S1\r\n:25:123\n:60F:C260101INR1000,00\n\n:61:2601050105C500,00NTRFNONREF//B1\n:86:Salary\ncontinued\n:62F:C260105INR1500,00"
    _, ev = parsers.parse_mt940(text, P)
    assert {k.split(".")[-1]: v["row"] for k, v in ev.items()} == {
        "opening": 4, "period_start": 4, "closing": 9, "period_end": 9, "date": 6, "amount": 6,
    }


def test_printed_csv_opening_has_source_row(tmp_path):
    from openbooks.pipeline import process

    path = tmp_path / "statement.csv"
    path.write_text("Date,Narration,Withdrawal Amt.,Deposit Amt.,Closing Balance\n01/01/2026,Opening balance,,,1000.00\n02/01/2026,Salary,,500.00,1500.00\n", encoding="utf8")
    doc = process(path, Params(currency="INR", date_order="dmy"))
    opening = doc["evidence"]["batch-1.opening"]
    assert opening["row"] == 2 and opening["raw_text"] == "1000.00"


@pytest.mark.parametrize("value,status", [("10.00", "confirmed"), ("10.01", "mismatch")])
def test_ocria_reread_informs_review_without_overriding_refusal(monkeypatch, tmp_path, value, status):
    page = header_line() + txn_line(20, debit="10.00")
    page = [replace(token, conf=0.1) if token.text == "10.00" else token for token in page]
    page = [replace(token, pw=600, ph=800) for token in page]
    monkeypatch.setattr(pdf_front, "read_words", lambda *a: ([page], "ocria"))
    monkeypatch.setattr(pdf_front, "_reread_cell", lambda *a: (value, 0.98))
    with pytest.raises(Refusal, match=status) as exc:
        pdf_front.extract_document(tmp_path / "scan.pdf", Params(currency="INR", opening=Decimal("110"), date_order="dmy"))
    assert exc.value.code == "LOW_CONFIDENCE"
    assert exc.value.message.endswith("[region 5000,250,5667,375]")


def test_column_disagreement_refuses_in_extraction():
    page = header_line() + txn_line(20, debit="10.00")
    page = [replace(token, x0=285, x1=440) if token.text == "10.00" else token for token in page]
    with pytest.raises(Refusal, match="ambiguous financial column"):
        pdf_front.extract_statement([page], Params(currency="INR", date_order="dmy"), "ocria")


def test_parse_error_row_attaches_normalized_region():
    page = [replace(token, pw=600, ph=800) for token in header_line() + [
        Word("Mystery", 120, 40, 200, 52, 1, 0.99, 600, 800),
        Word("12.34", 400, 40, 460, 52, 1, 0.99, 600, 800),
    ]]
    with pytest.raises(Refusal, match=r"a line with amounts is not a transaction row \[region 2000,500,7667,650\]") as exc:
        pdf_front.extract_statement([page], Params(currency="INR", date_order="dmy"), "ocria")
    assert exc.value.code == "PARSE_ERROR"
