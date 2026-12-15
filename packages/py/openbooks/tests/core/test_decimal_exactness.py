import importlib.util

import pytest

from openbooks.core.errors import Refusal
from openbooks.core.gates import require_balance, run_gate
from openbooks.core.params import Params
from openbooks.core.process import process
from openbooks.core.schema import validate_output

needs_a_provider = pytest.mark.skipif(importlib.util.find_spec("openbooks.statements") is None,
                                      reason="releasing a bank statement needs openbooks.statements registered")
GOOD = (":20:STMT001\n:25:12345678/9876543\n:28C:1/1\n:60F:C260101INR1000,00\n"
        ":61:2601020102D100,00NTRFNONREF//B1\n:86:Pay\n:61:2601030103C50,00NTRFNONREF//B2\n:86:Dep\n:62F:C260103INR950,00\n")
HUGE = "100000000000000000000000000000000000"


@pytest.fixture
def doc(tmp_path):
    src = tmp_path / "good.sta"
    src.write_text(GOOD, encoding="utf-8")
    released = process(src, Params(currency="INR", date_order="dmy"))
    assert released["status"] == "ok", released
    return released


def money(amount: str) -> dict:
    return {"amount": amount, "currency": "INR"}


def statement(opening: str, closing: str) -> dict:
    return {"id": "B1", "kind": "statement", "currency": "INR", "account_id": "A1",
            "opening": money(opening), "closing": money(closing), "opening_provenance": "SOURCE_OBSERVED"}


def movement(tid: str, direction: str, amount: str) -> dict:
    return {"id": tid, "batch_id": "B1", "direction": direction, "amount": money(amount)}


@needs_a_provider
@pytest.mark.parametrize("amount", ["1234567890123456789.00", "100.000000001"])
def test_schema_refuses_an_amount_with_too_many_integer_or_decimal_digits(doc, amount):
    doc["data"]["transactions"][0]["amount"]["amount"] = amount
    with pytest.raises(Refusal) as e:
        validate_output(doc)
    assert e.value.code == "OUTPUT_INVALID"


@needs_a_provider
def test_schema_accepts_an_amount_at_the_18_and_8_digit_limit(doc):
    doc["data"]["transactions"][0]["amount"]["amount"] = "123456789012345678.12345678"
    validate_output(doc)


def test_a_rounded_sum_cannot_make_a_wrong_closing_balance_pass():
    data = {"batches": [statement("1000.00", "1000.00")],
            "transactions": [movement("T1", "credit", f"{HUGE}.50"), movement("T2", "debit", f"{HUGE}.00")]}
    assertions = run_gate(data)
    assert any(not a["passed"] for a in assertions), assertions
    with pytest.raises(Refusal) as e:
        require_balance(data, assertions)
    assert e.value.code == "BALANCE_MISMATCH"


def test_ordinary_amounts_still_release_as_independent():
    data = {"batches": [statement("1000.00", "1050.00")], "transactions": [movement("T1", "credit", "50.00")]}
    assert require_balance(data, run_gate(data)) == "independent"


def test_an_amount_that_is_not_a_number_is_refused_not_raised_raw():
    data = {"batches": [statement("1000.00", "1000.00")], "transactions": [movement("T1", "credit", "x")]}
    with pytest.raises(Refusal) as e:
        run_gate(data)
    assert e.value.code == "OUTPUT_INVALID"
