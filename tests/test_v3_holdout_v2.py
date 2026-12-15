"""Check frozen holdout integrity and scoring independently of OCR."""

import importlib
import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def holdout(monkeypatch):
    pytest.importorskip("PIL")
    monkeypatch.syspath_prepend(str(ROOT / "scripts"))
    return importlib.import_module("v3_holdout_v2_bench")


def test_manifest_roster_and_pairs():
    manifest = json.loads((ROOT / "docs/evidence/v3-holdout-v2.json").read_text())
    documents = manifest["documents"]
    assert len(documents) == len({d[".pdf"] for d in documents.values()}) == 50
    assert sum(d["group"] == "adversarial" for d in documents.values()) == 10
    for index in range(1, 21):
        name = f"ledger-{index:02}"
        assert (
            documents[name + "-clean"][".json"]
            == documents[name + "-degraded"][".json"]
        )


def test_scoring_rejects_wrong_and_adversarial_releases(holdout):
    truth = dict(currency="INR", opening_minor="100", closing_minor="101", rows=[])
    result = dict(truth, status="verified", document_hash="abc", retry_count=0)
    assert holdout.score("test", 0, result, truth, False)["decision"] == "exact"
    assert holdout.score("test", 0, result, truth, True)["decision"] == "wrong"
    result["closing_minor"] = "102"
    assert holdout.score("test", 0, result, truth, False)["decision"] == "wrong"


def test_generated_ledger_reconciles_and_detects_mutation(holdout):
    truth = holdout.ledger.ledger(1001)
    holdout.ledger.reconcile(truth)
    truth["rows"][2]["balance_minor"] = str(int(truth["rows"][2]["balance_minor"]) + 1)
    with pytest.raises(ValueError):
        holdout.ledger.reconcile(truth)
