"""Retention against a real database and S3-compatible store. Disposable services only.

Run with `bash deploy/retention-test.sh`. Skipped unless OPENBOOKS_TEST_RETENTION_DATABASE_URL and
OPENBOOKS_TEST_STORAGE_ENDPOINT are set. The production variable names are deliberately not read.
"""
import base64
import hashlib
import json
import os
import tempfile
import time
import uuid
from pathlib import Path

import pytest

DATABASE_URL = os.environ.get("OPENBOOKS_TEST_RETENTION_DATABASE_URL", "")
STORAGE_ENDPOINT = os.environ.get("OPENBOOKS_TEST_STORAGE_ENDPOINT", "")
if not (DATABASE_URL and STORAGE_ENDPOINT):
    pytest.skip("disposable retention services are not configured", allow_module_level=True)

import boto3  # noqa: E402
import psycopg  # noqa: E402
from botocore.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from openbooks_server import retention  # noqa: E402
from openbooks_server.app import app  # noqa: E402

OWNER = hashlib.sha256(b"user-one").hexdigest()
OTHER = hashlib.sha256(b"user-two").hexdigest()
OLD_KEY = base64.b64encode(bytes(range(32))).decode()
NEW_KEY = base64.b64encode(bytes(reversed(range(32)))).decode()
CONTENT = b"date,description,amount,balance\n2026-01-02,PRIVATE-PAYEE-MARKER,-1.00,9.00\n"
MIGRATION = Path(__file__).resolve().parents[2] / "web" / "migrations" / "004_retained_originals.sql"


def key_id(encoded: str) -> str:
    return hashlib.sha256(base64.b64decode(encoded)).digest()[:16].hex()


class Sandbox:
    def __init__(self, bucket, s3, temp):
        self.bucket, self.s3, self.temp = bucket, s3, temp

    def sql(self, statement, params=()):
        with psycopg.connect(DATABASE_URL, autocommit=True) as connection:
            cursor = connection.execute(statement, params)
            return cursor.fetchall() if cursor.description else []

    def objects(self):
        return [item["Key"] for item in self.s3.list_objects_v2(Bucket=self.bucket).get("Contents", [])]

    def read(self, key):
        return self.s3.get_object(Bucket=self.bucket, Key=key)["Body"].read()

    def leftovers(self):
        return [path.name for path in self.temp.iterdir()]

    def settled(self):
        """Wait for the engine to remove every temporary file it created."""
        deadline = time.monotonic() + 10
        while self.leftovers() and time.monotonic() < deadline:
            time.sleep(0.05)
        return self.leftovers()


@pytest.fixture
def sandbox(monkeypatch, tmp_path):
    bucket = f"originals-{uuid.uuid4().hex[:12]}"
    for name, value in {
        "OPENBOOKS_RETENTION_ENABLED": "1",
        "OPENBOOKS_RETENTION_DATABASE_URL": DATABASE_URL,
        "OPENBOOKS_RETENTION_ENCRYPTION_KEY": OLD_KEY,
        "OPENBOOKS_RETENTION_DECRYPTION_KEYS": "",
        "OPENBOOKS_STORAGE_ENDPOINT": STORAGE_ENDPOINT,
        "OPENBOOKS_STORAGE_BUCKET": bucket,
        "AWS_ACCESS_KEY_ID": "disposable",
        "AWS_SECRET_ACCESS_KEY": "disposable-secret",
        "AWS_DEFAULT_REGION": "us-east-1",
    }.items():
        monkeypatch.setenv(name, value)
    temp = tmp_path / "engine-tmp"
    temp.mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(temp))
    s3 = boto3.client("s3", endpoint_url=STORAGE_ENDPOINT, config=Config(s3={"addressing_style": "path"}))
    s3.create_bucket(Bucket=bucket)
    box = Sandbox(bucket, s3, temp)
    box.sql("drop table if exists retained_originals")
    box.sql(MIGRATION.read_text(encoding="utf-8"))
    yield box
    for key in box.objects():
        s3.delete_object(Bucket=bucket, Key=key)
    s3.delete_bucket(Bucket=bucket)


@pytest.fixture
def client():
    headers = {"x-openbooks-key": os.environ["OPENBOOKS_ENGINE_KEY"]} if os.environ.get("OPENBOOKS_ENGINE_KEY") else {}
    with TestClient(app, headers=headers) as test_client:
        yield test_client


def upload(client, owner=None, content=CONTENT, name="statement.csv"):
    job = uuid.uuid4().hex
    headers = {"x-openbooks-job": job}
    if owner:
        headers["x-openbooks-retain-owner"] = owner
    response = client.post("/v1/runs", headers=headers, files={"files": (name, content, "text/csv")})
    assert response.status_code == 202, response.text
    events, cursor = [], 0
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        body = client.get(f"/v1/runs?cursor={cursor}", headers={"x-openbooks-job": job}).json()
        events += body["events"]
        cursor = body["cursor"]
        if body["done"]:
            return events
        time.sleep(0.05)
    pytest.fail("upload job did not finish")


def listed(client, owner=OWNER):
    response = client.get("/v1/retained-originals", headers={"x-openbooks-retain-owner": owner})
    assert response.status_code == 200, response.text
    return response.json()["items"]


def download(client, identifier, owner=OWNER):
    return client.get(f"/v1/retained-originals/{identifier}", headers={"x-openbooks-retain-owner": owner})


