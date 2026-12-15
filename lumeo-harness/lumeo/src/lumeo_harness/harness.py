"""Single-user local company evidence store. Run with Python 3.11+."""
import hashlib
import json
import re
import sqlite3
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
GENESIS = "0" * 64


def encode(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), allow_nan=False)


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def store(company):
    if not re.fullmatch("[a-z][a-z0-9-]{0,47}", company):
        raise ValueError("invalid company slug")
    root = Path.home() / ".lumeo" / "companies" / company
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    db = sqlite3.connect(root / "audit.db", timeout=10)
    db.execute("CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, prev TEXT, hash TEXT UNIQUE, body TEXT)")
    db.execute("CREATE TABLE IF NOT EXISTS objects(hash TEXT PRIMARY KEY, body TEXT)")
    return db


def history(db):
    previous = GENESIS
    events = []
    for i, prev, key, body in db.execute("SELECT * FROM events ORDER BY id"):
        if prev != previous or digest(prev + body) != key or i != len(events)+1:
            raise ValueError("audit chain damaged")
        events.append(dict(json.loads(body), hash=key, previous=prev))
        previous = key
    return events


def append_locked(db: sqlite3.Connection, event: dict[str, Any]) -> tuple[str, str]:
    events = history(db)
    previous = events[-1]["hash"] if events else GENESIS
    payload = encode(event)
    key = digest(previous + payload)
    db.execute("INSERT INTO events(prev,hash,body) VALUES (?,?,?)", (previous, key, payload))
    return key, previous


def append_event(db: sqlite3.Connection, event: dict[str, Any]) -> tuple[str, str]:
    with db:
        db.execute("BEGIN IMMEDIATE")
        return append_locked(db, event)


def run(db, args):
    with db:
        db.execute("BEGIN IMMEDIATE")
        events = history(db)
        event = dict(company=args.company, actor=args.actor, action=args.action)
        if args.action == "import":
            from openbooks.core import Params, process
            doc = process(Path(args.value), Params(model=args.model), strict=True)
            event.update(status=doc["status"], source="openbooks")
            if doc["status"] == "ok":
                event.update(rows=len(doc["data"]["transactions"]), verification=doc["verification"],
                             sha256=doc["file"]["sha256"])
        elif args.action == "sync":
            from lumeo_harness.connectors import pull
            doc = pull(args.value)
            event.update(status="unverified", source=args.value)
        elif args.action == "show":
            row = db.execute("SELECT body FROM objects WHERE hash=?", (args.value,)).fetchone()
            if not row or digest(row[0]) != args.value:
                raise ValueError("unknown or damaged object")
            event["object"] = args.value
            result = json.loads(row[0])
        elif args.action == "graph":
            template = (HERE / "graph.html").read_text(encoding="utf8")
            output = Path(args.value)
            with output.open("x", encoding="utf8") as file:
                file.write(template.replace("__EVENTS__", encode(events).replace("<", "\\u003c")))
            result = {"events": len(events)}
        else:
            result = [e for e in events if args.value.casefold() in encode(e).casefold()][-args.limit:]
            event["query_hash"] = digest(args.value)
        if args.action in ("import", "sync"):
            body = encode(doc)
            event["object"] = digest(body)
            db.execute("INSERT OR IGNORE INTO objects VALUES (?,?)", (event["object"], body))
            result = event
        append_locked(db, event)
        return result
