from __future__ import annotations

import json

from parity.gen_chain_cases import FIXTURE, build_document, render_document


def _fixture_cases():
    return json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]


def test_checked_in_chain_parity_fixture_matches_regenerated_cases_exactly():
    assert FIXTURE.read_text(encoding="utf-8") == render_document(build_document())


def test_chain_parity_fixture_has_enough_resolving_and_refusing_cases():
    cases = _fixture_cases()
    resolving = sum("ok" in case["python"] for case in cases)
    refusing = sum("refused" in case["python"] for case in cases)
    assert resolving >= 100, f"only {resolving} uniquely resolving cases"
    assert refusing >= 100, f"only {refusing} refusing cases"