def test_only_opted_in_uploads_are_retained_and_only_as_ciphertext(sandbox, client):
    upload(client)
    assert sandbox.objects() == []
    assert sandbox.sql("select count(*) from retained_originals") == [(0,)]

    upload(client, OWNER)
    [key] = sandbox.objects()
    stored = sandbox.read(key)
    assert stored.startswith(retention._MAGIC)
    assert b"PRIVATE-PAYEE-MARKER" not in stored
    [item] = listed(client)
    assert (f"originals/{item['id']}", item["name"], item["size"]) == (key, "statement.csv", len(CONTENT))
    response = download(client, item["id"])
    assert response.status_code == 200
    assert response.content == CONTENT
    assert "statement.csv" in response.headers["content-disposition"]
    assert "no-store" in response.headers["cache-control"]
    assert sandbox.settled() == []


def test_other_owners_and_malformed_ids_are_denied(sandbox, client):
    upload(client, OWNER)
    [item] = listed(client)
    assert listed(client, OTHER) == []
    assert download(client, item["id"], OTHER).status_code == 404
    for identifier in ("not-an-id", item["id"].upper(), item["id"] + "0", "f" * 32):
        assert download(client, identifier).status_code == 404
    assert client.get("/v1/retained-originals").status_code == 404
    assert download(client, item["id"], "short").status_code == 404
    assert sandbox.settled() == []


def test_disabled_retention_hides_the_api_and_refuses_opt_in(sandbox, client, monkeypatch):
    upload(client, OWNER)
    [item] = listed(client)
    monkeypatch.setenv("OPENBOOKS_RETENTION_ENABLED", "0")
    assert client.get("/v1/retained-originals", headers={"x-openbooks-retain-owner": OWNER}).status_code == 404
    assert download(client, item["id"]).status_code == 404
    response = client.post("/v1/runs", headers={"x-openbooks-job": uuid.uuid4().hex, "x-openbooks-retain-owner": OWNER},
                           files={"files": ("statement.csv", CONTENT, "text/csv")})
    assert response.status_code == 503
    assert len(sandbox.objects()) == 1


def test_tampered_unknown_key_and_legacy_plaintext_objects_fail_closed(sandbox, client, monkeypatch):
    upload(client, OWNER)
    [item] = listed(client)
    key = f"originals/{item['id']}"
    original = sandbox.read(key)

    tampered = bytearray(original)
    tampered[-20] ^= 1
    sandbox.s3.put_object(Bucket=sandbox.bucket, Key=key, Body=bytes(tampered))
    response = download(client, item["id"])
    assert response.status_code == 502
    assert b"PRIVATE-PAYEE-MARKER" not in response.content

    sandbox.s3.put_object(Bucket=sandbox.bucket, Key=key, Body=original)
    monkeypatch.setenv("OPENBOOKS_RETENTION_ENCRYPTION_KEY", NEW_KEY)
    assert download(client, item["id"]).status_code == 502

    sandbox.s3.put_object(Bucket=sandbox.bucket, Key=key, Body=CONTENT)
    response = download(client, item["id"])
    assert response.status_code == 502
    assert b"PRIVATE-PAYEE-MARKER" not in response.content
    assert sandbox.settled() == []


def test_rotation_keeps_old_objects_readable(sandbox, client, monkeypatch):
    upload(client, OWNER, name="before.csv")
    monkeypatch.setenv("OPENBOOKS_RETENTION_ENCRYPTION_KEY", NEW_KEY)
    monkeypatch.setenv("OPENBOOKS_RETENTION_DECRYPTION_KEYS", json.dumps({key_id(OLD_KEY): OLD_KEY}))
    upload(client, OWNER, name="after.csv")
    items = {item["name"]: item["id"] for item in listed(client)}
    for identifier in items.values():
        assert download(client, identifier).content == CONTENT
    header = len(retention._MAGIC)
    assert sandbox.read(f"originals/{items['after.csv']}")[header:header + 16].hex() == key_id(NEW_KEY)
    assert sandbox.settled() == []


def test_expiry_deletes_and_retries_after_a_storage_failure(sandbox, client, monkeypatch):
    upload(client, OWNER)
    [item] = listed(client)
    sandbox.sql("update retained_originals set expires_at = now()")
    assert listed(client) == []
    assert download(client, item["id"]).status_code == 404

    monkeypatch.setenv("OPENBOOKS_STORAGE_BUCKET", "missing-bucket")
    with pytest.raises(Exception, match="NoSuchBucket"):
        retention.delete_expired()
    assert sandbox.sql("select deleted_at from retained_originals") == [(None,)]

    monkeypatch.setenv("OPENBOOKS_STORAGE_BUCKET", sandbox.bucket)
    assert len(sandbox.objects()) == 1
    assert retention.delete_expired() == 1
    assert sandbox.objects() == []
    assert sandbox.sql("select deleted_at is not null from retained_originals") == [(True,)]
    assert retention.delete_expired() == 0


def test_failed_storage_upload_stops_the_run_and_is_left_for_cleanup(sandbox, client, monkeypatch):
    monkeypatch.setenv("OPENBOOKS_STORAGE_BUCKET", "missing-bucket")
    events = upload(client, OWNER)
    assert [event["event"] for event in events] == ["error"]
    assert sandbox.sql("select stored_at, expires_at <= now() from retained_originals") == [(None, True)]
    assert listed(client) == []
    monkeypatch.setenv("OPENBOOKS_STORAGE_BUCKET", sandbox.bucket)
    assert retention.delete_expired() == 1
    assert sandbox.settled() == []
