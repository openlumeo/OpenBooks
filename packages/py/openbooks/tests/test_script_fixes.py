import importlib.util
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[4]
SCRIPTS = ROOT / "scripts"


def load_script(name: str):
    spec = importlib.util.spec_from_file_location(name, SCRIPTS / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def word(text: str, conf):
    return SimpleNamespace(text=text, conf=conf)


def test_amount_tokens_keeps_zero_confidence():
    eval_real_ocr = load_script("eval_real_ocr")
    assert eval_real_ocr.amount_tokens([[word("12.50", 0.0)]]) == [("12.50", 0.0)]


def test_amount_tokens_treats_missing_confidence_as_certain():
    eval_real_ocr = load_script("eval_real_ocr")
    assert eval_real_ocr.amount_tokens([[word("12.50", None)]]) == [("12.50", 1.0)]


def test_date_found_keeps_zero_confidence():
    eval_real_ocr = load_script("eval_real_ocr")
    assert eval_real_ocr.date_found([[word("2024-01-05", 0.0)]], "2024-01-05") == (True, 0.0)


def test_run_sizes_defaults_and_partial_argv():
    train_roles_bits = load_script("train_roles_bits")
    assert train_roles_bits.run_sizes([]) == (1200, 150, 12)
    assert train_roles_bits.run_sizes(["5"]) == (5, 150, 12)
    assert train_roles_bits.run_sizes(["5", "6"]) == (5, 6, 12)
    assert train_roles_bits.run_sizes(["5", "6", "7"]) == (5, 6, 7)
