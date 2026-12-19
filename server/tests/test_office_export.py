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


@pytest.mark.parametrize("fmt", ["json", "csv", "md", "sap", "tally"])
def test_route_refuses_everything_but_the_office_formats(statement, fmt):
    source, doc = statement
    with TestClient(app) as client:
        response = post(client, source, doc, fmt)
    assert response.status_code == 422
    assert response.json()["detail"] == "unsupported export format"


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
