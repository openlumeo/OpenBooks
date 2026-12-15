# Usage

Every command takes `--company SLUG` except `catalog`. The slug must start with a
lowercase letter and use lowercase letters, digits and hyphens, up to 48 characters.

| Command | What it does |
| --- | --- |
| `lumeo catalog TERM` | Lists providers whose names contain TERM, marked `snapshot` or `planned`. |
| `lumeo sync PROVIDER --company SLUG` | Saves one unverified provider response as an object and appends an event. |
| `lumeo import FILE --company SLUG` | Runs OpenBooks on FILE in strict mode and appends the verified result. |
| `lumeo query TEXT --company SLUG` | Returns the last matching events by metadata, up to `--limit` (default 5, max 50). |
| `lumeo show SHA256 --company SLUG` | Returns one stored object after checking its digest. |
| `lumeo graph FILE --company SLUG` | Writes an offline HTML snapshot of the event chain. FILE must not exist. |

Options: `--actor LABEL` records a self-reported actor (default `local`). `--model`
is passed to OpenBooks on import.

Data is stored in `~/.lumeo/companies/SLUG/audit.db` with owner-only permissions.
Back up that file before upgrades.
