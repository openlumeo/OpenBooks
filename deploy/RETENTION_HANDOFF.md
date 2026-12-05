# Open Books retained originals: implementation context and handoff

**Handoff owners: Devjyoti and Rohit**
**Status:** encrypted storage, owner-scoped API, workspace UI, integration coverage, the isolated engine exercise and the [operator runbook](RETENTION_RUNBOOK.md) are in place. The checks that still need a real deployment are listed under [Still to verify](#still-to-verify).

## Why this work exists

Open Books processes bank and financial statements. Uploads normally live only for one processing run, but the workspace has an explicit opt-in that requests 30-day retention of the uploaded originals. Neon Object Storage is S3-compatible, but does not support its bucket-encryption configuration API. Therefore, Open Books must encrypt file contents before sending them to object storage. The application uses AES-256-GCM for authenticated encryption; this is ordinary symmetric encryption and is not a post-quantum algorithm.

The metadata table is separate from the encrypted object. It stores the object key, owner hash, filename, byte size, creation/expiry times, and upload/deletion status. These fields are not application-encrypted and must be treated as sensitive metadata.

## Current flow

1. A signed-in user selects retention in the workspace. The web server issues an upload token whose HMAC covers the run ID, expiration, and SHA-256 hash of the authenticated user ID.
2. Caddy validates the token and forwards the owner hash to the engine. The browser cannot choose the owner value.
3. When retention is enabled, the engine inserts a pending metadata row, streams the staged original through AES-256-GCM to a restricted temporary file, uploads the encrypted file, and records `stored_at`. Failed uploads are marked immediately expired for cleanup.
4. The engine object format is `OBRET\x01 | 16-byte key ID | 12-byte nonce | ciphertext | 16-byte GCM tag`. The header is authenticated as additional data. Ciphertext is processed in 1 MiB chunks.
5. A logged-in user lists originals through the website API. The web server derives the owner hash from the active session and forwards it to the engine over the authenticated server-to-server connection.
6. For downloads, the engine queries by both opaque object ID and owner hash, and requires the record to be stored, undeleted, and unexpired. It downloads the encrypted object, authenticates/decrypts it into a mode-restricted temporary file, and only returns the file after GCM tag verification succeeds. The temporary plaintext is deleted after the response.
7. The expiry system service invokes `python -m openbooks_server.retention`; it deletes expired objects and marks `deleted_at` only after storage confirms deletion.

## Code map

- `server/openbooks_server/retention.py`: key validation/keyring, encryption framing, object upload, owner-scoped listing/download, authenticated decryption, and expiry deletion.
- `server/openbooks_server/execution.py`: engine routes `GET /v1/retained-originals` and `GET /v1/retained-originals/{id}`.
- `web/app/api/upload-token/route.ts`: authenticated upload token and owner binding.
- `web/app/api/retained-originals/route.ts` and `web/app/api/retained-originals/[id]/route.ts`: session-authenticated list/download proxy routes.
- `web/lib/server/limiter.ts`: shared low-volume limit for saved-original operations.
- `web/migrations/004_retained_originals.sql`: metadata schema and expiry index.
- `deploy/compose*.yaml`, `compose.yaml`, `deploy/engine.Dockerfile`, `web/Dockerfile`, and `deploy/rollout.sh`: feature flags, optional dependency install, and deployment wiring.
- `deploy/openbooks-originals-expiry.service` and `.timer`: recurring expiry cleanup.
- `web/components/workspace/saved-originals.tsx` and `web/lib/workspace/saved-originals.ts`: the signed-in **Saved originals** view and its client calls.
- `server/tests/test_retention.py`, `web/tests/api-retained-originals.test.ts` and `web/tests/saved-originals.test.ts`: focused crypto, ownership, API, and client checks.
- `server/tests/test_retention_integration.py` and `deploy/retention-test.sh`: integration tests and a smoke run against disposable PostgreSQL and S3-compatible storage.

## Configuration and key rotation

Keep all storage/database credentials and encryption keys in the deployment secret store. They belong on the engine; do not expose them to the browser, public build arguments, logs, or source control.

- `OPENBOOKS_RETENTION_ENABLED=1`: install retention dependencies and enable retention APIs/upload opt-in.
- `NEXT_PUBLIC_OPENBOOKS_RETENTION_ENABLED=1`: show the opt-in control in the web build.
- `OPENBOOKS_RETENTION_ENCRYPTION_KEY`: base64 of exactly 32 random bytes; used for new uploads and is automatically included in the decryption key set.
- `OPENBOOKS_RETENTION_DECRYPTION_KEYS`: optional JSON object from old key IDs to their base64 key values. A key ID is the first 16 bytes of SHA-256(key), encoded as 32 lowercase hexadecimal characters.
- `OPENBOOKS_RETENTION_DATABASE_URL`: database role needs select/insert/update on `retained_originals`.
- `OPENBOOKS_STORAGE_ENDPOINT`, `OPENBOOKS_STORAGE_BUCKET`, `OPENBOOKS_STORAGE_REGION`, `OPENBOOKS_STORAGE_ACCESS_KEY_ID`, `OPENBOOKS_STORAGE_SECRET_ACCESS_KEY`: HTTPS S3-compatible storage config.

Rotation procedure:

1. Preserve the current key securely and calculate its ID before replacing it: `python -c "import base64,hashlib,os; k=base64.b64decode(os.environ['OPENBOOKS_RETENTION_ENCRYPTION_KEY']); print(hashlib.sha256(k).digest()[:16].hex())"`.
2. Generate a new base64 32-byte key and deploy it as `OPENBOOKS_RETENTION_ENCRYPTION_KEY`.
3. Add every still-needed prior key as `{"<old-id>":"<old-base64-key>"}` in `OPENBOOKS_RETENTION_DECRYPTION_KEYS`. The key ID in each object selects the decryption key.
4. Verify one new upload and one old-object download. Keep old keys until their objects have expired or have been re-encrypted and verified. Removing a needed key makes its objects unrecoverable.

## API contract

- `GET /api/retained-originals`: requires a valid user session; returns at most 100 of that user's unexpired, stored, undeleted originals, with opaque `id`, `name`, `size`, and ISO expiry timestamp.
- `GET /api/retained-originals/{id}`: requires a valid user session; `id` must be 32 lowercase hex characters; returns the original as an attachment.
- Both routes are rate limited and use no-store response headers. The browser never sends an owner hash or bucket key. Cross-owner and expired records return not found.
- The engine API is intended for the website service, protected by `OPENBOOKS_ENGINE_KEY`. Do not publish an unauthenticated direct engine route.

## Still to verify

These need a deployment and were not covered by the checks below:

1. Click through **Saved originals** in a browser with a real signed-in session.
2. An authenticated opted-in upload through the web server's upload token and Caddy to the engine. The disposable run sends the owner header to the engine directly.
3. Upload, download, and expiry against the real Neon database and object storage.
4. Install the expiry timer on the engine host and confirm that it runs.
5. Inventory pre-encryption objects and expire them as the [runbook](RETENTION_RUNBOOK.md#objects-saved-before-encryption) describes.

## Acceptance criteria

- No retained content is uploaded as plaintext; a failed/invalid key configuration fails closed.
- No plaintext is returned before AES-GCM authentication completes; corrupt and unknown-key objects fail closed.
- A user can only enumerate/download their own unexpired retained originals through a signed-in session.
- Current and retained old keys decrypt their matching objects; wrong IDs/keys do not.
- Expired originals are deleted and database state is updated only after storage deletion succeeds; failed deletions retry.
- Temp plaintext files are removed after completed or failed downloads.
- UI, API, and engine all remain unavailable when retention is disabled.
- Documentation accurately states that filename/owner/size metadata remains visible in the database and that legacy plaintext objects need an explicit disposition.

## Checks already run in this change

Run on 2026-12-05 on this branch's changes merged with `main`:

- Engine image build with retention on and off — passed.
- `bash deploy/retention-test.sh` (disposable PostgreSQL and TLS S3-compatible storage) — 17 tests passed; the upload, list, download, and expiry smoke passed.
- `server/tests` without `boto3` installed — 273 passed, 3 skipped.
- Full Python suite with `OB_SLOW=1 OB_PACKAGING=1` in a Linux container, and the frozen-behaviour comparison — passed, no differences.
- `pnpm typecheck` and `pnpm test` in `web/` — passed; 1051 tests passed, 1 skipped.
- Web image build with retention on — passed.
- Root, inference, and replica Compose configurations with retention off and on — valid. The root file needs `OPENBOOKS_SITE_ADDRESS`.
- `ruff check` on the retention server code and tests — passed.

Rerun the same day after merging the later OCRia and Rust model work from `main` (#27, #28): engine image builds with retention on and off, `deploy/retention-test.sh`, the web image build and the Compose checks passed; `server/tests` without `boto3` gave 276 passed, 3 skipped; web typecheck and tests were unchanged. The Linux full suite was not rerun locally after that merge, and CI did not reach it at the time because the Rust step inherited from `main` failed first; #29 fixes that.
