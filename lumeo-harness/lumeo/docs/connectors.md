# Connectors

`lumeo sync PROVIDER` saves the first response from a fixed provider endpoint. Each
request is a read-only GET. Redirects are refused and auth headers are never
persisted. A response larger than 4 MiB is rejected.

| Provider | Environment variables | Endpoint |
| --- | --- | --- |
| Frankfurter | none | `api.frankfurter.dev` latest rates |
| U.S. Treasury Fiscal Data | none | debt to the penny |
| Stripe | `STRIPE_READ_KEY` | balance transactions |
| Airtable | `AIRTABLE_TOKEN` | bases |
| Mercury | `MERCURY_TOKEN` | accounts |
| QuickBooks Online | `QBO_TOKEN`, `QBO_REALM` | accounts query |
| Xero | `XERO_TOKEN`, `XERO_TENANT` | accounts |
| Square | `SQUARE_TOKEN` | locations |
| Gusto | `GUSTO_TOKEN` | current user roles |
| HubSpot | `HUBSPOT_TOKEN` | companies |
| Brex | `BREX_TOKEN` | card accounts |

Set the variables in your shell environment before running `sync`. Use read-only
tokens. This document lists variable names only; it does not store values.
