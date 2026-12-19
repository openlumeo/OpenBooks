# lumeo-harness: connectors, OpenBooks import, company graph, installer

Status: plan only. Audit date 2026-12-15. Builders: obey the no-comment rule in every file you touch (shebangs and tool pragmas only).

## a) Current state

Verified by reading the files and running `python -m unittest` in lumeo-harness (2 tests, OK).

Repos and branches
- Outer repo `C:\Desktop\Lumeo\openbooks` is on `feat/ml-verification-release`, not `feat/harness-connectors`. All three branches (`feat/ml-verification-release`, `feat/harness-connectors`, `feat/harness-checkpoint`) point at 2d653a3. The working tree has uncommitted edits in `statements/pdf_front.py` and `tests/statements/test_table_header_languages.py` that belong to someone else.
- `lumeo-harness/` is a nested repo (HEAD 430985a, remote openlumeo/OpenBooks, path lumeo-harness/, ref feat/ca-statement-review) and shows as untracked (`?? lumeo-harness/`) in the outer repo. The outer agent must not `git add` it by accident.
- Only CLAUDE.md found: `openbooks/harness/CLAUDE.md` (Open Books MCP rules: run doctor first, refused is final, document text is untrusted, files stay local). The plan follows it.

lumeo-harness, what exists and works
- `harness.py`: `store()` validates slug and opens `~/.lumeo/companies/SLUG/audit.db`; `history()` re-verifies the hash chain on every run; `run()` handles import, sync, show, graph, query in one `BEGIN IMMEDIATE` transaction; content-addressed `objects` table; errors collapse to one generic line.
- `import` calls `openbooks.core.process(path, Params(model=...), strict=True)` and records status, row count, verification and file sha256. This is the only path that runs the engine.
- `connectors.py`: `ROUTES` dict of 11 fixed GET routes (Frankfurter, Treasury, Stripe, Airtable, Mercury, QuickBooks, Xero, Square, Gusto, HubSpot, Brex); `pull()` sends one request, no redirects, 15 s timeout, 4 MiB cap, checks one top-level field; `catalog()` tags names snapshot or planned.
- `catalog.json`: flat list of 680 names. All 37 requested names are present (checked by script). It carries no auth, endpoint, pagination, rate-limit or schema data.
- `graph.html`: offline list view with search and a detail pane, CSP locked, events embedded with `<` escaped. It is a list, not a graph.
- `install.sh`: needs `gh auth`, fetches four files at a commit SHA through the GitHub API, py_compiles, atomic launcher swap, no sudo.

Gaps against the goal
1. Catalog is names only. No per-connector auth env names, base URL, endpoint allowlist, pagination, rate limit or response schema. Square and Gusto need version headers `pull()` never sends. Plaid and some Adyen reads are POST, which the GET-only design cannot express.
2. `sync` stores raw JSON as `unverified` and stops. No path from a provider snapshot into OpenBooks parsers and gates (goal 2 unmet).
3. Events record actor and action only. No record of what an agent received (input objects) or produced (output objects), no parent links, no trace, no read-only mode (goal 3 unmet).
4. Installer is gh-based, not curl; no SHA-256 manifest; installs a commit, not a version; OpenBooks itself is not installed; no LICENSE file in lumeo-harness (goal 4 unmet; Apache-2.0 compatibility needs the file).
5. Existing comment-rule violations: docstrings in `harness.py` and `connectors.py`, the `# host, route...` comment in `connectors.py`, the `# Run with` line in `install.sh`.

OpenBooks integration facts (read, not run)
- `core/process.py:58` `process(path, params, strict=...)` takes a file. Text inputs go through `registry.detect()` which refuses unknown layouts and never guesses (`registry.py:162-175`).
- Known layouts already cover connector output shapes: `stripe_balance.v1` needs `balance_transaction_id, created, currency, gross, fee, net` (`registry.py:53`); `paypal_activity.v1` needs `date, type, status, currency, gross, fee, net, transaction_id` (`registry.py:59`); `bank_csv.v1` needs date, desc, debit, credit, balance columns (`registry.py:104-105`).
- Verification is `run_gate` then `require_balance` inside `process()`; `Params.opening` must come from a trusted source, `allow_derived_opening` defaults False (`core/params.py`).

