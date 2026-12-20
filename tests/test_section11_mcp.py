import importlib.util
import json
import subprocess
from pathlib import Path

import pytest


spec = importlib.util.spec_from_file_location("section11", Path(__file__).parents[1] / "scripts/verify_section11.py")
section = importlib.util.module_from_spec(spec)
spec.loader.exec_module(section)


@pytest.mark.parametrize(("passed", "skipped", "exit_code", "expected"), [
    (3, 0, 0, "PASS"), (0, 0, 0, "FAIL"), (2, 1, 0, "FAIL"), (3, 0, 1, "FAIL"),
])
def test_mcp_gate_requires_executed_smoke(monkeypatch, passed, skipped, exit_code, expected):
    calls = []

    def run(command, **kwargs):
        calls.append(command)
        if "-b" in command:
            return subprocess.CompletedProcess(command, 0, "", "")
        cases = [{"ancestorTitles": ["stdio end to end"], "status": status}
                 for status in ["passed"] * passed + ["skipped"] * skipped]
        output = json.dumps({"testResults": [{"assertionResults": cases}]})
        return subprocess.CompletedProcess(command, exit_code, output, "")

    monkeypatch.setattr(section.subprocess, "run", run)
    assert section.claim_mcp()[0] == expected
    assert len(calls) == 2 and "cli/test/mcp/cli.test.ts" in calls[-1]
