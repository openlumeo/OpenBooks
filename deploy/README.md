# Deploy Open Books on one host

For separate inference and website hosts, follow the [inference rollout](../docs/INFERENCE_ROLLOUT.md).

## Worker and HTTP API release checks

Use a clean checkout without developer dotenv files. The web package's Worker
scripts clear OpenNext's generated environment module before publishing. Keep
`fetch_redirect_error` enabled so authenticated engine calls reject redirects.
Verify the Worker preview with `node deploy/smoke.mjs https://PREVIEW_HOST` before
promoting it. Health alone does not exercise the database-backed limiter.
Avoid rolling back to older bundles containing local environment values.

For the v1 preview, apply `web/migrations/005_api_v1.sql` to an isolated PostgreSQL
branch using the server role that owns the API tables and functions. Verify
`001_rate_buckets.sql` is installed. Keep the database role server-only. Sign in
at `/app/settings/api`, create a disposable key, submit the synthetic CSV, check
usage, revoke the key and confirm the next usage query returns 401. The preview
has no payment integration. Never run the migration against production as part
of a Worker incident repair.

Docker Compose runs Caddy, the Next.js website, and the Python engine on the same Linux host. The engine's port is private to the Compose network. The engine image includes the calibrated model and preloads EasyOCR's English weights during the build. The website waits for the engine to report that both are available.

Point the website DNS record at the host and make ports 80 and 443 available to Caddy. With Docker Engine and the Compose plugin installed, run these commands from the repository root:

```sh
# Set DATABASE_URL, NEON_AUTH_BASE_URL, NEON_AUTH_COOKIE_SECRET and OPENBOOKS_ENGINE_KEY in the host environment.
# OPENBOOKS_UPLOAD_SECRET defaults to the shared engine key. Use a separate secret for direct uploads.
export OPENBOOKS_SITE_ADDRESS=books.example.com
python deploy/build-public-assets.py
docker compose config --quiet
docker compose up -d --build --wait
node deploy/smoke.mjs "https://$OPENBOOKS_SITE_ADDRESS"
```

The smoke test checks health, runs a packaged statement with explicit INR and day-first dates, and verifies its expected transaction fields and model provenance. Pass a path to a PNG or JPEG as the second argument to verify OCR and role inference too. Use a synthetic image when checking a newly deployed instance.

The self-hosted upload route accepts up to 2 GiB of file data per run and allows 1 MiB for multipart framing and fields. The engine writes one temporary copy and removes it after processing. Give the engine temporary volume room for concurrent uploads. A single upload stops if the host approaches its free-space reserve. Text formats retain their 64 MiB parser limit. Large uploads use the streaming self-hosted route.

### Optional original retention