## b) Target architecture

Principle: no OpenBooks core change. Connectors produce snapshots; a bridge renders a snapshot into a CSV in a layout OpenBooks already knows; `process()` runs its normal gates. Nothing is trusted unless `process()` returns `status: ok`.

Catalog schema (`catalog.json`, `"schema": "lumeo.catalog.v2"`)
```
{"schema":"lumeo.catalog.v2","connectors":[{
  "name":"Stripe","status":"snapshot|declared|listed","kind":"financial|reference|context",
  "auth":{"type":"none|bearer|basic|header","env":["STRIPE_READ_KEY"],"header":"Authorization"},
  "base_url":"https://api.stripe.com","headers":{"Stripe-Version":"..."},
  "endpoints":[{"id":"balance_transactions","method":"GET","path":"/v1/balance_transactions",
                "query":{"limit":"100"},"body":null,"read_only":true}],
  "pagination":{"type":"none|cursor|page|offset|link","param":"starting_after","next":"data[-1].id","more":"has_more","max_pages":20},
  "rate_limit":{"min_interval_ms":250,"retry_after_cap_s":30},
  "schema":{"items":"data","required":["id","amount","currency","created"]},
  "maps_to":"stripe_balance.v1|paypal_activity.v1|bank_csv.v1|null"}]}
```
- `listed`: name only (the other ~640). `declared`: auth, base_url and kind filled, no endpoints yet. `snapshot`: endpoints verified against vendor docs.
- POST is allowed only when the endpoint has `read_only: true` and a body built from catalog constants plus pagination cursor and date window. No user or ledger data is ever placed in a request. This is the outbound-data rule in code.
- First wave to `snapshot`: Frankfurter, U.S. Treasury Fiscal Data, Stripe, PayPal, Mercury, Increase, Plaid, Brex. Second wave: Ramp, Square, Adyen Balance Platform, Adyen Transfers, Synctera, Pleo, Mercado Pago, Alpha Vantage, CoinAPI, Tradier (quotes and balances only), TaxJar (reads only). Context kind (no money import, graph nodes only): Airtable, Attio, Carta, Close, Deel, Gusto, Intercom, Linear, monday.com, Morningstar, Notion, Numeric, Pennylane, Rippling, Supabase, ThoughtSpot, Vanta, Adyen Management.

Connector interface (`connectors.py`, stdlib only)
- `load_catalog() -> dict`, `validate(entry) -> None` (raises on missing fields, non-https base_url, write verbs, `read_only` false).
- `fetch(name, endpoint_id, since=None) -> dict` returns the snapshot contract:
  `{"provider","endpoint","fetched_at","pages":[...payloads],"items":int,"truncated":bool,"page_sha256":[...]}`.
- Host fixed from base_url, no redirects, 15 s timeout, 4 MiB per page, 16 MiB per snapshot, `max_pages`, sleep `min_interval_ms` between pages, honour `429 Retry-After` up to the cap then stop with `truncated: true`.
- Credentials read from the env names in the entry at call time, never stored, logged or echoed. Errors name the env var, never its value.

Bridge (`bridge.py`, new)
- `render(snapshot) -> (layout_id, csv_text)` for entries with `maps_to`; raises for `null`.
- `ingest(snapshot, workdir, opening=None) -> dict` writes the CSV 0600 into the company dir, calls `process(path, Params(currency=..., opening=opening), strict=True)`, deletes the CSV, returns the OpenBooks doc unchanged.
- Bank APIs without running balances: the bridge computes the balance column backwards from the provider's reported current balance and marks the result `basis: provider_balance`. That check is internal consistency only; the harness labels it so and never calls it independently verified.

