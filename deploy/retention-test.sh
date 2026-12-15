#!/usr/bin/env bash
# Exercise original retention against throwaway PostgreSQL and S3-compatible storage (TLS, self-signed).
# Nothing here reads production settings, and every container, network and certificate is removed on exit.
#
#   docker build --build-arg OPENBOOKS_RETENTION_ENABLED=1 -f deploy/engine.Dockerfile -t openbooks-engine:retention-test .
#   bash deploy/retention-test.sh [engine-image]
set -euo pipefail
export MSYS_NO_PATHCONV=1

image=${1:-openbooks-engine:retention-test}
root=$(cd "$(dirname "$0")/.." && (pwd -W 2>/dev/null || pwd))
prefix=obret-$$
work=$(mktemp -d "$root/.retention-test.XXXXXX")

cleanup() {
  docker rm -f "$prefix-db" "$prefix-storage" "$prefix-engine" >/dev/null 2>&1 || true
  docker network rm "$prefix" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=storage" \
  -addext "subjectAltName=DNS:storage" -keyout "$work/storage.key" -out "$work/storage.crt" 2>/dev/null
chmod 644 "$work/storage.key" "$work/storage.crt"

docker network create "$prefix" >/dev/null
docker run -d --name "$prefix-db" --network "$prefix" --network-alias db \
  -e POSTGRES_PASSWORD=disposable postgres:17-alpine >/dev/null
docker run -d --name "$prefix-storage" --network "$prefix" --network-alias storage -v "$work:/certs:ro" \
  chrislusf/seaweedfs:latest server -s3 -s3.port=8333 -s3.cert.file=/certs/storage.crt -s3.key.file=/certs/storage.key >/dev/null

database=postgresql://postgres:disposable@db:5432/postgres
storage=https://storage:8333
engine_env=(
  -e AWS_CA_BUNDLE=/certs/storage.crt -e AWS_ACCESS_KEY_ID=disposable -e AWS_SECRET_ACCESS_KEY=disposable-secret
  -e AWS_DEFAULT_REGION=us-east-1
)

echo "== waiting for the disposable services"
docker run --rm --network "$prefix" -v "$work:/certs:ro" "$image" python -c "
import ssl, time, urllib.error, urllib.request, psycopg
context = ssl.create_default_context(cafile='/certs/storage.crt')
for attempt in range(90):
    try:
        psycopg.connect('$database').close()
        try:
            urllib.request.urlopen('$storage', context=context, timeout=3)
        except urllib.error.HTTPError:
            pass
        break
    except Exception:
        if attempt == 89:
            raise
        time.sleep(1)
"

echo "== integration tests"
docker run --rm --network "$prefix" --user root -v "$work:/certs:ro" -v "$root:/repo:ro" "${engine_env[@]}" \
  -e OPENBOOKS_TEST_RETENTION_DATABASE_URL="$database" -e OPENBOOKS_TEST_STORAGE_ENDPOINT="$storage" \
  -e PYTHONDONTWRITEBYTECODE=1 -w /repo/server "$image" sh -c \
  "pip install -q --root-user-action=ignore pytest httpx && python -m pytest -q -p no:cacheprovider tests/test_retention_integration.py tests/test_retention.py"

echo "== smoke: the image as it is deployed (upload, list, download, expiry worker)"
key=$(openssl rand -base64 32)
docker run -d --name "$prefix-engine" --network "$prefix" -v "$work:/certs:ro" "${engine_env[@]}" \
  -e OPENBOOKS_RETENTION_ENABLED=1 -e OPENBOOKS_RETENTION_DATABASE_URL="$database" \
  -e OPENBOOKS_RETENTION_ENCRYPTION_KEY="$key" -e OPENBOOKS_STORAGE_ENDPOINT="$storage" \
  -e OPENBOOKS_STORAGE_BUCKET=smoke -e OPENBOOKS_ENGINE_KEY=disposable-engine-key "$image" >/dev/null
docker exec -i "$prefix-engine" python - <<'PY'
import hashlib, json, os, time, urllib.error, urllib.request, uuid
import boto3, psycopg
from botocore.config import Config

s3 = boto3.client("s3", endpoint_url=os.environ["OPENBOOKS_STORAGE_ENDPOINT"], config=Config(s3={"addressing_style": "path"}))
s3.create_bucket(Bucket="smoke")
database = psycopg.connect(os.environ["OPENBOOKS_RETENTION_DATABASE_URL"], autocommit=True)
database.execute("drop table if exists retained_originals")
database.execute("""create table retained_originals (object_key text primary key, owner_id text not null,
    file_name text not null, byte_size bigint not null check (byte_size >= 0),
    created_at timestamptz not null default now(), expires_at timestamptz not null default (now() + interval '30 days'),
    stored_at timestamptz, deleted_at timestamptz)""")
owner = hashlib.sha256(b"smoke-user").hexdigest()

def call(path, headers=None, data=None):
    request = urllib.request.Request("http://127.0.0.1:8765" + path, data=data,
                                     headers={"x-openbooks-key": "disposable-engine-key", **(headers or {})})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()

for attempt in range(120):
    try:
        call("/healthz")
        break
    except OSError:
        time.sleep(1)
content = b"date,description,amount,balance\n2026-01-02,SMOKE-MARKER,-1.00,9.00\n"
boundary, job = uuid.uuid4().hex, uuid.uuid4().hex
body = (f'--{boundary}\r\nContent-Disposition: form-data; name="files"; filename="smoke.csv"\r\n'
        "Content-Type: text/csv\r\n\r\n").encode() + content + f"\r\n--{boundary}--\r\n".encode()
call("/v1/runs", {"content-type": f"multipart/form-data; boundary={boundary}", "x-openbooks-job": job,
                  "x-openbooks-retain-owner": owner}, body)
for attempt in range(120):
    if json.loads(call("/v1/runs", {"x-openbooks-job": job}))["done"]:
        break
    time.sleep(0.5)
[item] = json.loads(call("/v1/retained-originals", {"x-openbooks-retain-owner": owner}))["items"]
object_key = "originals/" + item["id"]
assert b"SMOKE-MARKER" not in s3.get_object(Bucket="smoke", Key=object_key)["Body"].read()
assert call(f"/v1/retained-originals/{item['id']}", {"x-openbooks-retain-owner": owner}) == content
database.execute("update retained_originals set expires_at = now()")
assert os.system("python -m openbooks_server.retention") == 0
assert not s3.list_objects_v2(Bucket="smoke").get("Contents")
assert database.execute("select count(*) from retained_originals where deleted_at is not null").fetchone() == (1,)
try:
    call(f"/v1/retained-originals/{item['id']}", {"x-openbooks-retain-owner": owner})
except urllib.error.HTTPError as error:
    assert error.code == 404
else:
    raise AssertionError("an expired original was served")
leftovers = [name for name in os.listdir("/tmp") if name.startswith("openbooks-")]
assert not leftovers, leftovers
print("smoke passed: upload, ciphertext at rest, list, download, expiry, no temporary files left")
PY
echo "== retention checks passed"
