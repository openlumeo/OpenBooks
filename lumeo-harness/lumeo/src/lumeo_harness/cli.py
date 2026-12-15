import argparse
import os
import re

from lumeo_harness.connectors import catalog
from lumeo_harness.harness import encode, run, store


def _main() -> None:
    os.umask(0o077)
    p = argparse.ArgumentParser()
    p.add_argument("action", choices=["import","query","show","graph","sync","catalog"])
    p.add_argument("value", nargs="?", default="")
    p.add_argument("--company")
    p.add_argument("--actor", default="local")
    p.add_argument("--limit", type=int, default=5)
    p.add_argument("--model", action="store_true")
    a = p.parse_args()
    if a.action == "catalog":
        print(encode(catalog(a.value)))
        return
    if not a.company or not 1 <= a.limit <= 50 or not re.fullmatch("[a-zA-Z0-9_-]{1,48}", a.actor):
        p.error("provide --company, valid actor and limit 1..50")
    if a.action != "query" and not a.value:
        p.error("provide a file, object hash or provider")
    db = store(a.company)
    try:
        print(encode(run(db, a)))
    finally:
        db.close()


def main() -> None:
    try:
        _main()
    except Exception as exc:
        raise SystemExit(f"Operation failed ({type(exc).__name__}). Check input, access and local configuration.") from None
