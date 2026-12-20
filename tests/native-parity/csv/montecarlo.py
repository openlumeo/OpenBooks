import argparse
import csv
import io
import json
import random
import sys
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

CSV_DIR = Path(__file__).resolve().parent
if str(CSV_DIR) not in sys.path:
    sys.path.insert(0, str(CSV_DIR))

import run_differential as rd

REPO = rd.REPO
OUT_DIR = REPO / "target" / "native-parity-mc"
EVIDENCE = REPO / "docs" / "evidence" / "native-engine"
ROWS_PATH = EVIDENCE / "montecarlo-rows.json"
REPORT_PATH = EVIDENCE / "montecarlo-report.txt"
DEFAULT_SEED = 20261220
DEFAULT_COUNT = 500
MISMATCH_LIST_LIMIT = 20
MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
CURRENCIES = (("INR", 2, 5), ("USD", 2, 2), ("EUR", 2, 1), ("JPY", 0, 1), ("KWD", 3, 1))
DATE_STYLES = (("dmy_slash", 4), ("mdy_slash", 2), ("iso", 2), ("dash", 1), ("dot", 1), ("text_month", 2), ("ambiguous_only", 1))
DATE_FLAG = {"dmy_slash": "dmy", "dash": "dmy", "dot": "dmy", "mdy_slash": "mdy"}
DELIMITERS = (("comma", ","), ("semicolon", ";"), ("tab", "\t"))
DELIMITER_WEIGHTS = (7, 2, 1)
GROUPINGS = ("plain", "western", "indian", "parenthesised_debit", "quoted_grouped")
DESCRIPTIONS = ("Salary", "Rent", "Utilities", "ATM withdrawal", "Transfer to savings", "UPI payment", "Interest credit",
                "Card purchase", "Refund", "Bank fee")
OPENING_DESCRIPTIONS = ("Opening balance", "Balance brought forward")
DATE_HEADERS = ("Date", "Txn Date", "Value Date")
DESC_HEADERS = ("Narration", "Description", "Particulars")
DEBIT_HEADERS = ("Withdrawal Amt.", "Debit", "Debit Amount")
CREDIT_HEADERS = ("Deposit Amt.", "Credit", "Credit Amount")
SIGNED_HEADERS = ("Amount", "Amt", "Transaction Amount")
BALANCE_HEADERS = ("Closing Balance", "Balance", "Running Balance")
LAYOUT_IDS = {"bank": "bank_csv.v1", "signed": "bank_csv_signed.v1"}


def weighted(rng, pairs):
    values, weights = zip(*pairs)
    return rng.choices(values, weights=weights)[0]


def group_western(digits):
    parts = []
    while len(digits) > 3:
        parts.insert(0, digits[-3:])
        digits = digits[:-3]
    parts.insert(0, digits)
    return ",".join(parts)


