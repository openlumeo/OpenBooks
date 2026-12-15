# Lumeo Harness

Single-user local company evidence store. Snapshots read-only provider data,
imports statements through OpenBooks, and keeps a tamper-evident event chain.

    lumeo catalog Stripe
    lumeo sync Frankfurter --company demo
    lumeo import statement.sta --company demo
    lumeo query independent --company demo
    lumeo show OBJECT_SHA256 --company demo
    lumeo graph snapshot.html --company demo

Only import runs the financial engine. Sync saves a single unverified response up
to 4 MiB. Use read-only environment credentials listed in
[connectors](docs/connectors.md). No write scopes, pagination or automatic
posting. Query searches event metadata only. Graph is an offline snapshot showing
up to 100 matches. Keep snapshots private.

Data lives in `~/.lumeo/companies/SLUG/audit.db`. Company names partition files
within one trusted OS account. Actor labels are self-reported. Chaining detects
edits against stored hashes but cannot prevent full rewrites or tail deletion.
Back up databases before upgrades. No shared tenancy, encryption or retention
service. Do not use for customer data until controls are qualified.

Run the tests from the repository root with
`uv run python -m unittest discover -s lumeo/tests -t lumeo/tests`. Before release
qualify token refresh, tenant binding, response schemas, pagination, provider
error handling, external audit anchors, signed releases and restore drills.
Replace the launcher with an earlier pinned installation to roll back. Keep the
databases intact.
