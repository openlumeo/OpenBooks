"""Exercise both release gates without requiring a local PDF corpus."""

import importlib
from pathlib import Path

import pytest


@pytest.fixture
def bench(monkeypatch):
    pytest.importorskip("PIL")
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[1] / "scripts"))
    return importlib.import_module("v3_benchmark")


def test_ledgers_reconcile_and_reject_drift(bench):
    for i in range(1, 21):
        truth = bench.positive.ledger(i)
        bench.positive.reconcile(truth)
        assert bench.audit(truth) == dict(conflict_rows=[], closing_minus_net_minor=0)
        truth["rows"][5]["balance_minor"] = str(
            int(truth["rows"][5]["balance_minor"]) + 1
        )
        with pytest.raises(ValueError):
            bench.positive.reconcile(truth)


def test_positive_gate_counts_only_exact_releases(bench):
    cases = [
        dict(name=str(i), status="verified" if i < 16 else "refused", exact=True)
        for i in range(20)
    ]
    assert bench.gate(True, cases)
    cases[0]["exact"] = False
    assert not bench.gate(True, cases)
    cases[0]["status"] = "refused"
    assert not bench.gate(True, cases)


def test_refusal_gate_rejects_runtime_failures_and_accidental_release(bench):
    cases = [
        dict(
            name=str(i),
            status="refused",
            code="BALANCE_MISMATCH",
            closing_minus_net_minor=1,
            retries=1,
        )
        for i in range(20)
    ]
    assert bench.gate(False, cases)
    for change in [
        dict(status="verified"),
        dict(code="EXTRACTION_ERROR"),
        dict(retries=0),
        dict(name="1"),
        dict(closing_minus_net_minor=0),
    ]:
        assert not bench.gate(False, [cases[0] | change, *cases[1:]])
