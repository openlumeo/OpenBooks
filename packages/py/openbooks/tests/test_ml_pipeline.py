import importlib.util
import json
from hashlib import sha256
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[4] / "scripts" / "ml_pipeline.py"
GOOD = (":20:STMT001\n:25:12345678/9876543\n:28C:1/1\n:60F:C260101INR1000,00\n"
        ":61:2601020102D100,00NTRFNONREF//B1\n:86:Pay\n:61:2601030103C50,00NTRFNONREF//B2\n:86:Dep\n:62F:C260103INR950,00\n")
MALFORMED = "%%%% garbage ###\n\x00\x01 not,a,statement\n;;;;\n"
needs_a_provider = pytest.mark.skipif(importlib.util.find_spec("openbooks.statements") is None,
                                      reason="releasing a bank statement needs openbooks.statements registered")


def load_driver():
    spec = importlib.util.spec_from_file_location("ml_pipeline", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@needs_a_provider
def test_a_folder_with_one_released_and_one_refused_file_is_summarised(tmp_path):
    input_dir = tmp_path / "in"
    input_dir.mkdir()
    (input_dir / "good.csv").write_text(GOOD, encoding="utf-8")
    (input_dir / "bad.csv").write_text(MALFORMED, encoding="utf-8")
    out = tmp_path / "out"

    rc = load_driver().main([str(input_dir), "--out", str(out)])

    assert rc == 0
    summary = json.loads((out / "run_summary.json").read_text(encoding="utf-8"))
    assert summary["files_total"] == 2
    assert summary["released"] == 1
    assert summary["refused"] == 1
    assert summary["skipped"] == 0
    assert summary["refusal_codes"] == {"UNSUPPORTED_INPUT": 1}
    assert "model_hashes" not in summary
    assert {entry["name"]: entry["status"] for entry in summary["files"]} == {"good.csv": "released", "bad.csv": "refused"}

    bad = json.loads((out / "bad.csv.receipt.json").read_text(encoding="utf-8"))
    assert bad["status"] == "refused"
    assert bad.get("data") is None

    good = json.loads((out / "good.csv.receipt.json").read_text(encoding="utf-8"))
    assert good["status"] == "ok"
    assert good["data"] is not None


@pytest.mark.parametrize("output", [".", "nested"])
def test_same_stem_files_get_separate_receipts_and_reruns_ignore_outputs(tmp_path, output):
    (tmp_path / "bank.csv").write_text(MALFORMED, encoding="utf-8")
    (tmp_path / "bank.pdf").write_bytes(b"not a PDF")
    (tmp_path / "notes.txt").write_text("notes", encoding="utf-8")
    out = tmp_path / output
    driver = load_driver()
    args = [str(tmp_path), "--out", str(out)]

    assert driver.main(args) == 0
    initial_summary = (out / "run_summary.json").read_bytes()
    assert driver.main(args) == 0
    assert (out / "run_summary.json").read_bytes() == initial_summary

    summary = json.loads(initial_summary)
    assert (summary["files_total"], summary["refused"], summary["skipped"], summary["errors"]) == (3, 2, 1, 0)
    for entry in summary["files"]:
        name = entry["name"]
        digest = sha256((tmp_path / name).read_bytes()).hexdigest()
        assert entry["sha256_input"] == digest
        if entry["status"] == "refused":
            assert entry["receipt"] == f"{name}.receipt.json"
            receipt = json.loads((out / entry["receipt"]).read_text(encoding="utf-8"))
            assert receipt["error"]["file_sha256"] == digest


def test_over_limit_files_refuse_and_engine_faults_are_separate(tmp_path, monkeypatch):
    (tmp_path / "a.csv").write_text(MALFORMED, encoding="utf-8")
    (tmp_path / "b.csv").write_text(MALFORMED, encoding="utf-8")
    (tmp_path / "c.csv").write_text(GOOD, encoding="utf-8")
    out = tmp_path / "out"
    driver = load_driver()
    process = driver.process
    monkeypatch.setattr(driver, "MAX_BYTES", 1)

    def sometimes_fault(path, *args, **kwargs):
        if path.name == "a.csv":
            raise PermissionError("unreadable")
        if path.name == "b.csv":
            raise driver.EngineFault("model unavailable")
        return process(path, *args, **kwargs)

    monkeypatch.setattr(driver, "process", sometimes_fault)
    assert driver.main([str(tmp_path), "--out", str(out)]) == driver.ENGINE_ERROR
    summary = json.loads((out / "run_summary.json").read_bytes())
    assert (summary["files_total"], summary["refused"], summary["errors"]) == (3, 1, 2)
    assert summary["refusal_codes"] == {"UNSUPPORTED_INPUT": 1}
    assert [entry["engine_error"] for entry in summary["files"][:2]] == ["PermissionError", "EngineFault"]
    assert {path.name for path in out.iterdir()} == {"c.csv.receipt.json", "run_summary.json"}


def test_model_summary_uses_served_identity(tmp_path, monkeypatch):
    (tmp_path / "bank.png").write_bytes(b"statement")
    out = tmp_path / "out"
    driver = load_driver()
    identity = {"weights_sha256": "a" * 64, "calibration_sha256": "b" * 64}

    def release(path, params, **kwargs):
        assert params.model and params.currency == "INR"
        return {"status": "ok", "file": {"sha256": sha256(path.read_bytes()).hexdigest(), "model": identity}}

    monkeypatch.setattr(driver, "process", release)
    assert driver.main([str(tmp_path), "--out", str(out), "--model", "--currency", "inr"]) == 0
    summary = json.loads((out / "run_summary.json").read_bytes())
    assert summary["files"][0]["model"] == identity
    assert summary["model_hashes"] == {"models/roles_head.pt": "a" * 64, "models/roles_calibration.json": "b" * 64}
