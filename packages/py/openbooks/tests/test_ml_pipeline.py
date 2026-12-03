import importlib.util
import json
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

    bad = json.loads((out / "bad.receipt.json").read_text(encoding="utf-8"))
    assert bad["status"] == "refused"
    assert bad.get("data") is None

    good = json.loads((out / "good.receipt.json").read_text(encoding="utf-8"))
    assert good["status"] == "ok"
    assert good["data"] is not None
