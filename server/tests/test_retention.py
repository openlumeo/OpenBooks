import base64
import hashlib
import json
import sys
import types
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.exceptions import InvalidTag

from openbooks_server import retention


class Database:
    def __init__(self, keys=(), one=None):
        self.keys = keys
        self.one = one
        self.calls = []

    def __enter__(self):
        return self

    def __exit__(self, *_exc):
        pass

    def close(self):
        pass

    def execute(self, statement, params=()):
        self.calls.append((statement, params))
        return SimpleNamespace(fetchall=lambda: self.keys, fetchone=lambda: self.one)


def test_cleanup_marks_only_successfully_deleted_objects(monkeypatch):
    connection = Database([("originals/expired",), ("originals/retry",)])
    deleted = []

    def delete_object(*, Bucket, Key):
        assert Bucket == "private-originals"
        if Key.endswith("retry"):
            raise RuntimeError("storage unavailable")
        deleted.append(Key)

    monkeypatch.setenv("OPENBOOKS_STORAGE_BUCKET", "private-originals")
    client = SimpleNamespace(
        delete_object=delete_object,
        get_paginator=lambda _operation: SimpleNamespace(paginate=lambda **_options: []),
        close=lambda: None,
    )
    monkeypatch.setattr(retention, "_services", lambda: (connection, client))
    with pytest.raises(RuntimeError, match="storage unavailable"):
        retention.delete_expired()

    assert "expires_at <= now()" in connection.calls[0][0]
    assert deleted == ["originals/expired"]
    assert len(connection.calls) == 2
    assert connection.calls[1][1] == ("originals/expired",)


def test_store_original_uploads_authenticated_ciphertext(tmp_path, monkeypatch):
    source = tmp_path / "statement.pdf"
    plaintext = b"private statement contents"
    source.write_bytes(plaintext)
    key = bytes(range(32))
    monkeypatch.setenv("OPENBOOKS_RETENTION_ENCRYPTION_KEY", base64.b64encode(key).decode())
    monkeypatch.setenv("OPENBOOKS_STORAGE_BUCKET", "private-originals")

    class TransferConfig:
        def __init__(self, **kwargs):
            self.options = kwargs

    for name in ("boto3", "boto3.s3", "boto3.s3.transfer"):
        monkeypatch.setitem(sys.modules, name, types.ModuleType(name))
    sys.modules["boto3.s3.transfer"].TransferConfig = TransferConfig

    connection = Database()
    uploaded = {}

    def upload_file(filename, bucket, object_key, *, Config):
        uploaded.update(path=Path(filename), bucket=bucket, key=object_key, content=Path(filename).read_bytes())
        assert Config.options == {"use_threads": False}

    monkeypatch.setattr(retention, "_services", lambda: (connection, SimpleNamespace(upload_file=upload_file)))
    retention.store_original(source, "statement.pdf", len(plaintext), "owner-1")

    header_size = len(retention._MAGIC) + retention._KEY_ID_BYTES + retention._NONCE_BYTES
    header = uploaded["content"][:header_size]
    nonce = header[-retention._NONCE_BYTES:]
    tag = uploaded["content"][-16:]
    decryptor = Cipher(algorithms.AES(key), modes.GCM(nonce, tag)).decryptor()
    decryptor.authenticate_additional_data(header)
    recovered = decryptor.update(uploaded["content"][len(header):-16]) + decryptor.finalize()
    assert recovered == plaintext

    tampered = bytearray(uploaded["content"])
    tampered[len(header)] ^= 1
    verifier = Cipher(algorithms.AES(key), modes.GCM(nonce, tag)).decryptor()
    verifier.authenticate_additional_data(header)
    verifier.update(tampered[len(header):-16])
    with pytest.raises(InvalidTag):
        verifier.finalize()

    assert uploaded["content"] != plaintext
    assert uploaded["bucket"] == "private-originals"
    assert uploaded["key"].startswith("originals/")
    assert not uploaded["path"].exists()
    assert connection.calls[-1][0].startswith("update retained_originals set stored_at")


