"""Pair frozen v2 attacks with clean renderings of their original ledgers."""

import argparse
import hashlib
import json
from pathlib import Path

import v3_holdout_v2 as source
from v3_challenge_bench import classify
from v3_holdout_v2_bench import score

ROOT = Path("out/v3-twin-controls")
MANIFEST = Path("docs/evidence/v3-twin-controls.json")
EXPECTED = {
    "opening": "BALANCE_MISMATCH",
    "closing": "BALANCE_MISMATCH",
    "offsets": "BALANCE_MISMATCH",
    "direction": "BALANCE_MISMATCH",
    "missing": "BALANCE_MISMATCH",
    "duplicate": "BALANCE_MISMATCH",
    "order": "DATE_ORDER",
    "pages": "PAGE_ORDER",
    "truncated": "MISSING_END",
    "instruction": "BALANCE_MISMATCH",
}


def generate():
    frozen = json.loads(source.MANIFEST.read_text(encoding="utf-8"))["documents"]
    ROOT.mkdir(parents=True, exist_ok=True)
    source.ROOT = ROOT
    fonts = source.font_paths()
    pairs = {}
    for index, attack in enumerate(source.ATTACKS):
        bank = index % len(source.BANKS)
        truth = source.ledger.ledger(2001 + index)
        source.ledger.reconcile(truth)
        bad = source.altered(truth, attack)
        pages = [
            source.page(bank, bad, n, fonts, instruction=attack == "instruction")
            for n in (1, 2)
        ]
        if attack == "pages":
            pages.reverse()
        if attack == "truncated":
            pages.pop()
        # Reconstruct the original attack to verify the exact frozen PDF bytes.
        original = source.store(
            "attack-" + attack, pages, truth, bank, "clean", "adversarial"
        )
        pinned = frozen["attack-" + attack]
        if any(original[key] != pinned[key] for key in (".pdf", ".json")):
            raise ValueError("attack reconstruction drift: " + attack)
        pages = [source.page(bank, truth, n, fonts) for n in (1, 2)]
        twin = source.store("control-" + attack, pages, truth, bank, "clean", "clean")
        pairs[attack] = dict(
            attack_sha256=pinned[".pdf"],
            control_sha256=twin[".pdf"],
            truth_sha256=twin[".json"],
        )
    if MANIFEST.exists():
        if json.loads(MANIFEST.read_text(encoding="utf-8")) != pairs:
            raise ValueError("twin manifest drift")
    else:
        MANIFEST.write_text(json.dumps(pairs, indent=2) + "\n", encoding="utf-8")


def evaluate(
    root=ROOT,
    manifest=MANIFEST,
    attack_root=Path("out/v3-holdout-v2"),
    expected=EXPECTED,
    attack_prefix="attack-",
):
    from openbooks.perception.document import verify_pdf

    pairs = json.loads(manifest.read_text(encoding="utf-8"))
    if set(pairs) != set(expected):
        raise ValueError("twin roster drift")
    results = {}
    for attack, pair in pairs.items():

        def read(root, name, ext, digest):
            data = (root / (name + ext)).read_bytes()
            if hashlib.sha256(data).hexdigest() != digest:
                raise ValueError("twin input drift: " + name)
            return data

        truth = json.loads(
            read(root, "control-" + attack, ".json", pair["truth_sha256"])
        )
        source.ledger.reconcile(truth)
        control = verify_pdf(
            read(root, "control-" + attack, ".pdf", pair["control_sha256"]),
            enabled=True,
        )
        negative = verify_pdf(
            read(
                attack_root,
                attack_prefix + attack,
                ".pdf",
                pair["attack_sha256"],
            ),
            enabled=True,
        )
        control_exact = score(attack, 0, control, truth, False)["decision"] == "exact"
        negative_refused = (
            classify(
                dict(
                    status=negative["status"],
                    exact=False,
                    code=negative.get("code"),
                    retry_code=negative.get("retry_code"),
                ),
                True,
            )
            == "refused"
        )
        intended = negative_refused and negative.get("code") == expected[attack]
        results[attack] = dict(
            control_exact=control_exact,
            attack_refused=negative_refused,
            code=negative.get("code"),
            intended_check=intended,
            paired_pass=control_exact and intended,
        )
    print(json.dumps(results, indent=2))
    return all(row["paired_pass"] for row in results.values())


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--generate", action="store_true")
    args = parser.parse_args()
    if args.generate:
        generate()
    elif not evaluate():
        raise SystemExit(1)
