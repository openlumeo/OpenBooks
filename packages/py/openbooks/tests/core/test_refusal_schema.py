import pytest

from openbooks.core.errors import Refusal
from openbooks.core.schema import refusal_doc, validate_refusal


def test_validate_refusal_accepts_engine_refusal():
    validate_refusal(refusal_doc("BALANCE_MISMATCH", "balances do not reconcile", "a" * 64))


def test_validate_refusal_rejects_refusal_missing_required_fields():
    malformed = {"schema_version": "openbooks.v1", "status": "refused", "data": None,
                 "error": {"code": "BALANCE_MISMATCH"}}
    with pytest.raises(Refusal, match="refusal schema"):
        validate_refusal(malformed)
