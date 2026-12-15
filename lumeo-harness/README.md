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

Install from GitHub. The installer does not run from a branch tip. It refuses to
start unless both `LUMEO_REF` and `LUMEO_SHA256` are set, and it fetches only the
ref you name.

Verify, then run:

1. Choose the ref: a release tag starting with `v`, or a full 40-character commit
   SHA. Copy the tag name from the repository's tags page, or the SHA from the
   commit page.
2. Download the archive and compute its SHA-256. For a tag, the archive URL is
   `https://github.com/openlumeo/OpenBooks/archive/refs/tags/<tag>.tar.gz`. For a
   commit, it is `https://github.com/openlumeo/OpenBooks/archive/<sha>.tar.gz`.

   ```bash
   curl --proto '=https' --tlsv1.2 -fsSL -o lumeo.tar.gz "<archive URL>"
   sha256sum lumeo.tar.gz
   ```

3. Compare the printed hash with a SHA-256 you trust for that ref, such as one the
   maintainer publishes with the release. A hash you computed from the download
   proves nothing on its own.
4. Download the installer from the same ref, read it, then run it with both
   variables set:

   ```bash
   curl --proto '=https' --tlsv1.2 -fsSL -o install.sh "https://raw.githubusercontent.com/openlumeo/OpenBooks/<ref>/lumeo-harness/install.sh"
   LUMEO_REF=<ref> LUMEO_SHA256=<sha256> bash install.sh
   ```

Installer variables:

- `PYTHON`: interpreter to use. Defaults to `python3`, then `python`.
- `LUMEO_HOME`: directory for the virtual environment. Defaults to `~/.local/share/lumeo`.
- `LUMEO_REF`: required for remote installs. A release tag starting with `v`, or a full 40-character commit SHA. Not used with `LUMEO_SOURCE_DIR`.
- `LUMEO_SHA256`: required for remote installs. Expected SHA-256 of the archive for `LUMEO_REF`. Checked before the archive is extracted.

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

Pin the package to a Git ref. While the branch is unmerged, use
`feat/ca-statement-review`. After it merges, pin a full Git commit SHA instead:

```toml
[project]
dependencies = ["lumeo-harness"]

[tool.uv.sources]
lumeo-harness = { git = "https://github.com/openlumeo/OpenBooks.git", rev = "feat/ca-statement-review", subdirectory = "lumeo-harness/lumeo" }
```

Run `uv lock`, and commit the consumer's lockfile.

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
