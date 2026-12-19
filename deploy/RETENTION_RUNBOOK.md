# Retained originals: operator runbook

Background and design are in [the handoff guide](RETENTION_HANDOFF.md). Every secret named here belongs in the deployment secret store, on the engine only.

## Two-VPS production checkpoint (2026-12-12)

The expiry timer runs on the inference VPS. Its service invokes
`docker exec openbooks-ocr-upload python -m openbooks_server.retention`.
The ingress VPS retains a stopped rollback container named `openbooks-upload-engine`.
Keep the ingress timer disabled. When reinstalling the template below, substitute
the live upload container name before starting the service. Verify a scheduled
run with `systemctl show openbooks-originals-expiry.service -p Result -p ExecMainExitTimestamp`.
Check the database for expired, undeleted rows. A zero-row run verifies scheduling
and database access only. Test object deletion with disposable storage.

## Enable

1. Apply `web/migrations/004_retained_originals.sql` to the retention database. Give the engine's database role `select`, `insert` and `update` on `retained_originals`.
2. Create a private bucket. Set `OPENBOOKS_STORAGE_ENDPOINT` (HTTPS), `OPENBOOKS_STORAGE_REGION` (the region Neon shows for that endpoint), `OPENBOOKS_STORAGE_BUCKET`, `OPENBOOKS_STORAGE_ACCESS_KEY_ID` and `OPENBOOKS_STORAGE_SECRET_ACCESS_KEY`. The Compose files pass the last three to the engine as the standard `AWS_*` variables; a container started by hand needs `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `AWS_DEFAULT_REGION`.
3. Create the encryption key: `python -c "import base64,secrets; print(base64.b64encode(secrets.token_bytes(32)).decode())"`. Store it separately from the storage credentials. Losing it makes every object it encrypted unrecoverable.
4. Set `OPENBOOKS_ENGINE_KEY`. The engine trusts the owner header from whoever holds this key.
5. Build the engine with `OPENBOOKS_RETENTION_ENABLED=1` and run it with the same value.
6. Install the expiry timer on the engine host. The service runs `docker exec openbooks-upload-engine`; if your engine container has another name, change `ExecStart` first.

   ```sh
   sudo cp deploy/openbooks-originals-expiry.service deploy/openbooks-originals-expiry.timer /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now openbooks-originals-expiry.timer
   sudo systemctl start openbooks-originals-expiry.service
   journalctl -u openbooks-originals-expiry.service -n 20
   ```

7. Only then set `OPENBOOKS_RETENTION_ENABLED=1` on the web server and rebuild it with `NEXT_PUBLIC_OPENBOOKS_RETENTION_ENABLED=1`. The two must agree.
8. With a synthetic file, check an opted-in upload (appears under **Saved originals**, downloads byte for byte, the object in the bucket starts with `OBRET`) and an ordinary upload (appears nowhere).

## Test before deploying

On any machine with Docker, using throwaway services only:

```sh
docker build --build-arg OPENBOOKS_RETENTION_ENABLED=1 -f deploy/engine.Dockerfile -t openbooks-engine:retention-test .
bash deploy/retention-test.sh
```

`deploy/rollout.sh` starts its candidate container without any retention variable. Keep it that way: never hand production database, storage or key material to a candidate.

## Rotate the encryption key

1. Compute the ID of the current key before replacing it:

   ```sh
   python -c "import base64,hashlib,os; k=base64.b64decode(os.environ['OPENBOOKS_RETENTION_ENCRYPTION_KEY']); print(hashlib.sha256(k).digest()[:16].hex())"
   ```

2. Generate a new key and set it as `OPENBOOKS_RETENTION_ENCRYPTION_KEY`.
3. Set `OPENBOOKS_RETENTION_DECRYPTION_KEYS={"<old-id>":"<old-base64-key>"}`, keeping every earlier key that still has objects.
4. Redeploy every engine, then download one object saved before the change and one saved after it.
5. Remove an old key only after 30 days have passed since the last engine stopped using it for new uploads, and the expiry backlog below is empty.

If a key is exposed, rotating it does not protect objects already encrypted with it. Expire them (see below) and treat storage access as compromised too.

## Watch the expiry worker

The timer runs every minute. Each run handles up to 250 expired rows. An object that fails to delete stays undeleted and is retried on the next run; the others are still processed, and the run exits non-zero.

```sh
systemctl list-timers openbooks-originals-expiry.timer
journalctl -u openbooks-originals-expiry.service --since "1 hour ago"
```

Anything returned by this query is overdue. Alert on it:

```sql
select object_key, expires_at, stored_at
from retained_originals
where deleted_at is null and expires_at < now() - interval '15 minutes'
order by expires_at;
```

Fix the cause (credentials, bucket, endpoint, database role), then `sudo systemctl start openbooks-originals-expiry.service`. Do not set `deleted_at` by hand: it records that storage confirmed the deletion.

## Objects saved before encryption

**Disposition: delete them by expiring them.** They are plaintext, the download endpoint refuses them (HTTP 502), and there is deliberately no plaintext fallback and no migration tool. Retention was an opt-in 30-day copy, so owners lose a convenience copy, not their source file. Tell affected users if there are any.

Run this once, after the encrypting engine is the only one writing. Use the UTC time of that cutover:

```sql
-- inventory
select count(*), min(created_at), max(created_at)
from retained_originals
where deleted_at is null and created_at < '<cutover>';

-- expire; the worker deletes the objects and records deleted_at
update retained_originals set expires_at = now()
where deleted_at is null and created_at < '<cutover>';
```

Rerun the inventory until the count is zero. To confirm an individual object's format, its first six bytes are `OBRET\x01` when encrypted.

If an operator must keep them instead, that is a separate, reviewed migration: read each legacy object, encrypt it with the current format, verify the replacement downloads, and only then remove the plaintext.

## Disable

1. Set `OPENBOOKS_RETENTION_ENABLED=0` on the web server and rebuild it with `NEXT_PUBLIC_OPENBOOKS_RETENTION_ENABLED=0`. This stops new opt-ins and hides **Saved originals**.
2. **Keep the engine built with `OPENBOOKS_RETENTION_ENABLED=1`, and keep the timer running**, until this returns zero. An engine built without retention has no storage client, so the expiry worker cannot run in it.

   ```sql
   select count(*) from retained_originals where deleted_at is null;
   ```

   To delete everything now instead of waiting up to 30 days: `update retained_originals set expires_at = now() where deleted_at is null;`
3. Then disable the timer, rebuild the engine without retention, and revoke the storage credentials and database role.

## What is not encrypted

File contents are encrypted. The database columns `owner_id` (a SHA-256 of the user ID), `file_name`, `byte_size` and the timestamps are not application-encrypted, and rows remain after deletion. Restrict database access and backups accordingly.