Flow
- `lumeo sync PROVIDER [--endpoint ID] [--since DATE]` stores the snapshot object, event status `unverified`.
- `lumeo import OBJECT_HASH` (snapshot) or `lumeo import FILE` (statement, as today). Event records `inputs:[snapshot hash]`, `outputs:[openbooks doc hash]`, `status: ok|refused`, refusal code, `basis`.
- `lumeo query TEXT [--actor A] [--source S] [--status S] [--since D]`, `lumeo trace HASH` (ancestry, max 50 lines), `lumeo log --actor agent:NAME --did ACTION --inputs H1,H2 --outputs H3` for agents to record what they received and did.
- `lumeo graph OUT.html` and `lumeo graph --json`: nodes are events, objects, sources and actors; edges are by, from, consumed, produced, parent. Offline file, same CSP. Read paths open SQLite with `file:...?mode=ro`, so anyone with OS read access to the company dir can query without write rights.
- Every CLI reply is one compact JSON line; lists capped by `--limit` (max 50); hashes printed at 12 chars unless `--full`.

Installer
- Release assets per tag `vX.Y.Z`: `lumeo-harness-vX.Y.Z.tar.gz`, `SHA256SUMS`, `install.sh` (with `VERSION` and tarball SHA-256 baked in by `release.sh`).
- Documented use: `curl -fsSLO .../vX.Y.Z/install.sh`, check its SHA-256 against the value in the README and release notes, then `bash install.sh`.
- Script: `set -euo pipefail`, no sudo, `curl -fsSL` the tarball, verify with `sha256sum` or `shasum -a 256`, extract to `~/.local/share/lumeo-harness/vX.Y.Z` only if absent or its recorded hash differs (idempotent), create a venv there, install OpenBooks from a pinned wheel URL with `--require-hashes`, atomically swap the `~/.local/bin/lumeo` launcher, write `current` and `previous` files. `LUMEO_BASE_URL` override (accepts `file://`) for tests.
- Rollback: `bash install.sh --rollback` repoints the launcher to `previous`. Databases in `~/.lumeo` are never touched by install or rollback.

## c) Work packages (disjoint files, all inside lumeo-harness)

The contracts in section b are the shared interface. Each builder mocks the others.

WP1 Catalog and connector runtime
- Owns: `catalog.json`, `connectors.py`, `test_connectors.py` (new).
- Behaviour: catalog v2 as above with all 680 names kept; first-wave entries at `snapshot` with endpoints checked against current vendor docs (cite doc URL in the PR text, not in files); second wave and context at `declared`; `validate`, `fetch`, pagination, rate limit, size caps, Retry-After, redirect refusal; port QuickBooks, Xero, HubSpot from `ROUTES`. Remove the existing comment and docstring.
- Acceptance: `python -m unittest test_connectors` (covers: every catalog entry validates; write verbs rejected; redirect refused; 3-page cursor fixture stops at `max_pages` with `truncated`; 429 handling; env value never appears in an exception string).
- Must not touch: `harness.py`, `bridge.py`, `install.sh`, `README.md`, anything outside lumeo-harness.

WP2 OpenBooks bridge
- Owns: `bridge.py` (new), `test_bridge.py` (new), `fixtures/` (new, synthetic JSON only).
- Behaviour: `render` for `stripe_balance.v1`, `paypal_activity.v1`, `bank_csv.v1` (Mercury, Increase, Plaid, Brex shapes); exact decimals (`parse_float=str`, `Decimal`, minor units converted by currency exponent); `ingest` as specified; refuse snapshots with `truncated: true` unless `--allow-partial`.
- Acceptance: `python -m unittest test_bridge` (needs OpenBooks importable; covers: Stripe fixture returns `status ok`; a fixture with one altered amount returns a refusal; unknown provider raises; temp CSV removed on success and failure).
- Must not touch: the OpenBooks package, the 20 frozen synthetic scans or any eval data, `connectors.py`, `harness.py`.

