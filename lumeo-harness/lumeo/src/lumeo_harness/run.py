import argparse
import json
import os
import sqlite3
import sys
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from lumeo_harness import page
from lumeo_harness.agent import AnthropicModel, Model, ScriptedModel, run_agent
from lumeo_harness.harness import append_event, store

RUN_JSON_LIMIT = 256 * 1024
PROMPT_LIMIT = 2000
FINAL_TEXT_LIMIT = 4000
SCHEMA = "lumeo.run.v1"
COMPLETED = "completed"


def _parse(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="python -m lumeo_harness.run")
    parser.add_argument("prompt")
    parser.add_argument("--company", required=True)
    parser.add_argument("--script", type=Path)
    return parser.parse_args(argv)


def _build_model(script: Path | None) -> Model:
    if script is None:
        return AnthropicModel()
    return ScriptedModel.from_file(script)


def _run_id(moment: datetime) -> str:
    return f"{moment:%Y%m%dT%H%M%SZ}-{uuid.uuid4().hex[:8]}"


def _stamp(moment: datetime) -> str:
    return f"{moment:%Y-%m-%dT%H:%M:%SZ}"


def _clip(text: str, limit: int) -> str:
    return text if len(text) <= limit else text[:limit]


def _make_run_folder(company: str, run_id: str) -> Path:
    folder = Path.home() / ".lumeo" / "companies" / company / "runs" / run_id
    folder.mkdir(mode=0o700, parents=True)
    (folder / "files").mkdir()
    return folder


def _run_step(number: int, step: dict[str, Any]) -> dict[str, Any]:
    return {
        "n": number,
        "tool": step["name"],
        "path": step["path"],
        "ok": step["ok"],
        "refusal_kind": step["refusal_kind"],
        "ms": step["ms"],
    }


def _run_record(
    run_id: str,
    company: str,
    prompt: str,
    started: datetime,
    finished: datetime,
    outcome: dict[str, Any],
    event: tuple[str, str],
) -> dict[str, Any]:
    event_hash, previous_hash = event
    return {
        "schema": SCHEMA,
        "id": run_id,
        "company": company,
        "prompt": _clip(prompt, PROMPT_LIMIT),
        "started_at": _stamp(started),
        "finished_at": _stamp(finished),
        "status": outcome["status"],
        "stop_reason": outcome["stop_reason"],
        "final_text": _clip(outcome["final_text"], FINAL_TEXT_LIMIT),
        "event_hash": event_hash,
        "previous_hash": previous_hash,
        "steps": [_run_step(number, step) for number, step in enumerate(outcome["steps"], start=1)],
        "artifacts": outcome["artifacts"],
    }


def _write_outputs(folder: Path, record: dict[str, Any]) -> None:
    text = json.dumps(record, indent=2, ensure_ascii=False)
    if len(text.encode("utf8")) > RUN_JSON_LIMIT:
        raise ValueError("run record exceeds its size cap")
    (folder / "run.json").write_text(text, encoding="utf8")
    (folder / "index.html").write_text(page.render(record), encoding="utf8")


def _execute(db: sqlite3.Connection, company: str, prompt: str, model: Model) -> tuple[Path, str]:
    started = datetime.now(UTC)
    run_id = _run_id(started)
    folder = _make_run_folder(company, run_id)
    outcome = run_agent(prompt, model, folder)
    finished = datetime.now(UTC)
    event = append_event(
        db,
        {
            "run_id": run_id,
            "status": outcome["status"],
            "turns": outcome["turns"],
            "tool_calls": outcome["tool_calls"],
            "artifacts": len(outcome["artifacts"]),
        },
    )
    record = _run_record(run_id, company, prompt, started, finished, outcome, event)
    _write_outputs(folder, record)
    return folder, outcome["status"]


def main(argv: list[str] | None = None) -> int:
    os.umask(0o077)
    args = _parse(argv)
    try:
        model = _build_model(args.script)
        db = store(args.company)
    except (ValueError, OSError) as error:
        sys.stderr.write(f"{error}\n")
        return 1
    try:
        folder, status = _execute(db, args.company, args.prompt, model)
    finally:
        db.close()
    print(folder)
    return 0 if status == COMPLETED else 1


if __name__ == "__main__":
    raise SystemExit(main())
