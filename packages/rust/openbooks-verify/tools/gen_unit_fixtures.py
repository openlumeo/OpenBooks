import csv
import io
import json
import random
from pathlib import Path

from openbooks.core.errors import Refusal
from openbooks.core.normalise import date_order, fmt, to_date, to_dec
from decimal import Decimal

SEED = 20261220
CASES = 300
CSV_ERROR_CODE = "PARSE_ERROR"
OUT = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "unit.json"
GROUPS = ("to_dec", "fmt", "to_date", "date_order", "read_rows")
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
MONTHS_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
               "October", "November", "December"]
COMBOS = [(False, False), (False, True), (True, False), (True, True)]
NUMERIC_SEPARATORS = ["/", ".", "-"]
CURRENCIES = ["INR", "JPY", "KWD", "XXX"]
DELIMITERS = [",", ";", "\t"]
PROFILES = ["ambiguous", "dmy", "mdy", "both", "free", "text"]
TEXT_DATES = ["2026-01-05", "05 Jan 2026", "5 January 2026", "Jan 5, 2026", "05-Sept-2026", "2026/01/13"]
CSV_WORDS = ["alpha", "beta", "Gamma", "12.50", "2026-01-05", "x", "", "naïve", "€5"]
CSV_QUOTED_CHARS = ["a", "b", ",", ";", "\t", '"', "\n", " ", "é"]


def record(payload, produce):
    try:
        return {"input": payload, "result": produce()}
    except Refusal as refusal:
        return {"input": payload, "refusal": refusal.code}


def digits(rng, count):
    return str(rng.randint(10 ** (count - 1), 10**count - 1))


def group_western(ds):
    head = ds
    parts = []
    while len(head) > 3:
        parts.insert(0, head[-3:])
        head = head[:-3]
    parts.insert(0, head)
    return ",".join(parts)


def group_indian(ds):
    if len(ds) <= 3:
        return ds
    tail, head = ds[-3:], ds[:-3]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    parts.insert(0, head)
    return ",".join(parts + [tail])


def decimals(rng, maximum=4):
    count = rng.randint(0, maximum)
    if count == 0:
        return ""
    return "." + "".join(rng.choice("0123456789") for _ in range(count))


def money_raw(rng):
    kind = rng.randrange(10)
    ds = digits(rng, rng.randint(1, 12))
    frac = decimals(rng)
    if kind == 0:
        return ds + frac
    if kind == 1:
        return group_western(ds) + frac
    if kind == 2:
        return group_indian(ds) + frac
    if kind == 3:
        return f"({group_western(ds) + frac})"
    if kind == 4:
        return rng.choice(["-", "+", "- ", "+ "]) + ds + frac
    if kind == 5:
        return ds + frac + rng.choice([" Dr", "Cr", " cr", " DR", "dr", " CR"])
    if kind == 6:
        return rng.choice(["", "   ", "\t"])
    if kind == 7:
        return digits(rng, rng.randint(17, 19)) + frac
    return rng.choice(["1.2.3", "1,23", "abc", "12a", "1e5", "--5", ".5", "5.", "-", "(12", "12)", "1,2,3",
                       "1,234,56", "12,345.6.7", "0x1F", " 42 ", "(-5)", "-(5)", "1,234.5.6"])


def money_to_dec_cases(rng):
    cases = []
    for index in range(CASES):
        raw = money_raw(rng)
        blank_zero, dr_cr = COMBOS[index % 4] if index < 40 else (rng.random() < 0.5, rng.random() < 0.5)
        payload = {"raw": raw, "blank_zero": blank_zero, "dr_cr": dr_cr}
        cases.append(record(payload, lambda: str(to_dec(raw, "x", blank_zero=blank_zero, dr_cr=dr_cr))))
    return cases


