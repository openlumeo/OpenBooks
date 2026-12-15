import json

import pytest
from fastapi.testclient import TestClient
from openbooks.core.params import Params
from openbooks.core.process import process
from openbooks_server.app import app

GOOD = (":20:STMT001\n:25:12345678/9876543\n:28C:1/1\n:60F:C260101INR1000,00\n"
        ":61:2601020102D100,00NTRFNONREF//B1\n:86:Pay\n:61:2601030103C50,00NTRFNONREF//B2\n"
        ":86:Dep\n:62F:C260103INR950,00\n")


@pytest.fixture
def statement(tmp_path):
    source = tmp_path / "good.sta"
    source.write_text(GOOD, encoding="utf-8")
    doc = process(source, Params(currency="INR", date_order="dmy"))
    assert doc["status"] == "ok"
    return source, doc


def post(client, source, doc, fmt="xlsx"):
    return client.post("/v1/office-export", files={"file": (source.name, source.read_bytes())},
                       data={"params": json.dumps({"doc": doc, "format": fmt,
                                                   "params": {"currency": "INR", "date_order": "dmy"}})})


def test_refuses_changed_source_and_invalid_format(statement):
    source, doc = statement
    source.write_text(GOOD.replace("100,00", "101,00"), encoding="utf-8")
    with TestClient(app) as client:
        assert post(client, source, doc).status_code == 422
        assert post(client, source, doc, "../bad").status_code == 422


@pytest.mark.parametrize("fmt", ["docx", "xlsx", "pptx", "ods"])
def test_download_rechecks_source(statement, fmt):
    pytest.importorskip("odf" if fmt == "ods" else f"lumeo_{fmt}")
    if fmt == "pptx":
        pytest.importorskip("pptx")
    source, doc = statement
    with TestClient(app) as client:
        response = post(client, source, doc, fmt)
    assert response.status_code == 200, response.text[:200] if response.status_code != 200 else ""
    assert response.content.startswith(b"PK")
    assert response.headers["cache-control"] == "private, no-store"


@pytest.mark.parametrize("fmt", ["sap", "tally"])
def test_accounting_handoff(statement, fmt):
    import csv
    from xml.etree import ElementTree as ET

    source, doc = statement
    mapping = {"bank": "A & B", "clearing": "Pending", "currency": "INR"}
    body = {"doc": doc, "format": fmt, "params": {"currency": "INR", "date_order": "dmy"}, "mapping": mapping}
    with TestClient(app) as client:
        def send():
            return client.post("/v1/office-export", files={"file": (source.name, source.read_bytes())},
                               data={"params": json.dumps(body)})

        result = send()
        assert result.status_code == 200, result.text
        assert doc["file"]["sha256"] in result.text
        if fmt == "sap":
            rows = list(csv.DictReader(result.text.splitlines()))
            assert [(r["Debit"], r["Credit"]) for r in rows] == [("100.00", ""), ("", "50.00")]
        else:
            vouchers = ET.fromstring(result.content).findall(".//VOUCHER")
            assert [v.findtext("VOUCHERTYPENAME") for v in vouchers] == ["Payment", "Receipt"]
            assert [[e.text for e in v.findall(".//AMOUNT")] for v in vouchers] == [["100.00", "-100.00"], ["-50.00", "50.00"]]
            assert vouchers[0].findtext(".//LEDGERNAME") == "A & B"
            mapping["bank"] = "pending"
            assert send().status_code == 422
            mapping["bank"] = "A & B"
        mapping["currency"] = "USD"
        assert send().status_code == 422
        mapping["currency"] = "INR"
        doc["data"]["transactions"][0]["description"] = "edited"
        assert send().status_code == 422
