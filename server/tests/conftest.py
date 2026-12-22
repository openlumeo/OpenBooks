import pytest


@pytest.fixture(autouse=True)
def _no_client_rate_limit(monkeypatch):
    monkeypatch.setenv("OPENBOOKS_RATE_LIMIT_RPM", "0")
