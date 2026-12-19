"""Evaluate clean twins of the original frozen challenge's attacks."""

import argparse
import json
from pathlib import Path

import v3_challenge as challenge
import v3_twin_controls as twins

ROOT = Path("out/v3-twin-controls-v1")
MANIFEST = Path("docs/evidence/v3-twin-controls-v1.json")
EXPECTED = dict.fromkeys(
    challenge.ATTACKS[:6] + challenge.ATTACKS[9:], "BALANCE_MISMATCH"
)
EXPECTED.update(
    {
        "row-order": "DATE_ORDER",
        "page-order": "PAGE_ORDER",
        "missing-final-page": "MISSING_END",
    }
)


def generate():
    frozen = json.loads(challenge.MANIFEST.read_text(encoding="utf-8"))
    ROOT.mkdir(parents=True, exist_ok=True)
    challenge.ROOT = ROOT
    pairs = {}
    for offset, attack in enumerate(challenge.ATTACKS):
        index = 121 + offset
        truth = challenge.base.ledger(index)
        challenge.base.reconcile(truth)
        layout = frozen[attack]["layout"]
        original = challenge.store(
            attack,
            challenge.adversarial(index, truth, attack),
            truth,
            layout,
            attack,
            "adversarial",
        )
        if any(original[key] != frozen[attack][key] for key in (".pdf", ".json")):
            raise ValueError("attack reconstruction drift: " + attack)
        pages = [challenge.base.page(index, truth, n) for n in (1, 2)]
        twin = challenge.store(
            "control-" + attack, pages, truth, layout, "clean", "clean"
        )
        pairs[attack] = dict(
            attack_sha256=original[".pdf"],
            control_sha256=twin[".pdf"],
            truth_sha256=twin[".json"],
        )
    if MANIFEST.exists():
        if json.loads(MANIFEST.read_text(encoding="utf-8")) != pairs:
            raise ValueError("twin manifest drift")
    else:
        MANIFEST.write_text(json.dumps(pairs, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--generate", action="store_true")
    args = parser.parse_args()
    if args.generate:
        generate()
    elif not twins.evaluate(ROOT, MANIFEST, Path("out/v3-challenge-v1"), EXPECTED, ""):
        raise SystemExit(1)