def test_store_original_fails_closed_without_encryption_key(tmp_path, monkeypatch):
    source = tmp_path / "statement.csv"
    source.write_text("private statement", encoding="utf-8")
    monkeypatch.delenv("OPENBOOKS_RETENTION_ENCRYPTION_KEY", raising=False)
    monkeypatch.setattr(retention, "_services", lambda: pytest.fail("storage must not be contacted"))

    with pytest.raises(RuntimeError, match="base64-encoded 32-byte key"):
        retention.store_original(source, source.name, source.stat().st_size, "owner-1")


@pytest.mark.parametrize("use_old_key", [False, True])
def test_retrieve_original_selects_key_by_id_and_scopes_lookup(tmp_path, monkeypatch, use_old_key):
    current_key = bytes(range(32))
    original_key = bytes(reversed(range(32))) if use_old_key else current_key
    nonce = bytes(range(12))
    header = retention._MAGIC + hashlib.sha256(original_key).digest()[:retention._KEY_ID_BYTES] + nonce
    encryptor = Cipher(algorithms.AES(original_key), modes.GCM(nonce)).encryptor()
    encryptor.authenticate_additional_data(header)
    plaintext = b"saved statement"
    encrypted = header + encryptor.update(plaintext) + encryptor.finalize() + encryptor.tag
    monkeypatch.setenv("OPENBOOKS_RETENTION_ENCRYPTION_KEY", base64.b64encode(current_key).decode())
    monkeypatch.setenv(
        "OPENBOOKS_RETENTION_DECRYPTION_KEYS",
        json.dumps({hashlib.sha256(original_key).digest()[:retention._KEY_ID_BYTES].hex(): base64.b64encode(original_key).decode()})
        if use_old_key else "",
    )
    monkeypatch.setenv("OPENBOOKS_STORAGE_BUCKET", "private-originals")
    connection = Database(one=("report.pdf",))
    downloads = []

    def download_file(bucket, key, filename):
        assert bucket == "private-originals"
        downloads.append((key, Path(filename)))
        Path(filename).write_bytes(encrypted)

    monkeypatch.setattr(retention, "_services", lambda: (connection, SimpleNamespace(download_file=download_file, close=lambda: None)))
    path, name = retention.retrieve_original("owner-hash", "a" * 32)
    try:
        assert path.read_bytes() == plaintext
        assert name == "report.pdf"
        assert connection.calls[0][1] == ("originals/" + "a" * 32, "owner-hash")
        assert downloads[0][0] == "originals/" + "a" * 32
        assert not downloads[0][1].exists()
    finally:
        path.unlink(missing_ok=True)


def test_retrieve_original_rejects_tampered_object_and_cleans_temps(tmp_path, monkeypatch):
    key = bytes(range(32))
    nonce = bytes(range(12))
    header = retention._MAGIC + hashlib.sha256(key).digest()[:retention._KEY_ID_BYTES] + nonce
    encryptor = Cipher(algorithms.AES(key), modes.GCM(nonce)).encryptor()
    encryptor.authenticate_additional_data(header)
    encrypted = bytearray(header + encryptor.update(b"private") + encryptor.finalize() + encryptor.tag)
    encrypted[len(header)] ^= 1
    monkeypatch.setenv("OPENBOOKS_RETENTION_ENCRYPTION_KEY", base64.b64encode(key).decode())
    monkeypatch.setenv("OPENBOOKS_RETENTION_DECRYPTION_KEYS", "")
    monkeypatch.setenv("OPENBOOKS_STORAGE_BUCKET", "private-originals")
    temps = []
    mkstemp = retention.tempfile.mkstemp

    def recording_mkstemp(*args, **kwargs):
        result = mkstemp(*args, **kwargs)
        temps.append(Path(result[1]))
        return result

    monkeypatch.setattr(retention.tempfile, "mkstemp", recording_mkstemp)
    monkeypatch.setattr(retention, "_services", lambda: (Database(one=("report.pdf",)), SimpleNamespace(
        download_file=lambda _bucket, _key, filename: Path(filename).write_bytes(encrypted),
        close=lambda: None,
    )))
    with pytest.raises(InvalidTag):
        retention.retrieve_original("owner-hash", "b" * 32)
    assert temps and all(not path.exists() for path in temps)