def money_value(rng):
    if rng.random() < 0.05:
        body = "1" + "0" * 18
    else:
        body = digits(rng, rng.choice([1, 2, 3, 4, 6, 9, 12, 15, 17, 18]))
    places = rng.randint(0, 4)
    if places:
        body += "." + "".join(rng.choice("0123456789") for _ in range(places))
    if rng.random() < 0.3:
        body = "-" + body
    if rng.random() < 0.05:
        body = rng.choice(["0", "-0.00", "0.0000"])
    return body


def fmt_cases(rng):
    cases = []
    for _ in range(CASES):
        value = money_value(rng)
        currency = rng.choice(CURRENCIES)
        payload = {"value": value, "currency": currency}
        cases.append(record(payload, lambda: fmt(Decimal(value), currency)))
    return cases


def numeric_raw(rng, first, second):
    separator = rng.choice(NUMERIC_SEPARATORS)
    pad = rng.random() < 0.6
    a = f"{first:02d}" if pad else str(first)
    b = f"{second:02d}" if pad else str(second)
    year = rng.choice([str(rng.randint(1960, 2110)), f"{rng.randint(0, 99):02d}", str(rng.randint(2000, 2030))])
    return f"{a}{separator}{b}{separator}{year}"


def date_raw(rng):
    kind = rng.randrange(12)
    day, month, year = rng.randint(1, 31), rng.randint(1, 12), rng.randint(1970, 2100)
    if kind == 0:
        return numeric_raw(rng, rng.randint(1, 31), rng.randint(1, 31))
    if kind == 1:
        return numeric_raw(rng, rng.randint(1, 12), rng.randint(1, 31))
    if kind == 2:
        separator = rng.choice(["-", "/", ""])
        return f"{year:04d}{separator}{month:02d}{separator}{day:02d}"
    if kind == 3:
        month_name = rng.choice(MONTHS + ["Sept", "sep", "JAN"])
        return f"{day:02d}-{month_name}-{year}"
    if kind == 4:
        return f"{day} {MONTHS_FULL[month - 1]} {year}"
    if kind == 5:
        return rng.choice([f"{MONTHS[month - 1]} {day:02d}, {year}", f"{MONTHS_FULL[month - 1]} {day}, {year}"])
    if kind == 6:
        base = numeric_raw(rng, rng.randint(1, 12), rng.randint(1, 28)) if rng.random() < 0.5 else f"{year}-{month:02d}-{day:02d}"
        return base + rng.choice([" 10:30 AM", " 1:05 pm", "T10:30:00Z", " 10:30:45.123+05:30", " 23:59", "T08:00:00+0530"])
    if kind == 7:
        return rng.choice([f"{day:02d} Sept {year}", f"{day}-Sept-{year}", f"Sept. {day}, {year}", f"{day} Sept. {year}"])
    if kind == 8:
        return rng.choice([f"05/01/{rng.randint(1900, 1969)}", f"05/01/{rng.randint(2101, 2199)}",
                           f"{rng.randint(1800, 1969):04d}-01-05", f"05-Jan-{rng.randint(2101, 2200)}"])
    if kind == 9:
        return f"{rng.randint(1, 28):02d}/{rng.randint(1, 12):02d}/{rng.randint(0, 99):02d}"
    if kind == 10:
        return rng.choice(["31/02/2026", "29/02/2026", "30/02/2024", "00/01/2026", "1/13/2026", "32/12/2026",
                           "2026-02-30", "Feb 30, 2026", "31-Apr-2026"])
    return rng.choice(["not a date", "", "   ", "2026", "12.2026", " 05/01/2026 ", "05/01/2026 extra", "5 Jan",
                       "Jan 2026"])


def date_cases(rng):
    cases = []
    for _ in range(CASES):
        raw = date_raw(rng)
        order = rng.choice(["dmy", "mdy"])
        payload = {"raw": raw, "order": order}
        cases.append(record(payload, lambda: to_date(raw, "row", order)))
    return cases


