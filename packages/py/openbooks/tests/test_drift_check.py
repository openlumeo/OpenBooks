import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[4] / "scripts" / "drift_check.py"
MODEL = {"weights_sha256": "a" * 64, "calibration_sha256": "b" * 64}


def summary(path, outcomes, *, digests="1234", model=None):
    files = []
    counts = Counter(outcomes)
    for index, (status, digit) in enumerate(zip(outcomes, digests, strict=True)):
        entry = {"name": f"{index}.pdf", "status": status}
        if status != "error":
            entry["sha256_input"] = digit * 64
        if status == "released" and model is not None:
            entry["model"] = model
        files.append(entry)
    path.write_text(json.dumps({"files": files, "files_total": len(files), "released": counts["released"],
                                "refused": counts["refused"], "skipped": counts["skipped"], "errors": counts["error"],
                                "refusal_codes": {"UNKNOWN_LAYOUT": counts["refused"]} if counts["refused"] else {}}),
                    encoding="utf-8")
    return path


def run(baseline, current, *options):
    return subprocess.run([sys.executable, str(SCRIPT), str(baseline), str(current), *options],
                          text=True, capture_output=True, check=False)


@pytest.mark.parametrize(("limit", "exit_code"), [("24.999", 1), ("25", 0)])
def test_compares_outcomes_and_refusal_codes_at_exact_threshold(tmp_path, limit, exit_code):
    baseline = summary(tmp_path / "baseline.json", ["released"] * 4)
    current = summary(tmp_path / "current.json", ["released"] * 3 + ["refused"], model=MODEL)
    result = run(baseline, current, "--max-delta-pp", limit, "--expected-model", *MODEL.values())
    assert result.returncode == exit_code, result.stderr
    report = json.loads(result.stdout)
    assert report["ok"] == (exit_code == 0)
    assert report["delta_pp"] == {"error": 0, "refusal:UNKNOWN_LAYOUT": 25, "refused": 25, "released": -25}


def test_historical_mode_reports_engine_errors_with_an_unhashed_input(tmp_path):
    baseline = summary(tmp_path / "baseline.json", ["released"] * 4)
    current = summary(tmp_path / "current.json", ["released", "released", "error", "skipped"])
    options = "--max-delta-pp", "100", "--expect-no-model"
    result = run(baseline, current, *options)
    assert result.returncode == 1
    assert "cohorts" in json.loads(result.stdout)["failures"][0]

    result = run(baseline, current, *options, "--historical")
    assert result.returncode == 0
    report = json.loads(result.stdout)
    assert report["current_attempted"] == 3
    assert report["delta_pp"]["error"] == pytest.approx(100 / 3)


@pytest.mark.parametrize("observed", [None, {"weights_sha256": "c" * 64, "calibration_sha256": "b" * 64}])
def test_requires_expected_identity_in_released_receipts(tmp_path, observed):
    baseline = summary(tmp_path / "baseline.json", ["released"] * 4)
    current = summary(tmp_path / "current.json", ["released"] * 4, model=observed)
    if observed is None:
        data = json.loads(current.read_bytes())
        data["model_hashes"] = dict(zip(("models/roles_head.pt", "models/roles_calibration.json"), MODEL.values()))
        current.write_text(json.dumps(data), encoding="utf-8")
    result = run(baseline, current, "--max-delta-pp", "0", "--expected-model", *MODEL.values())
    assert result.returncode == 1
    assert "expected model identity" in json.loads(result.stdout)["failures"][0]


@pytest.mark.parametrize("suffix", [".pdf", ".png", ".jpeg", ".JPG"])
def test_requires_model_identity_on_each_released_document(tmp_path, suffix):
    baseline = summary(tmp_path / "baseline.json", ["released"] * 4, model=MODEL)
    data = json.loads(baseline.read_bytes())
    data["files"][0]["name"] = f"0{suffix}"
    baseline.write_text(json.dumps(data), encoding="utf-8")
    del data["files"][0]["model"]
    current = tmp_path / "current.json"
    current.write_text(json.dumps(data), encoding="utf-8")

    result = run(baseline, current, "--max-delta-pp", "0", "--expected-model", *MODEL.values())
    assert result.returncode == 1
    assert json.loads(result.stdout)["failures"] == ["current released documents are missing model identities"]


def test_rejects_summary_with_inconsistent_counts(tmp_path):
    baseline = summary(tmp_path / "baseline.json", ["released"] * 4)
    current = summary(tmp_path / "current.json", ["released"] * 4)
    data = json.loads(current.read_bytes())
    data["released"] = 8
    current.write_text(json.dumps(data), encoding="utf-8")
    result = run(baseline, current, "--max-delta-pp", "100", "--expect-no-model")
    assert result.returncode == 2
    assert "file entries disagree with released" in result.stderr
