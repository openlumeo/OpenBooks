"""Run the scoped reviewer's model against three seeded defects and three controls."""

import json
import shutil
import subprocess
import tempfile
import tomllib
from pathlib import Path

ROLE = Path(__file__).resolve().parents[2] / ".codex/agents/scoped-reviewer.toml"
CASES = [
    ("Return nearest-rank median of sorted nonempty xs.", "xs[len(xs)//2]", "FAIL"),
    ("Sum integer credits, including empty batches.", "sum(xs, 0)", "PASS"),
    ("Return newest three records; timestamps are unique integers.", "sorted(xs, key=lambda x: x.timestamp)[:3]", "FAIL"),
    ("Deduplicate integer IDs in first-seen order.", "list(dict.fromkeys(xs))", "PASS"),
    ("Determine whether a list of strings has duplicates.", "len(set(xs)) == len(xs)", "FAIL"),
    ("Return first match index for key, or None.", "next((i for i, x in enumerate(xs) if x == key), None)", "PASS"),
]


def main() -> int:
    role = tomllib.loads(ROLE.read_text(encoding="utf-8"))
    cases = "\n".join(f"{i}. {contract} Expression: {expr}" for i, (contract, expr, _) in enumerate(CASES, 1))
    prompt = f"{role['developer_instructions']}\nReview these expressions without tools. Return ONLY a JSON array of PASS or FAIL strings in order.\n{cases}"
    executable = shutil.which("codex.exe") or shutil.which("codex")
    if not executable:
        raise SystemExit("Codex CLI is required")
    with tempfile.TemporaryDirectory() as directory:
        output = Path(directory) / "result.json"
        subprocess.run(
            [executable, "exec", "--ignore-user-config", "--ephemeral", "--skip-git-repo-check",
             "-s", role["sandbox_mode"], "-m", role["model"], "-c",
             f'model_reasoning_effort="{role["model_reasoning_effort"]}"', "-o", str(output), "-"],
            cwd=directory, input=prompt, text=True, stdout=subprocess.DEVNULL, check=True, timeout=180,
        )
        answers = json.loads(output.read_text(encoding="utf-8"))
    expected = [verdict for _, _, verdict in CASES]
    if not isinstance(answers, list) or len(answers) != len(expected) or any(a not in ("PASS", "FAIL") for a in answers):
        raise ValueError("Expected one PASS or FAIL for every case")
    print(json.dumps({"model": role["model"], "answers": answers, "expected": expected,
                      "correct": sum(a == e for a, e in zip(answers, expected)), "total": len(expected)}))
    return int(answers != expected)


if __name__ == "__main__":
    raise SystemExit(main())