def test_list_originals_serializes_expiry_and_uses_owner_filter(monkeypatch):
    expires = datetime(2030, 1, 1, tzinfo=timezone.utc)
    connection = Database(keys=[("originals/" + "c" * 32, "report.pdf", 7, expires)])
    monkeypatch.setattr(retention, "_database", lambda: connection)
    items = retention.list_originals("owner-hash")
    assert items == [{"id": "c" * 32, "name": "report.pdf", "size": 7, "expires_at": expires.isoformat()}]
    assert connection.calls[0][1] == ("owner-hash",)


def test_retrieve_original_hides_other_owners(monkeypatch):
    connection = Database(one=None)
    closed_clients = []
    client = SimpleNamespace(close=lambda: closed_clients.append(True))
    monkeypatch.setattr(retention, "_services", lambda: (connection, client))
    with pytest.raises(FileNotFoundError):
        retention.retrieve_original("wrong-owner", "d" * 32)
    assert connection.calls[0][1] == ("originals/" + "d" * 32, "wrong-owner")
    assert closed_clients == [True]


@pytest.mark.parametrize("endpoint", ["http://storage.example", "storage.example"])
def test_storage_endpoint_requires_https(monkeypatch, endpoint):
    monkeypatch.setenv("OPENBOOKS_STORAGE_ENDPOINT", endpoint)
    with pytest.raises(RuntimeError, match="HTTPS URL"):
        retention._storage_endpoint()


@pytest.mark.parametrize("bad_key", ["", "not-base64!", base64.b64encode(b"a" * 31).decode(), base64.b64encode(b"a" * 33).decode()])
def test_encryption_key_rejects_malformed_or_wrong_length_keys(monkeypatch, bad_key):
    monkeypatch.setenv("OPENBOOKS_RETENTION_ENCRYPTION_KEY", bad_key)
    with pytest.raises(RuntimeError, match="base64-encoded 32-byte key"):
        retention._encryption_key()


def test_decryption_keys_rejects_mismatched_key_id_or_bad_json(monkeypatch):
    current = bytes(range(32))
    old = bytes(reversed(range(32)))
    monkeypatch.setenv("OPENBOOKS_RETENTION_ENCRYPTION_KEY", base64.b64encode(current).decode())
    for raw in [
        "not json",
        "[]",
        json.dumps({"abcd": base64.b64encode(old).decode()}),
        json.dumps({"0" * 32: base64.b64encode(old).decode()}),
        json.dumps({hashlib.sha256(old).digest()[:retention._KEY_ID_BYTES].hex(): "not-base64!"}),
        json.dumps({hashlib.sha256(old).digest()[:retention._KEY_ID_BYTES].hex(): base64.b64encode(b"x" * 31).decode()}),
    ]:
        monkeypatch.setenv("OPENBOOKS_RETENTION_DECRYPTION_KEYS", raw)
        with pytest.raises(RuntimeError, match="OPENBOOKS_RETENTION_DECRYPTION_KEYS"):
            retention._decryption_keys()


def test_retrieve_original_fails_when_rotated_key_missing(tmp_path, monkeypatch):
    current_key = bytes(range(32))
    retired_key = bytes(reversed(range(32)))
    nonce = bytes(range(12))
    header = retention._MAGIC + hashlib.sha256(retired_key).digest()[:retention._KEY_ID_BYTES] + nonce
    encryptor = Cipher(algorithms.AES(retired_key), modes.GCM(nonce)).encryptor()
    encryptor.authenticate_additional_data(header)
    encrypted = header + encryptor.update(b"old statement") + encryptor.finalize() + encryptor.tag
    monkeypatch.setenv("OPENBOOKS_RETENTION_ENCRYPTION_KEY", base64.b64encode(current_key).decode())
    monkeypatch.setenv("OPENBOOKS_RETENTION_DECRYPTION_KEYS", "")
    monkeypatch.setenv("OPENBOOKS_STORAGE_BUCKET", "private-originals")
    monkeypatch.setattr(retention, "_services", lambda: (Database(one=("old.pdf",)), SimpleNamespace(
        download_file=lambda _bucket, _key, filename: Path(filename).write_bytes(encrypted),
        close=lambda: None,
    )))
    with pytest.raises(ValueError, match="unknown retention encryption key"):
        retention.retrieve_original("owner-hash", "e" * 32)
