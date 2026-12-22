import hashlib

import pytest

from openbooks.perception.native import _printed_opening

HEADER = "Date,Narration,Withdrawal Amt.,Deposit Amt.,Closing Balance\n"


def _write(tmp_path, body: str):
    path = tmp_path / "statement.csv"
    data = (HEADER + body).encode()
    path.write_bytes(data)
    return path, hashlib.sha256(data).hexdigest()


def test_a_fee_row_that_starts_like_an_opening_label_is_not_the_printed_opening(tmp_path):
    path, digest = _write(
        tmp_path,
        "01/01/2026,Opening balloon fee,15.00,,985.00\n02/01/2026,Opening balance,,,1000.00\n",
    )
    assert _printed_opening(path, "INR", digest) == 100000


def test_a_real_opening_row_that_carries_an_amount_is_still_refused(tmp_path):
    path, digest = _write(tmp_path, "01/01/2026,Opening balance,5.00,,995.00\n")
    with pytest.raises(ValueError, match="opening row contains a transaction amount"):
        _printed_opening(path, "INR", digest)
