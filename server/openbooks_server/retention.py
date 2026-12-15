"""Private original storage and expiry. Run this module periodically to delete expired originals."""
from __future__ import annotations

import base64
import binascii
import hashlib
import json
import os
import tempfile
from pathlib import Path
from secrets import token_bytes
from urllib.parse import urlsplit
from uuid import uuid4

_MAGIC = b"OBRET\x01"
_KEY_ID_BYTES = 16
_NONCE_BYTES = 12
_CHUNK_BYTES = 1 << 20


def _encryption_key() -> bytes:
    encoded = os.environ.get("OPENBOOKS_RETENTION_ENCRYPTION_KEY", "")
    try:
        key = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        key = b""
    if len(key) != 32:
        raise RuntimeError("OPENBOOKS_RETENTION_ENCRYPTION_KEY must be a base64-encoded 32-byte key")
    return key


def _decryption_keys() -> dict[bytes, bytes]:
    current = _encryption_key()
    keys = {hashlib.sha256(current).digest()[:_KEY_ID_BYTES]: current}
    configured = os.environ.get("OPENBOOKS_RETENTION_DECRYPTION_KEYS", "")
    if not configured:
        return keys
    try:
        old_keys = json.loads(configured)
        if not isinstance(old_keys, dict):
            raise ValueError
        for key_id, encoded in old_keys.items():
            if not isinstance(key_id, str) or len(key_id) != _KEY_ID_BYTES * 2:
                raise ValueError
            key_id_bytes = bytes.fromhex(key_id)
            key = base64.b64decode(encoded, validate=True)
            if len(key) != 32 or hashlib.sha256(key).digest()[:_KEY_ID_BYTES] != key_id_bytes:
                raise ValueError
            keys[key_id_bytes] = key
    except (TypeError, ValueError, binascii.Error, json.JSONDecodeError):
        raise RuntimeError("OPENBOOKS_RETENTION_DECRYPTION_KEYS must map key IDs to matching base64-encoded 32-byte keys") from None
    return keys


def _encrypted_copy(path: Path, key: bytes) -> Path:
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

    nonce = token_bytes(_NONCE_BYTES)
    header = _MAGIC + hashlib.sha256(key).digest()[:_KEY_ID_BYTES] + nonce
    encryptor = Cipher(algorithms.AES(key), modes.GCM(nonce)).encryptor()
    encryptor.authenticate_additional_data(header)
    fd, name = tempfile.mkstemp(prefix="openbooks-retained-", suffix=".enc", dir=path.parent)
    encrypted = Path(name)
    try:
        with os.fdopen(fd, "wb") as output, path.open("rb") as source:
            output.write(header)
            while chunk := source.read(_CHUNK_BYTES):
                output.write(encryptor.update(chunk))
            output.write(encryptor.finalize())
            output.write(encryptor.tag)
        return encrypted
    except BaseException:
        encrypted.unlink(missing_ok=True)
        raise


def _storage_endpoint() -> str:
    endpoint = os.environ["OPENBOOKS_STORAGE_ENDPOINT"]
    try:
        parsed = urlsplit(endpoint)
    except ValueError:
        parsed = None
    if parsed is None or parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        raise RuntimeError("OPENBOOKS_STORAGE_ENDPOINT must be an HTTPS URL")
    return endpoint


def list_originals(owner: str) -> list[dict]:
    connection = _database()
    try:
        rows = connection.execute(
            "select object_key, file_name, byte_size, expires_at from retained_originals "
            "where owner_id = %s and deleted_at is null and stored_at is not null and expires_at > now() "
            "order by created_at desc limit 100",
            (owner,),
        ).fetchall()
        return [{"id": key.removeprefix("originals/"), "name": name, "size": size, "expires_at": expires.isoformat()}
                for key, name, size, expires in rows]
    finally:
        connection.close()


