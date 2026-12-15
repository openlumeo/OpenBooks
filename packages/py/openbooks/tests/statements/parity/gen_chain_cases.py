from __future__ import annotations

import json
import random
from decimal import Decimal
from pathlib import Path

from openbooks.core.errors import Refusal
from openbooks.statements.pdf_words import Word
from openbooks.statements.roles import Pred, Predictions

SEED = 20260615
ROLE_ORDER = ("debit", "credit", "balance")
STRUCTURAL = ("three_values", "zero_values", "empty_role_set")
FIXTURE = Path(__file__).resolve().parents[5] / "rust" / "openbooks-ml" / "tests" / "fixtures" / "chain_parity.json"
NOTES = (
    "Amounts are integer minor units (amount * 100). Each row lists its values and, for each value, the role set "
    "the model allows (debit, credit, balance). 'python' is the authoritative outcome of "
    "openbooks.statements.roles.Predictions.resolve_chain with native_resolver=None: 'ok' gives the role of every "
    "value in row order for the unique chain; 'refused' means Python raised Refusal(LOW_CONFIDENCE) because no unique "
    "chain exists or a row has no model-supported reading. 'rust' is the expected outcome of "
    "openbooks_ml::balance::resolve_unique_chain: the same 'ok' as python; 'refused' for Err(NoUniqueChain); "
    "'invalid' for Err(InvalidRow). Structural cases (three_values, zero_values, empty_role_set) are the only cases "
    "where python and rust differ: Python rejects the row with the same refusal as an unresolvable chain, while Rust "
    "reports InvalidRow for a row with 0 or more than 2 values or an empty role set. Each structural case is built on "
    "a valid prefix, so the invalid row is the first row either resolver fails on. 'kind' is the generator category."
)


def _extras(rng, roles, extra_probability):
    return tuple(role for role in ROLE_ORDER if role in roles or rng.random() < extra_probability)


def _true_row(rng, balance, extra_probability):
    if rng.random() < 0.8:
        amount = rng.randint(1, 500_000)
        if rng.random() < 0.5:
            role, after = "debit", balance - amount
        else:
            role, after = "credit", balance + amount
        amount_roles = _extras(rng, (role,), extra_probability)
        balance_roles = _extras(rng, ("balance",), extra_probability)
        if rng.random() < 0.5:
            return [amount, after], [amount_roles, balance_roles], after
        return [after, amount], [balance_roles, amount_roles], after
    return [balance], [_extras(rng, ("balance",), extra_probability)], balance


def _true_chain(rng, count, opening, extra_probability):
    rows = []
    balance = opening
    for _ in range(count):
        values, allowed, balance = _true_row(rng, balance, extra_probability)
        rows.append((values, allowed))
    return rows, balance


def _structural_row(rng, kind):
    if kind == "three_values":
        return [rng.randint(1, 500_000) for _ in range(3)], [("debit", "balance")] * 3
    if kind == "zero_values":
        return [], []
    values = [rng.randint(1, 500_000), rng.randint(1, 500_000)]
    if rng.random() < 0.5:
        return values, [(), ("balance",)]
    return values, [("debit", "balance"), ()]


