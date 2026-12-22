# OpenBooks deployment and accounting handoff

## Production configuration

Keep values in the hosting provider or a secret manager. Never put private values in public build variables, Git, logs or support tickets. Check names with `pnpm exec wrangler secret list` from web. Set individual Worker secrets with `pnpm exec wrangler secret put NAME`. Coordinate any shared key change with both engine services.

| Setting | Where to obtain it and where it goes |
|---|---|
| DATABASE_URL | Neon Console → production branch → Connect → pooled Postgres URL, including TLS settings. Store on the Worker. Use a direct connection for pending migrations in web/migrations, first on a test branch. Check applied versions before running anything. |
| NEON_AUTH_BASE_URL | Copy the Auth endpoint of the same Neon branch into the Worker. Allow https://books.openlumeo.com in trusted origins. Configure the intended sign-in providers and test their callbacks. |
| NEON_AUTH_COOKIE_SECRET | Generate independently with openssl rand -base64 32 and store on the Worker. Replacing it can end active sessions. |
| OPENBOOKS_ENGINE_URL | Public HTTPS upload gateway in web/wrangler.jsonc. Verify DNS, certificate and routing. |
| OPENBOOKS_ENGINE_KEY | Generate a separate random key. Set the same value on the Worker, upload gateway and inference service. |
| OPENBOOKS_REMOTE_ENGINE_URL | Private inference URL reachable from the gateway for deploy/compose.vps.yaml. Use the existing private tunnel address. Check connectivity from inside the gateway container. |
| OPENBOOKS_INFERENCE_BIND_IP, OPENBOOKS_INFERENCE_PORT | Inference compose defaults to 127.0.0.1 and 8765. Keep the endpoint private. |
| OPENBOOKS_OCR_PROVIDER, OPENBOOKS_CPU_THREADS, OPENBOOKS_ENGINE_MEMORY_LIMIT | Inference compose defaults to ocria-nano, 2 threads and 2g. Verify weights, calibration and container memory against scan fixtures. Keep OPENBOOKS_ALLOW_REMOTE_OCR off unless explicitly authorized. |
| NPM_TOKEN | npm publishing credential with write rights for @lumeo_hq/openbooks. GitHub Actions reads it as a secret in the npm job. Use a new package version and verify a clean install after publish. PyPI is retired. |

Optional settings

- Q&A uses OPENBOOKS_LLM_API_KEY and OPENBOOKS_LLM_MODEL from the provider, plus OPENBOOKS_LLM_BASE_URL for a custom endpoint. These are independent of OCR.
- Upload signing uses OPENBOOKS_UPLOAD_SECRET when configured and otherwise falls back to OPENBOOKS_ENGINE_KEY. Keep issuer and verifier consistent.
- Saved originals are disabled by default. To enable, provision a private bucket and a retention database. Set OPENBOOKS_RETENTION_DATABASE_URL, OPENBOOKS_STORAGE_ENDPOINT, OPENBOOKS_STORAGE_BUCKET, OPENBOOKS_STORAGE_REGION, OPENBOOKS_STORAGE_ACCESS_KEY_ID and OPENBOOKS_STORAGE_SECRET_ACCESS_KEY on the retention service. Generate a dedicated base64 32-byte OPENBOOKS_RETENTION_ENCRYPTION_KEY and preserve old keys for decryption during rotation. Configure expiry cleanup per deploy/RETENTION_HANDOFF.md. Set OPENBOOKS_RETENTION_ENABLED=1 on web and engine and NEXT_PUBLIC_OPENBOOKS_RETENTION_ENABLED=1 at web build time only after testing opt-in, deletion and expiry.

## Reproduce the accounting smoke test

Use the repository engine environment with packages/py/openbooks/src on PYTHONPATH. These commands use the internal reference engine. The npm-native migration needs equivalent coverage.

~~~powershell
$source = 'web/public/examples/statement.csv'
$r = python -m openbooks run $source --currency INR --date-order dmy --out out --machine | ConvertFrom-Json
if ($r.status -ne 'ok') { throw 'Statement was refused' }
python -m openbooks export $r.output --source $source --currency INR --date-order dmy --format sap --out out/sap.csv
if ($LASTEXITCODE) { throw 'SAP export failed' }
python -m openbooks export $r.output --source $source --currency INR --date-order dmy --format tally --bank-ledger Bank --clearing-ledger Clearing --out out/tally.xml
if ($LASTEXITCODE) { throw 'Tally export failed' }
~~~

Expect INR 1,000 opening, 100 debit, 50 credit and 950 closing. Check two balanced vouchers, one Payment and one Receipt. Replace sample ledger names with distinct existing ledgers. Refuse ambiguous dates or unverified statements. Preserve source re-verification.

## ERP acceptance before live posting

No SAP or Tally environment variables are read today. The Office HTTP route rejects both formats. The local exports do not establish ERP acceptance.

- TallyPrime administrator supplies a test company, exact ledger names, currency, fiscal period and voucher settings. Import XML into a disposable company first. Compare voucher counts and balances against a manual example. For automated delivery build a local connector using the configured [Tally XML gateway](https://help.tallysolutions.com/xml-integration/), normally on port 9000. Keep it private. Inspect import errors and resulting voucher IDs.
- SAP administrator confirms product and version, sandbox, company code, G/L accounts, currency, posting period, document type and required cost objects. Obtain the tenant-specific import template or API contract. For S/4HANA Cloud Public Edition evaluate [Journal Entry Post](https://help.sap.com/docs/SAP_S4HANA_CLOUD/b978f98fc5884ff2aeb10c8fdeb8a43b/22a267e571e948499fda007a65b27c64.html). Obtain the communication arrangement, endpoint and supported authentication from the administrator. Map both sides of each entry. Current CSV contains statement hash, line, date, currency, debit and credit only.
- Require explicit approval, durable duplicate prevention by tenant, company, statement hash and line, and reconciliation of remote IDs before retrying uncertain submissions. Test duplicate submission, closed period, invalid ledger, partial rejection, timeout, reversal and refund in a sandbox. Require accountant sign-off before enabling writes.

## Release checks

Build public assets, run web tests, complete the OpenNext build and Wrangler dry run, then verify preview and production. Run node deploy/smoke.mjs https://books.openlumeo.com. Check real sign-in, review and refusal links, API key lifecycle, uploads, downloads and a clean npm CLI and MCP session. Require Python-free package testing before claiming standalone Rust support.