def retrieve_original(owner: str, identifier: str) -> tuple[Path, str]:
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

    object_key = f"originals/{identifier}"
    connection, client = _services()
    try:
        row = connection.execute(
            "select file_name from retained_originals where object_key = %s and owner_id = %s "
            "and deleted_at is null and stored_at is not null and expires_at > now()",
            (object_key, owner),
        ).fetchone()
    except BaseException:
        client.close()
        raise
    finally:
        connection.close()
    if row is None:
        client.close()
        raise FileNotFoundError
    fd, encrypted_name = tempfile.mkstemp(prefix="openbooks-retained-", suffix=".enc")
    encrypted = Path(encrypted_name)
    try:
        os.close(fd)
        try:
            client.download_file(os.environ["OPENBOOKS_STORAGE_BUCKET"], object_key, str(encrypted))
        except Exception as error:
            code = getattr(error, "response", {}).get("Error", {}).get("Code")
            if code in {"404", "NoSuchKey", "NotFound"}:
                raise FileNotFoundError from None
            raise
        keys = _decryption_keys()
        header_size = len(_MAGIC) + _KEY_ID_BYTES + _NONCE_BYTES
        with encrypted.open("rb") as source:
            if source.seek(0, os.SEEK_END) < header_size + 16:
                raise ValueError("invalid retained object")
            size = source.tell()
            source.seek(0)
            header = source.read(header_size)
            if len(header) != header_size or not header.startswith(_MAGIC):
                raise ValueError("invalid retained object")
            key_id = header[len(_MAGIC):len(_MAGIC) + _KEY_ID_BYTES]
            key = keys.get(key_id)
            if key is None:
                raise ValueError("unknown retention encryption key")
            nonce = header[-_NONCE_BYTES:]
            source.seek(size - 16)
            tag = source.read(16)
            source.seek(header_size)
            decryptor = Cipher(algorithms.AES(key), modes.GCM(nonce, tag)).decryptor()
            decryptor.authenticate_additional_data(header)
            fd, plaintext_name = tempfile.mkstemp(prefix="openbooks-original-")
            plaintext = Path(plaintext_name)
            try:
                remaining = size - header_size - 16
                with os.fdopen(fd, "wb") as output:
                    while remaining:
                        chunk = source.read(min(_CHUNK_BYTES, remaining))
                        if not chunk:
                            raise ValueError("truncated retained object")
                        remaining -= len(chunk)
                        output.write(decryptor.update(chunk))
                    output.write(decryptor.finalize())
                return plaintext, row[0]
            except BaseException:
                plaintext.unlink(missing_ok=True)
                raise
    finally:
        encrypted.unlink(missing_ok=True)
        client.close()


def _services():
    import boto3
    from botocore.config import Config

    # TLS verification stays on; leaving `verify` unset lets AWS_CA_BUNDLE name a private CA.
    client = boto3.client("s3", endpoint_url=_storage_endpoint(),
                          config=Config(s3={"addressing_style": "path"}))
    return _database(), client


def _database():
    import psycopg

    return psycopg.connect(os.environ["OPENBOOKS_RETENTION_DATABASE_URL"], autocommit=True)


def store_original(path: Path, name: str, size: int, owner: str) -> None:
    encryption_key = _encryption_key()
    from boto3.s3.transfer import TransferConfig

    encryption_key = _encryption_key()
    bucket = os.environ["OPENBOOKS_STORAGE_BUCKET"]
    key = f"originals/{uuid4().hex}"
    encrypted_path = _encrypted_copy(path, encryption_key)
    try:
        connection, client = _services()
        with connection:
            connection.execute(
                "insert into retained_originals (object_key, owner_id, file_name, byte_size) values (%s,%s,%s,%s)",
                (key, owner, name, size),
            )
            try:
                client.upload_file(str(encrypted_path), bucket, key, Config=TransferConfig(use_threads=False))
            except Exception:
                # The pending row also lets the expiry job retry this deletion if storage is unreachable.
                connection.execute("update retained_originals set expires_at = now() where object_key = %s", (key,))
                raise
            connection.execute("update retained_originals set stored_at = now() where object_key = %s", (key,))
    finally:
        encrypted_path.unlink(missing_ok=True)


def delete_expired() -> int:
    bucket = os.environ["OPENBOOKS_STORAGE_BUCKET"]
    connection, client = _services()
    deleted = 0
    failure: Exception | None = None
    with connection:
        rows = connection.execute(
            "select object_key from retained_originals where deleted_at is null and expires_at <= now() "
            "order by expires_at, object_key limit 250"
        ).fetchall()
        for (key,) in rows:
            try:
                pages = client.get_paginator("list_multipart_uploads").paginate(Bucket=bucket, Prefix=key)
                for page in pages:
                    for upload in page.get("Uploads", ()):
                        if upload["Key"] == key:
                            client.abort_multipart_upload(Bucket=bucket, Key=key, UploadId=upload["UploadId"])
                client.delete_object(Bucket=bucket, Key=key)
            except Exception as error:
                # The row stays undeleted for the next run; one stuck object must not block the others.
                failure = failure or error
                continue
            connection.execute("update retained_originals set deleted_at = now() where object_key = %s", (key,))
            deleted += 1
    if failure is not None:
        raise failure
    return deleted


if __name__ == "__main__":
    print(f"Expired originals deleted: {delete_expired()}")