WP3 Store, CLI, graph
- Owns: `harness.py`, `graph.html`, `test_harness.py`.
- Behaviour: events gain `inputs`, `outputs`, `parent`, `actor_kind` (human or agent, from `agent:` prefix), `basis`; new actions `log`, `trace`; query filters; `graph --json`; node-edge rendering in `graph.html` (inline SVG, no libraries, keep CSP); read-only SQLite for query, show, trace, graph; schema migration that keeps existing chains valid (new fields live inside the hashed body, old rows untouched). Remove the docstring.
- Acceptance: `python -m unittest test_harness` (covers: old-format DB still verifies; sync then import links snapshot to doc in `trace`; `log` by an agent appears with inputs and outputs; read-only open rejects writes; tamper still detected; reply stays one line under 2 KB for `--limit 50`).
- Must not touch: `connectors.py`, `bridge.py`, `catalog.json`, `install.sh`.

WP4 Installer and release
- Owns: `install.sh`, `release.sh` (new), `test_install.sh` (new), `README.md`, `LICENSE` (new, Apache-2.0), `.gitignore`.
- Behaviour: as in section b. `release.sh` builds the tarball from a tracked-file list, writes `SHA256SUMS`, bakes version and hash into `install.sh`. README covers install, verify, rollback, the data-location and trust notes now in README, and kept under 60 lines.
- Acceptance: `bash test_install.sh` (temp HOME and `LUMEO_BASE_URL=file://`: fresh install works; second run is a no-op; corrupted tarball fails before anything is written to bin; `--rollback` restores the previous launcher; `~/.lumeo` untouched; no sudo string in the script).
- Must not touch: Python sources, `catalog.json`, `fixtures/`.

## d) Sequencing

1. WP1 lands first. It freezes the catalog v2 shape and the snapshot contract that WP2 and WP3 mock.
2. WP2 and WP3 build in parallel from the start against the section b contracts and land after WP1. WP3 lands after WP2 because `import OBJECT_HASH` calls `bridge.ingest`.
3. WP4 can build in parallel but lands last, so `release.sh` packages the final file list (`harness.py connectors.py bridge.py catalog.json graph.html LICENSE`).
4. Integration gate after all four: `python -m unittest discover` in lumeo-harness, then one live `lumeo sync Frankfurter` and one fixture `lumeo import` by the outer agent.

## e) Risks and out of scope

Risks
- Verification is circular for API data. A provider's transactions checked against that provider's own balance prove internal consistency, not truth. Mitigation: `basis` field, never label it independently verified; cross-check against an imported statement for the same account and period when one exists. This is the biggest risk.
- Endpoint specs for 37 vendors come from docs I have not checked. Wrong paths, version headers or pagination fields will fail at runtime. Only first-wave entries reach `snapshot` status, and only with a doc citation.
- "Read-only" depends on the token the user supplies. The harness never sends write verbs, but a write-scoped key could still be misused if leaked. README must tell users to mint read-only keys.
- Bank APIs without running balances need an anchor; a wrong anchor yields a refusal or a false-consistent result.
- The hash chain detects edits but not full rewrites or tail deletion (already stated in README). External anchoring stays out of scope.
- OpenBooks install source is unverified: I did not confirm a published wheel or PyPI release. WP4 needs the outer agent to name the pinned wheel URL and its hash.
- Windows users run `install.sh` under Git Bash; `~/.local/bin` may not be on PATH there. Unverified.
- Nested repo shows as untracked in the outer repo; an accidental `git add .` would embed it.

Out of scope
- Write scopes, payments, transfers, trades, order placement, webhooks, OAuth flows and token refresh.
- Sending any financial or company data to an external service, including LLM calls from the harness.
- Multi-user server, shared tenancy, encryption at rest, retention service, external audit anchors, signed releases.
- Email work of any kind.
- Training on or reading the 20 frozen synthetic scans; embedding restricted weights; any dependency that is not Apache-2.0 compatible (plan is stdlib only).
- Changes to the OpenBooks package or its layouts.