def group_indian(digits):
    if len(digits) <= 3:
        return digits
    head, tail = digits[:-3], digits[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return ",".join(parts + [tail])


def fmt_minor(value, exp, grouping):
    major, minor = divmod(value, 10 ** exp)
    digits = str(major)
    if grouping in ("western", "quoted_grouped"):
        digits = group_western(digits)
    elif grouping == "indian":
        digits = group_indian(digits)
    return f"{digits}.{minor:0{exp}d}" if exp else digits


def plain_minor(value, exp):
    major, minor = divmod(value, 10 ** exp)
    return f"{major}.{minor:0{exp}d}" if exp else str(major)


def random_opening(rng, exp):
    major = rng.randint(1000, 900000)
    minor = rng.randint(0, 10 ** exp - 1) if exp else 0
    return major * 10 ** exp + minor


def chain(opening, txns):
    bal = opening
    for t in txns:
        bal = bal + t["amt"] if t["dir"] == "credit" else bal - t["amt"]
        t["bal"] = bal


def next_month_start(d):
    return (d.replace(day=28) + timedelta(days=4)).replace(day=1)


def build_dates(rng, n, style, strict):
    d = date(2026, rng.randint(1, 3), rng.randint(1, 10))
    if style == "ambiguous_only" and d.day > 12:
        d = d.replace(day=12)
    out = [d]
    for _ in range(n - 1):
        step = rng.randint(1, 3) if strict else rng.choice((0, 1, 1, 2, 3))
        nxt = out[-1] + timedelta(days=step)
        if style == "ambiguous_only":
            while nxt.day > 12:
                nxt = next_month_start(nxt)
        out.append(nxt)
    return out


DATE_FORMATTERS = {
    "dmy_slash": lambda d: f"{d.day:02d}/{d.month:02d}/{d.year}",
    "mdy_slash": lambda d: f"{d.month:02d}/{d.day:02d}/{d.year}",
    "iso": lambda d: f"{d.year}-{d.month:02d}-{d.day:02d}",
    "dash": lambda d: f"{d.day:02d}-{d.month:02d}-{d.year}",
    "dot": lambda d: f"{d.day:02d}.{d.month:02d}.{d.year}",
    "text_month": lambda d: f"{d.day:02d} {MONTHS[d.month - 1]} {d.year}",
    "ambiguous_only": lambda d: f"{d.day:02d}/{d.month:02d}/{d.year}",
}


def generate(rng, seed, index, out_dir):
    cur, exp, _ = rng.choices(CURRENCIES, weights=[c[2] for c in CURRENCIES])[0]
    style = weighted(rng, DATE_STYLES)
    delim_name, delim = rng.choices(DELIMITERS, weights=DELIMITER_WEIGHTS)[0]
    layout = rng.choices(("bank", "signed"), weights=(3, 1))[0]
    grouping = rng.choice(GROUPINGS)
    if layout == "signed" and grouping == "parenthesised_debit":
        grouping = "plain"
    missing_balance = rng.random() < 0.08
    currency_column = rng.random() < 0.15
    reversed_order = rng.random() < 0.10
    blank_lines = rng.random() < 0.20
    n_rows = rng.randint(1, 12)
    has_opening = (not missing_balance) and (not reversed_order) and rng.random() < 0.5
    duplicate = "none"
    if not missing_balance:
        duplicate = rng.choices(("none", "genuine", "copy"), weights=(85, 7, 8))[0]

    dates = build_dates(rng, n_rows, style, strict=reversed_order)
    opening = random_opening(rng, exp)
    txns = []
    bal = opening
    for k in range(n_rows):
        credit = rng.random() < 0.4
        amt = rng.randint(1, 60000 * 10 ** exp)
        if not credit and amt >= bal:
            credit = True
        bal = bal + amt if credit else bal - amt
        txns.append({"date": dates[k], "desc": rng.choice(DESCRIPTIONS), "dir": "credit" if credit else "debit",
                     "amt": amt, "bal": bal})

    if duplicate == "genuine":
        credits = [i for i, t in enumerate(txns) if t["dir"] == "credit"]
        if credits:
            i = rng.choice(credits)
            txns.insert(i + 1, dict(txns[i]))
            chain(opening, txns)
        else:
            duplicate = "none"
    if duplicate == "copy":
        i = rng.randrange(len(txns))
        txns.insert(i + 1, dict(txns[i]))

    printed_opening = opening
    tamper_kind = None
    if duplicate == "copy":
        tamper_kind = "duplicate_copy"
    elif not missing_balance and rng.random() < 0.30:
        targets = ["balance", "amount"] + (["opening"] if has_opening else [])
        tamper_kind = rng.choice(targets)
        sign = rng.choice((1, -1))
        if tamper_kind == "opening":
            printed_opening = opening + sign
        else:
            i = rng.randrange(len(txns))
            field = "bal" if tamper_kind == "balance" else "amt"
            delta = sign if txns[i][field] + sign >= 1 else 1
            txns[i][field] += delta
    tampered = tamper_kind is not None

    caller = True if not has_opening else rng.random() < 0.30
    flags = []
    if not currency_column or rng.random() < 0.5:
        flags += ["--currency", cur]
    if caller:
        flags += ["--opening", plain_minor(opening, exp)]
    if style in DATE_FLAG:
        proof = any(d.day > 12 for d in dates)
        if not (proof and rng.random() < 0.30):
            flags += ["--date-order", DATE_FLAG[style]]

    fmt_date = DATE_FORMATTERS[style]
    date_h, desc_h = rng.choice(DATE_HEADERS), rng.choice(DESC_HEADERS)
    header = [date_h, desc_h]
    if currency_column:
        header.append("Currency")
    if layout == "bank":
        header += [rng.choice(DEBIT_HEADERS), rng.choice(CREDIT_HEADERS)]
    else:
        header.append(rng.choice(SIGNED_HEADERS))
    if not missing_balance:
        header.append(rng.choice(BALANCE_HEADERS))

    def money_cell(value):
        return fmt_minor(value, exp, grouping)

    def debit_cell(value):
        text = money_cell(value)
        return f"({text})" if grouping == "parenthesised_debit" else text

    def base_cells(date_text, desc):
        cells = [date_text, desc]
        if currency_column:
            cells.append(cur)
        return cells

    rows = [header]
    if has_opening:
        cells = base_cells(fmt_date(dates[0]), rng.choice(OPENING_DESCRIPTIONS))
        cells += ["", ""] if layout == "bank" else [""]
        cells.append(money_cell(printed_opening))
        rows.append(cells)
    body = []
    for t in txns:
        cells = base_cells(fmt_date(t["date"]), t["desc"])
        if layout == "bank":
            if t["dir"] == "credit":
                cells += ["", money_cell(t["amt"])]
            else:
                cells += [debit_cell(t["amt"]), ""]
        else:
            text = money_cell(t["amt"])
            cells.append(f"-{text}" if t["dir"] == "debit" else text)
        if not missing_balance:
            cells.append(money_cell(t["bal"]))
        body.append(cells)
    if reversed_order:
        body.reverse()
    rows += body
    if blank_lines:
        for _ in range(rng.randint(1, 2)):
            rows.insert(rng.randint(1, len(rows)), [])

    buf = io.StringIO()
    writer = csv.writer(buf, delimiter=delim, lineterminator="\n",
                        quoting=csv.QUOTE_ALL if grouping == "quoted_grouped" else csv.QUOTE_MINIMAL)
    writer.writerows(rows)
    name = f"mc-{seed}-{index:04d}"
    (out_dir / f"{name}.csv").write_text(buf.getvalue(), encoding="utf-8", newline="")

    manifest = {
        "file": f"{name}.csv", "seed": seed, "index": index,
        "tampered": tampered, "tamper_kind": tamper_kind,
        "has_printed_opening": has_opening, "caller_opening": caller,
        "date_style": style, "delimiter": delim_name, "currency": cur, "exponent": exp,
        "grouping": grouping, "layout": LAYOUT_IDS[layout] if not missing_balance else "none",
        "missing_balance_header": missing_balance, "currency_column": currency_column,
        "reversed": reversed_order, "blank_lines": blank_lines, "duplicate": duplicate,
        "rows": n_rows, "flags": flags,
    }
    (out_dir / f"{name}.manifest.json").write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n",
                                                   encoding="utf-8", newline="\n")
    return manifest