Keep retention flags off until the deletion worker is running. Apply `web/migrations/004_retained_originals.sql` and provision a private Neon Object Storage bucket. Neon [does not support S3 bucket-encryption configuration](https://neon.com/docs/storage/s3-compatibility#not-supported), so Open Books encrypts each opted-in original with streaming AES-256-GCM before upload; the encrypted object is authenticated and versioned. The Compose configuration installs the server's `retention` extra when `OPENBOOKS_RETENTION_ENABLED=1`. Configure `OPENBOOKS_RETENTION_DATABASE_URL`, an HTTPS `OPENBOOKS_STORAGE_ENDPOINT`, `OPENBOOKS_STORAGE_BUCKET`, `OPENBOOKS_STORAGE_REGION` (the region shown by Neon for that endpoint), `OPENBOOKS_STORAGE_ACCESS_KEY_ID`, `OPENBOOKS_STORAGE_SECRET_ACCESS_KEY`, and `OPENBOOKS_RETENTION_ENCRYPTION_KEY` on the upload engine. Generate a 32-byte key with `python -c "import base64,secrets; print(base64.b64encode(secrets.token_bytes(32)).decode())"`; put it in the deployment secret store and keep it separate from the S3 credentials. Set `OPENBOOKS_RETENTION_DECRYPTION_KEYS` only when old objects must remain readable after key rotation. The database role needs insert, select, and update access to `retained_originals`. Keep these credentials on the VPS.

The key identifier is embedded in each encrypted object. To rotate keys, set a new `OPENBOOKS_RETENTION_ENCRYPTION_KEY` and set `OPENBOOKS_RETENTION_DECRYPTION_KEYS` to a JSON object mapping each old key ID (the first 16 bytes of SHA-256, written as 32 lowercase hex characters) to its base64 key. Keep old keys in the secret store until their objects expire or are migrated. The signed-in owner can list originals with `GET /api/retained-originals` and download one with `GET /api/retained-originals/{id}`; the engine checks ownership and expiry and authenticates the full GCM tag before returning plaintext. Requests are rate limited and marked no-store. Original contents are encrypted; the retention database's filename, size, and owner metadata are not application-encrypted. Existing originals written before encryption remain plaintext in storage and are deliberately not downloadable through these endpoints; disable retention until they expire, delete them, or complete a controlled migration if every retained object must have application-level encryption.

Install and enable `openbooks-originals-expiry.timer` and its matching service. Verify the service can delete an expired synthetic object and record `deleted_at`, including a retry after a failed delete. Reload `Caddyfile.upload` so only the authenticated authorization response can supply an owner. Set `OPENBOOKS_RETENTION_ENABLED=1`, `OPENBOOKS_RETENTION_ENCRYPTION_KEY`, `OPENBOOKS_RETENTION_DATABASE_URL`, `OPENBOOKS_STORAGE_ENDPOINT`, `OPENBOOKS_STORAGE_BUCKET`, `OPENBOOKS_STORAGE_ACCESS_KEY_ID`, and `OPENBOOKS_STORAGE_SECRET_ACCESS_KEY` in the deployment environment. The Compose files use the retention flag for both the engine image extra and runtime configuration; set `NEXT_PUBLIC_OPENBOOKS_RETENTION_ENABLED=1` for the web build. Rebuild/redeploy the web and engine with these settings, then check an opted-in synthetic upload and an ordinary upload before release. Neon stores S3 lifecycle configurations without enforcing the rules, so the timer enforces the 30-day expiry.

Signed-in users find their files under **Saved originals** in the workspace. Follow [the retention runbook](RETENTION_RUNBOOK.md) to enable, test, rotate keys, watch expiry, dispose of pre-encryption objects and disable the feature; background is in [the handoff guide](RETENTION_HANDOFF.md).

For a local sandbox, use `OPENBOOKS_SITE_ADDRESS=:80`, `OPENBOOKS_HTTP_BIND=127.0.0.1:3080`, and `OPENBOOKS_HTTPS_BIND=127.0.0.1:3443`. Run with `docker compose -p openbooks-sandbox` and test `http://127.0.0.1:3080`.

Q&A is optional. Set `OPENBOOKS_LLM_API_KEY`, `OPENBOOKS_LLM_MODEL`, and, if needed, `OPENBOOKS_LLM_BASE_URL` on the VPS. The upload, OCR, and model reading routes run without these values.

The public API uses a shared PostgreSQL rate limiter. Apply `web/migrations/001_rate_buckets.sql` to a test branch first and then to the target database using a direct connection. Set `DATABASE_URL` to the pooled Neon connection as a Cloudflare Worker secret. Production requests to limited routes return 503 if the database or migration is unavailable. The Worker uses Cloudflare's `CF-Connecting-IP` request header as the client key. Configure `OPENBOOKS_ENGINE_URL` for the upload engine and `OPENBOOKS_ENGINE_KEY` for its authentication.

## Developer documentation and search

The Open Books Cloudflare Worker serves the landing page at `https://books.openlumeo.com/`, the Fumadocs docs under `/docs/` and the workspace at `/app`. Edit public pages in `web/content/docs/` and add entries to `meta.json` for sidebar navigation. HTML, the sitemap, `/llms.txt`, `/llms-full.txt` and per-page Markdown share the same content. Keep page descriptions specific and examples aligned with released package versions.

In the Neon Auth settings for the branch in the production `NEON_AUTH_BASE_URL`, add `https://books.openlumeo.com` as a trusted origin. Neon checks the request origin for email sign-in and the callback URL for Google sign-in.

Run `pnpm test` from `web/` before pushing to the production branch. To publish the JSON schemas with the site, run `python deploy/build-public-assets.py` from the repository root before building. The asset script needs Python 3.11 or newer. From `web/`, `pnpm deploy:worker` builds and deploys the Worker. Configure server-only values with `pnpm wrangler secret put DATABASE_URL` and similarly for `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET`, `OPENBOOKS_ENGINE_KEY`, and any optional LLM or retention credentials the app needs. Copy `web/.env.example` to `.dev.vars` for local Worker secrets; never commit secret values. The Worker uses `books.openlumeo.com` as its custom domain and can also use its `workers.dev` URL for preview. The domain must be in the Cloudflare account used by Wrangler, and the DNS zone must be active there.

After publishing, check the homepage, `/app`, `/docs/quickstart`, docs search, `/robots.txt`, `/sitemap.xml`, `/llms.txt`, and the MCP download on the custom domain. Run both terminal examples. Use canonical HTML URLs in the sitemap and let crawlers read the `noindex` directive on the workspace. [Google sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap) · [Canonical URL guidance](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)

Apply `web/migrations/002_agent_onboarding.sql` to the website database before deploying the agent setup widget. The web test suite exercises the Setup MCP transport against a disposable PostgreSQL instance. After release, start a setup in the docs and confirm it with an MCP tool call. The confirmation endpoint is dedicated to pairing codes. The full MCP server continues to handle files over its private or local transports.

Submit `/sitemap.xml` once in the verified Google Search Console property. After a release, check the homepage and key docs in URL Inspection and review indexing errors as they appear. Compare query impressions, clicks and landing pages over rolling 28-day periods each week. Prioritise pages for relevant queries such as bank statement CSV to JSON, PDF statement OCR and Stripe settlement reconciliation. Improve pages with incomplete examples, support questions or low click-through rates. Keep page dates tied to substantive content changes. [Google SEO starter guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide) · [Search Console performance report](https://support.google.com/webmasters/answer/7576553)

Keep public docs and AI exports reachable through the CDN and bot rules. Check the actual HTML Googlebot receives, including the canonical, content, and internal href links. Treat Markdown exports as an access path for agents and track Google visibility through the HTML pages and Search Console. [Google's guide to AI search visibility](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)
