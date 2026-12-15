# Lumeo Harness

Lumeo Harness is a single-user local company evidence store. It imports
statements through OpenBooks, saves read-only provider snapshots, queries an
audit chain, and exports an offline graph.

## Packages

| Package | Purpose |
| --- | --- |
| [Lumeo Harness](lumeo/README.md) | Company evidence store and the `lumeo` CLI: catalog, sync, import, query, show and graph. Source in `lumeo/src/lumeo_harness`. |

## Run locally

The installer needs Bash, curl, sha256sum and Python 3.11 or newer. It creates a
virtual environment at `~/.local/share/lumeo/venv` and a launcher at
`~/.local/bin/lumeo`. It does not install into the system Python or the current
directory, and it does not edit shell profiles.

Install from a local checkout of this repository, run from its root:

```bash
LUMEO_SOURCE_DIR="$PWD" bash install.sh
```

Install from GitHub:

```bash
curl -fsSL https://raw.githubusercontent.com/openlumeo/lumeo-harness/main/install.sh | bash
```

Installer variables:

- `PYTHON`: interpreter to use. Defaults to `python3`, then `python`.
- `LUMEO_HOME`: directory for the virtual environment. Defaults to `~/.local/share/lumeo`.
- `LUMEO_REF`: branch name, or a tag starting with `v`. Defaults to `main`. Remote installs only.
- `LUMEO_SHA256`: expected SHA-256 of the downloaded archive. Remote installs only.

Quick usage, after `~/.local/bin` is on your `PATH` or using the full path:

```bash
lumeo catalog Stripe
lumeo sync Frankfurter --company demo
lumeo query independent --company demo
```

`lumeo import` runs the OpenBooks financial engine. The installer does not install
OpenBooks into the Lumeo virtual environment, so import needs OpenBooks importable
from that environment. See [usage](lumeo/docs/usage.md).

## Use from another repository

Pin the package to a full Git commit SHA:

```toml
[project]
dependencies = ["lumeo-harness"]

[tool.uv.sources]
lumeo-harness = { git = "https://github.com/openlumeo/lumeo-harness.git", rev = "<full-commit-sha>", subdirectory = "lumeo" }
```

Replace `<full-commit-sha>` with the commit you want, run `uv lock`, and commit
the consumer's lockfile.

## Development

From the repository root:

```bash
uv sync --all-packages
uv run ruff check lumeo/src lumeo/tests
uv run python -m unittest discover -s lumeo/tests -t lumeo/tests
```

CI in `.github/workflows/lumeo.yml` runs lint, the unit tests, and a local-checkout
installer test. Code rules are in [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE).