def evaluate(manifests, binary):
    rows = []
    for m in manifests:
        csv_path = OUT_DIR / m["file"]
        oracle = rd.oracle_outcome(csv_path, m["flags"])
        rust = rd.rust_outcome(binary, csv_path, m["flags"]) if binary else None
        if binary is None:
            verdict, diff = "NOT_BUILT", None
        elif rust["kind"] == "NOT_PORTED":
            verdict, diff = "NOT_PORTED", None
        elif rust["kind"] == "ERROR":
            verdict, diff = "ERROR", rust["detail"]
        else:
            diff = rd.first_diff(oracle["projection"], rust["projection"])
            verdict = "MATCH" if diff is None else "MISMATCH"
        rows.append({
            **m,
            "oracle": {"status": oracle["status"], "code": oracle["code"]},
            "rust": None if rust is None else {"kind": rust["kind"], "status": rust["status"], "code": rust["code"]},
            "verdict": verdict,
            "first_diff": diff,
        })
    return rows


def pct(part, whole):
    return f"{100.0 * part / whole:.1f}%" if whole else "n/a"


def side_metrics(rows, key):
    total = len(rows)
    ok = [r for r in rows if r[key] and r[key]["status"] == "ok"]
    accepts = [r for r in ok if r["tampered"]]
    rejects = [r for r in rows if r[key] and r[key]["status"] == "refused"
               and r[key]["code"] == "BALANCE_MISMATCH" and not r["tampered"] and r["has_printed_opening"]]
    clean_refusals = Counter(r[key]["code"] or r[key]["status"] for r in rows
                             if r[key] and not r["tampered"] and r[key]["status"] != "ok")
    return {"ok": len(ok), "total": total, "false_accepts": accepts, "false_rejects": rejects,
            "clean_refusals": dict(sorted(clean_refusals.items()))}