def _planned_cases(rng):
    planned = []

    def add(kind, rows, opening, closing):
        planned.append((kind, rows, opening, closing))

    for _ in range(150):
        opening = rng.randint(0, 2_000_000)
        rows, final = _true_chain(rng, rng.randint(2, 8), opening, 0.25)
        add("valid_known_ends", rows, opening, final)

    for _ in range(80):
        rows, final = _true_chain(rng, rng.randint(2, 8), rng.randint(0, 2_000_000), 0.25)
        add("unknown_opening", rows, None, final)

    for _ in range(60):
        opening = rng.randint(0, 2_000_000)
        rows, _ = _true_chain(rng, rng.randint(2, 8), opening, 0.25)
        add("unknown_closing", rows, opening, None)

    for _ in range(40):
        rows, _ = _true_chain(rng, rng.randint(2, 8), rng.randint(0, 2_000_000), 0.25)
        add("unknown_both", rows, None, None)

    for _ in range(60):
        opening = rng.randint(0, 2_000_000)
        rows, final = _true_chain(rng, rng.randint(2, 8), opening, 0.25)
        delta = rng.choice((-1, 1)) * rng.randint(1, 500)
        add("tampered_closing", rows, opening, final + delta)

    for _ in range(40):
        opening = rng.randint(0, 2_000_000)
        rows, final = _true_chain(rng, rng.randint(2, 8), opening, 0.25)
        delta = rng.choice((-1, 1)) * rng.randint(1, 500)
        add("tampered_opening", rows, opening + delta, final)

    for _ in range(60):
        first = rng.randint(1, 500_000)
        second = rng.randint(1, 500_000)
        tie = ([first, second], [("debit", "balance"), ("debit", "balance")])
        start = second if rng.random() < 0.5 else first
        tail, final = _true_chain(rng, rng.randint(0, 3), start, 0.25)
        closing = final if rng.random() < 0.5 else None
        add("ambiguous_tie", [tie] + tail, first + second, closing)

    for _ in range(40):
        amount = rng.randint(1, 500_000)
        if rng.random() < 0.5:
            allowed = [("debit", "balance"), ("debit", "balance")]
        else:
            allowed = [("debit", "balance"), ("balance", "credit")]
        closing = rng.choice((amount, None, amount + 1))
        add("same_value_twice", [([amount, amount], allowed)], 2 * amount, closing)

    for _ in range(40):
        value = rng.randint(0, 900_000)
        allowed = rng.choice((("balance",), ("debit",), ("debit", "balance"), ("credit", "balance"), ("credit",)))
        tail, final = _true_chain(rng, rng.randint(0, 2), value, 0.25)
        opening = value if rng.random() < 0.7 else None
        closing = final if rng.random() < 0.5 else None
        add("single_value_rows", [([value], [allowed])] + tail, opening, closing)

    for _ in range(30):
        opening = rng.randint(0, 2_000_000)
        rows, final = _true_chain(rng, rng.randint(40, 60), opening, 0.15)
        known_opening, known_closing = rng.choice(((True, True), (False, True), (True, False)))
        add("long_chain", rows, opening if known_opening else None, final if known_closing else None)

    for index in range(30):
        opening = rng.randint(0, 2_000_000)
        prefix, _ = _true_chain(rng, rng.randint(1, 4), opening, 0.25)
        kind = STRUCTURAL[index % len(STRUCTURAL)]
        closing = rng.choice((None, rng.randint(0, 2_000_000)))
        add(kind, prefix + [_structural_row(rng, kind)], opening, closing)

    for _ in range(40):
        rows = []
        for _ in range(rng.randint(1, 4)):
            values = [rng.randint(0, 900_000) for _ in range(rng.choice((1, 2)))]
            allowed = [tuple(r for r in ROLE_ORDER if rng.random() < 0.5) or (rng.choice(ROLE_ORDER),) for _ in values]
            rows.append((values, allowed))
        opening = rng.choice((None, rng.randint(0, 900_000)))
        closing = rng.choice((None, rng.randint(0, 900_000)))
        add("random_noise", rows, opening, closing)

    # Explicit boundaries supplement the small random amounts above.
    for opening, changes in (
        (0, (0, 7, -7, 0)),
        (-100, (-25, 50, -200, 300)),
        (10**17, (10**16, -10**16, 1, -2)),
    ):
        balance = opening
        rows = []
        for change in changes:
            balance += change
            role = "credit" if change >= 0 else "debit"
            rows.append(([abs(change), balance], [(role,), ("balance",)]))
        add("boundary_chain", rows, opening, balance)
        add("boundary_wrong_close", rows, opening, balance + 1)

    return planned


def _row(values, allowed):
    return {"values": list(values), "allowed": [list(roles) for roles in allowed]}


def _amount(minor):
    return None if minor is None else Decimal(minor) / 100


def _python_outcome(rows, opening, closing):
    table = {}
    minor_of = {}
    tokens_by_row = []
    index = 0
    for row in rows:
        tokens = []
        for minor, allowed in zip(row["values"], row["allowed"]):
            word = Word(str(minor), float(index), 0.0, float(index) + 1.0, 1.0, 1)
            index += 1
            table[word] = Pred(allowed[0] if allowed else "", tuple(allowed), "money", ("money",))
            minor_of[word] = minor
            tokens.append(word)
        tokens_by_row.append(tokens)
    resolver = Predictions(table, native_resolver=None)
    try:
        assignments = resolver.resolve_chain(
            tokens_by_row, _amount(opening), _amount(closing), lambda word: Decimal(minor_of[word]) / 100
        )
    except Refusal:
        return {"refused": True}
    return {"ok": [[assignment[word] for word in tokens] for assignment, tokens in zip(assignments, tokens_by_row)]}


def _rust_expectation(kind, python):
    if kind in STRUCTURAL:
        if python != {"refused": True}:
            raise RuntimeError(f"structural case {kind} resolved in python: {python}")
        return {"invalid": True}
    return python


def build_document():
    cases = []
    for index, (kind, rows, opening, closing) in enumerate(_planned_cases(random.Random(SEED))):
        case_rows = [_row(values, allowed) for values, allowed in rows]
        python = _python_outcome(case_rows, opening, closing)
        cases.append({
            "closing": closing,
            "id": f"{kind}-{index:04d}",
            "kind": kind,
            "opening": opening,
            "python": python,
            "rows": case_rows,
            "rust": _rust_expectation(kind, python),
        })
    return {"cases": cases, "notes": NOTES, "seed": SEED}


def render_document(document):
    return json.dumps(document, sort_keys=True, indent=2) + "\n"


def main():
    document = build_document()
    FIXTURE.parent.mkdir(parents=True, exist_ok=True)
    FIXTURE.write_bytes(render_document(document).encode("utf-8"))
    cases = document["cases"]
    resolving = sum("ok" in case["python"] for case in cases)
    refusing = sum("refused" in case["python"] for case in cases)
    print(f"cases={len(cases)} resolving={resolving} refusing={refusing} fixture={FIXTURE}")


if __name__ == "__main__":
    main()
