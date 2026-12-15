import json

import pytest
from pdfmaker import statement_pdf

from openbooks.core.errors import EngineFault, Refusal
from openbooks.core.params import Params
from openbooks.core.process import process
from openbooks.statements import cdm
from openbooks.statements.ocr_cloud import HttpResponse
from openbooks.statements.pdf_words import Word
from openbooks.statements.pdf_front import extract_document


@pytest.fixture(autouse=True)
def config(monkeypatch):
    monkeypatch.setenv("OPENBOOKS_CDM", "classify")
    monkeypatch.setenv("OPENBOOKS_ALLOW_REMOTE_OCR", "1")
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")


def response(request):
    body = json.loads(request.body)
    if "questions" in body:
        answers = {}
        for key in body["questions"]:
            role = "balance" if key.endswith("t1") else ("credit" if key.startswith("r0_") else "debit")
            answers[key] = {"type": "choice", "choice": role,
                            "probabilities": {r: float(r == role) for r in cdm.ROLES}}
        result = {"answers": answers}
    else:
        keys = body["tools"][0]["function"]["parameters"]["required"]
        roles = {key: "balance" if key.endswith("t1") else ("credit" if key.startswith("r0_") else "debit") for key in keys}
        result = {"choices": [{"message": {"tool_calls": [{"function": {
            "name": "assign_roles", "arguments": json.dumps(roles)}}]}}]}
    return HttpResponse(200, {}, json.dumps(result).encode())


@pytest.mark.parametrize("backend", ["classify", "toolcall"])
def test_source_values_and_tamper_gate(tmp_path, monkeypatch, backend):
    monkeypatch.setenv("OPENBOOKS_CDM", backend)
    monkeypatch.setattr(cdm, "urlopen_transport", response)
    rows = [("13/01/2026", "Salary", "", "500.00", "1500.00"),
            ("14/01/2026", "Rent", "200.00", "", "1300.00")]
    path = tmp_path / "statement.pdf"
    path.write_bytes(statement_pdf(rows, header=False, closing="1300.00"))
    data, evidence, _, layout, method = extract_document(path, Params(ocr=False))
    assert [t["amount"]["amount"] for t in data["transactions"]] == ["500.00", "200.00"]
    assert evidence["txn-00001.amount"]["raw_text"] == "500.00"
    assert layout == "bank_statement_pdf.cdm.v1"
    assert method == "pdf_text+model"
    doc = process(path, Params(ocr=False), strict=True)
    assert doc["error"]["code"] == "BALANCE_MISMATCH"
    assert "independent evidence" in doc["error"]["message"]
    rows[1] = (*rows[1][:-1], "1300.01")
    path.write_bytes(statement_pdf(rows, header=False, closing="1300.01"))
    assert process(path, Params(ocr=False))["error"]["code"] == "BALANCE_MISMATCH"


def test_recognized_header_never_calls_network(tmp_path, monkeypatch):
    def fail(*args):
        pytest.fail("recognized layouts must remain local")
    monkeypatch.setattr(cdm, "urlopen_transport", fail)
    path = tmp_path / "statement.pdf"
    path.write_bytes(statement_pdf())
    assert process(path, Params(ocr=False, date_order="dmy"))["status"] == "ok"


def test_remote_opt_in_required(monkeypatch):
    monkeypatch.delenv("OPENBOOKS_ALLOW_REMOTE_OCR")
    with pytest.raises(EngineFault, match="remotely"):
        cdm.CdmPredictions([])


@pytest.mark.parametrize("result", [
    {"answers": {}},
    {"answers": {"r0_t0": {"type": "choice", "choice": "balance", "probabilities": {
        "balance": 0.8, "credit": 0.1, "debit": 0.1, "uncertain": 0.0}}}},
    {"answers": {"r0_t0": {"type": "choice", "choice": "balance", "probabilities": {
        "balance": float("nan"), "credit": 0, "debit": 0, "uncertain": 0}}}},
])
def test_invalid_or_uncertain_decisions_refuse(result):
    resolver = cdm.CdmPredictions([], transport=lambda _: HttpResponse(200, {}, json.dumps(result).encode()))
    with pytest.raises(Refusal, match="invalid money roles"):
        resolver.resolve_chain([[Word("100.00", 0, 0, 10, 10, 1)]], None, None, None)


def test_http_error_does_not_expose_body_or_key():
    resolver = cdm.CdmPredictions([], transport=lambda _: HttpResponse(401, {}, b"test-key"))
    with pytest.raises(EngineFault) as error:
        resolver.resolve_chain([[Word("100.00", 0, 0, 10, 10, 1)]], None, None, None)
    assert "test-key" not in str(error.value)


def test_bounds_refuse_before_network():
    def fail(_):
        pytest.fail("oversized statements must not be sent")
    resolver = cdm.CdmPredictions([], transport=fail)
    with pytest.raises(Refusal, match="at most 100"):
        resolver.resolve_chain([[Word("1.00", 0, 0, 10, 10, 1)]] * 101, None, None, None)


def test_toolcall_rejects_wrong_function(monkeypatch):
    monkeypatch.setenv("OPENBOOKS_CDM", "toolcall")
    result = {"choices": [{"message": {"tool_calls": [{"function": {"name": "other", "arguments": "{}"}}]}}]}
    resolver = cdm.CdmPredictions([], transport=lambda _: HttpResponse(200, {}, json.dumps(result).encode()))
    with pytest.raises(Refusal, match="invalid money roles"):
        resolver.resolve_chain([[Word("1.00", 0, 0, 10, 10, 1)]], None, None, None)