def summary_lines(rows, seed, count, binary):
    total = len(rows)
    tampered = sum(1 for r in rows if r["tampered"])
    clean_printed = sum(1 for r in rows if not r["tampered"] and r["has_printed_opening"])
    oracle = side_metrics(rows, "oracle")
    lines = [
        "native-engine CSV Monte Carlo parity report",
        f"generated: {datetime.now(timezone.utc).isoformat()}",
        f"seed: {seed}  count: {count}  files: target/native-parity-mc/",
        f"rust binary: {binary if binary else 'NOT_BUILT'}",
        "",
        f"total files: {total}",
        f"ground truth: tampered={tampered} clean={total - tampered} clean_with_printed_opening={clean_printed}",
        "",
        f"oracle release rate: {oracle['ok']}/{total} = {pct(oracle['ok'], total)}",
        f"oracle false_accepts (ok while tampered): {len(oracle['false_accepts'])}",
        f"oracle false_rejects_on_clean (BALANCE_MISMATCH, clean, printed opening): {len(oracle['false_rejects'])}",
        f"oracle refusals on clean files by code: {json.dumps(oracle['clean_refusals'], sort_keys=True)}",
    ]
    if binary is None:
        lines += ["", "rust side: NOT_BUILT (parity, mismatches, not_ported, rust release rate and rust false-accept/reject counts not computed)"]
        return lines
    matches = sum(1 for r in rows if r["verdict"] == "MATCH")
    mismatched = [r for r in rows if r["verdict"] in ("MISMATCH", "ERROR")]
    not_ported = sum(1 for r in rows if r["verdict"] == "NOT_PORTED")
    rust = side_metrics(rows, "rust")
    lines += [
        "",
        f"rust release rate: {rust['ok']}/{total} = {pct(rust['ok'], total)}",
        f"parity matches: {matches}/{total}",
        f"mismatches (MISMATCH or ERROR): {len(mismatched)}",
        f"not_ported: {not_ported}",
        f"rust false_accepts (ok while tampered): {len(rust['false_accepts'])}",
        f"rust false_rejects_on_clean (BALANCE_MISMATCH, clean, printed opening): {len(rust['false_rejects'])}",
        f"rust refusals on clean files by code: {json.dumps(rust['clean_refusals'], sort_keys=True)}",
        "",
        f"first {MISMATCH_LIST_LIMIT} mismatches (file | oracle status/code | rust status/code | first differing key):",
    ]
    for r in mismatched[:MISMATCH_LIST_LIMIT]:
        o = f"{r['oracle']['status']}/{r['oracle']['code'] or '-'}"
        x = "-" if r["rust"] is None else f"{r['rust']['status']}/{r['rust']['code'] or '-'}"
        lines.append(f"  {r['file']} | {o} | {x} | {r['verdict']}: {r['first_diff']}")
    if not mismatched:
        lines.append("  none")
    lines += ["", "rust false_accept files:"]
    lines += [f"  {r['file']}" for r in rust["false_accepts"][:MISMATCH_LIST_LIMIT]] or ["  none"]
    lines += ["", "rust false_reject files:"]
    lines += [f"  {r['file']}" for r in rust["false_rejects"][:MISMATCH_LIST_LIMIT]] or ["  none"]
    return lines


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("seed", nargs="?", type=int, default=DEFAULT_SEED)
    parser.add_argument("count", nargs="?", type=int, default=DEFAULT_COUNT)
    args = parser.parse_args()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    rng = random.Random(args.seed)
    manifests = [generate(rng, args.seed, i, OUT_DIR) for i in range(args.count)]
    print(f"generated {len(manifests)} files in {OUT_DIR}")
    binary = rd.binary_path()
    rows = evaluate(manifests, binary)
    lines = summary_lines(rows, args.seed, args.count, binary)
    if binary is None:
        print("NOT_BUILT: openbooks-verify.exe not found under target/release or target/debug; Rust side skipped")
    print("\n".join(lines))
    REPORT_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    ROWS_PATH.write_text(json.dumps(rows, indent=2, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print(f"report: {REPORT_PATH}")
    print(f"rows: {ROWS_PATH}")


if __name__ == "__main__":
    main()