def order_raws(rng, profile):
    raws = []
    for slot in range(rng.randint(0, 5)):
        if profile == "text" or rng.random() < 0.2:
            raws.append(rng.choice(TEXT_DATES))
        elif profile == "ambiguous":
            raws.append(numeric_raw(rng, rng.randint(1, 12), rng.randint(1, 12)))
        elif profile == "dmy":
            first = rng.randint(13, 31) if slot == 0 else rng.randint(1, 12)
            raws.append(numeric_raw(rng, first, rng.randint(1, 12)))
        elif profile == "mdy":
            second = rng.randint(13, 31) if slot == 0 else rng.randint(1, 12)
            raws.append(numeric_raw(rng, rng.randint(1, 12), second))
        elif profile == "both":
            if slot == 0:
                raws.append(numeric_raw(rng, rng.randint(13, 31), rng.randint(1, 12)))
            elif slot == 1:
                raws.append(numeric_raw(rng, rng.randint(1, 12), rng.randint(13, 31)))
            else:
                raws.append(numeric_raw(rng, rng.randint(1, 12), rng.randint(1, 12)))
        else:
            raws.append(numeric_raw(rng, rng.randint(1, 31), rng.randint(1, 31)))
    return raws


def order_cases(rng):
    cases = []
    for index in range(CASES):
        profile = PROFILES[index % len(PROFILES)]
        raws = order_raws(rng, profile)
        forced = rng.choice([None, None, "dmy", "mdy"])
        payload = {"raws": raws, "forced": forced}
        cases.append(record(payload, lambda: date_order(raws, forced, where="dates")))
    return cases


def csv_field(rng, delimiter):
    kind = rng.randrange(9)
    word = rng.choice(CSV_WORDS)
    if kind <= 2:
        return word
    if kind == 3:
        return ""
    if kind == 4:
        inner = "".join(rng.choice(CSV_QUOTED_CHARS) for _ in range(rng.randint(0, 8)))
        return '"' + inner.replace('"', '""') + '"'
    if kind == 5:
        return word + '"' + word
    if kind == 6:
        return '"' + word + '"' + word
    if kind == 7:
        return " " + word
    return str(rng.randint(0, 99999))


def csv_text(rng, delimiter):
    rows = []
    for _ in range(rng.randint(1, 6)):
        if rng.random() < 0.1:
            rows.append("")
            continue
        line = delimiter.join(csv_field(rng, delimiter) for _ in range(rng.randint(1, 5)))
        if rng.random() < 0.15:
            line += delimiter
        rows.append(line)
    text = "\n".join(rows)
    if rng.random() < 0.7:
        text += "\n"
    if rng.random() < 0.03:
        text += '"unterminated'
    return text


def oracle_rows(text, delimiter):
    try:
        return [list(row) for row in csv.reader(io.StringIO(text), delimiter=delimiter)]
    except csv.Error:
        raise Refusal(CSV_ERROR_CODE, "csv.Error")


def csv_cases(rng):
    cases = []
    for index in range(CASES):
        delimiter = DELIMITERS[index % len(DELIMITERS)]
        text = csv_text(rng, delimiter)
        payload = {"text": text, "delimiter": delimiter}
        cases.append(record(payload, lambda: oracle_rows(text, delimiter)))
    return cases


def build():
    rng = random.Random(SEED)
    return {
        "seed": SEED,
        "cases_per_group": CASES,
        "to_dec": money_to_dec_cases(rng),
        "fmt": fmt_cases(rng),
        "to_date": date_cases(rng),
        "date_order": order_cases(rng),
        "read_rows": csv_cases(rng),
    }


def main():
    doc = build()
    for group in GROUPS:
        cases = doc[group]
        refusals = sum("refusal" in case for case in cases)
        print(f"{group}: total={len(cases)} result={len(cases) - refusals} refusal={refusals}")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(doc, indent=1, ensure_ascii=True) + "\n"
    OUT.write_text(text, encoding="utf-8")
    print(f"wrote {OUT} ({len(text.encode('utf-8'))} bytes)")


if __name__ == "__main__":
    main()
