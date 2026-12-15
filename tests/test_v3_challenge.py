"""Integrity and scoring tests for the held-out synthetic challenge."""

import importlib
import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def challenge(monkeypatch):
    pytest.importorskip("PIL")
    monkeypatch.syspath_prepend(str(ROOT / "scripts"))
    return importlib.import_module("v3_challenge_bench")


def test_manifest_is_disjoint_and_paired():
    def load(name):
        return json.loads((ROOT / "docs/evidence" / name).read_text())

    challenge = load("v3-challenge-v1.json")
    assert len(challenge) == 50
    assert len({m[".json"] for m in challenge.values()}) == 30
    assert len({m[".pdf"] for m in challenge.values()}) == 50
    assert sum(m["group"] == "adversarial" for m in challenge.values()) == 10
    layouts = set()
    for n in range(101, 121):
        a, b = [challenge[f"pair-{n}-{s}"] for s in ("clean", "degraded")]
        assert a["layout"] == b["layout"] and a[".json"] == b[".json"]
        layouts.add(a["layout"])
    assert len(layouts) == 6
    for name in ("v3-holdout.json", "v3-positive-v1.json"):
        previous = load(name)
        for ext in (".pdf", ".json"):
            assert {m[ext] for m in challenge.values()}.isdisjoint(
                m[ext] for m in previous.values()
            )


def test_wrong_release_and_recovery_are_distinct(challenge):
    assert challenge.classify(dict(status="verified", exact=True), True) == "wrong"
    assert challenge.classify(dict(status="verified", exact=False), False) == "wrong"
    assert (
        challenge.classify(dict(status="refused", code="EXTRACTION_ERROR"), True)
        == "error"
    )

    def outcome(decision):
        return dict(decision=decision, retries=0, rereads=0, code=None)

    rows = [
        dict(first=outcome("refused"), loop=outcome(d))
        for d in ("wrong", "exact", "refused")
    ]
    result = challenge.summarize(rows)
    assert result["recovered"] == 1
    assert result["loop"]["wrong_per_release"] == 0.5
    assert result["first"]["wrong_per_release"] is None
