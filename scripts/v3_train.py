"""Offline Tesseract LSTM continuation on approved, pre-encoded line crops."""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
from pathlib import Path


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def validate(rows, root, forbidden):
    groups = {}
    seen = set()
    splits = {"train": [], "validation": []}
    for row in rows:
        path = (root / row["file"]).resolve()
        split = row["split"]
        if (
            row["approved"] is not True
            or split not in splits
            or not path.is_relative_to(root.resolve())
            or path.suffix != ".lstmf"
            or row["document"] in forbidden
            or row["sha256"] in forbidden
            or row["sha256"] in seen
            or row["sha256"] != digest(path)
        ):
            raise ValueError("unauthorized, duplicate or changed crop")
        seen.add(row["sha256"])
        for key in ("document", "template", "source"):
            group = row[key]
            if not group or groups.setdefault((key, group), split) != split:
                raise ValueError("missing group or split leakage")
        splits[split].append(str(path))
    if not all(splits.values()):
        raise ValueError("both splits required")
    return splits


def main():
    parser = argparse.ArgumentParser()
    for name in ("manifest", "traineddata", "output"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--sha256", required=True)
    args = parser.parse_args()
    holdout = json.loads(Path("docs/evidence/v3-holdout.json").read_text())
    forbidden = set(holdout).union(*(item.values() for item in holdout.values()))
    rows = json.loads(args.manifest.read_text(encoding="utf8"))
    splits = validate(rows, args.manifest.parent, forbidden)
    if digest(args.traineddata) != args.sha256:
        raise ValueError("checkpoint mismatch")
    out = args.output
    out.mkdir(exist_ok=False)
    for key, paths in splits.items():
        (out / key).write_text("\n".join(sorted(paths)) + "\n", encoding="utf8")
    tools = {
        name: digest(Path(shutil.which(name)))
        for name in ("combine_tessdata", "lstmtraining")
    }
    record = dict(
        manifest=digest(args.manifest),
        checkpoint=args.sha256,
        tools=tools,
        revision=subprocess.check_output(
            ["git", "rev-parse", "HEAD"], text=True
        ).strip(),
        iterations=100,
        seed=None,
        promoted=False,
    )
    (out / "run.json").write_text(json.dumps(record, indent=2))
    subprocess.run(
        ["combine_tessdata", "-e", args.traineddata, out / "base.lstm"], check=True
    )
    env = dict(os.environ, OMP_THREAD_LIMIT="1")
    base = ["lstmtraining", "--traineddata", args.traineddata]
    subprocess.run(
        base
        + [
            "--continue_from",
            out / "base.lstm",
            "--model_output",
            out / "candidate",
            "--train_listfile",
            out / "train",
            "--eval_listfile",
            out / "validation",
            "--max_iterations",
            "100",
            "--sequential_training",
        ],
        check=True,
        env=env,
    )
    artifact = out / "candidate.traineddata"
    subprocess.run(
        base
        + [
            "--stop_training",
            "--continue_from",
            out / "candidate_checkpoint",
            "--model_output",
            artifact,
        ],
        check=True,
        env=env,
    )
    (out / "candidate.sha256").write_text(digest(artifact))


if __name__ == "__main__":
    main()
