import json
import random
from pathlib import Path

RUNS = 10000
SEED = 20261220
HORIZONS = {"now_3h_swarm": 15, "week": 100, "month": 400}
WEIGHTS = (0.35, 0.25, 0.2, 0.2)
GATE_BONUS = 20
FAIL_PENALTY = 5

ITEMS = {
    "native_csv_npm": dict(h=(4, 8, 20), v=(55, 75, 90), fit=(1, 1, .8, .8), reg=.15, lic=.02, deps=[], gate=0, src="evidence: crate covers 2 of 11 layouts, parity 12/12 and 500/500"),
    "license_and_docs_fix": dict(h=(1, 2, 5), v=(30, 45, 60), fit=(.8, .5, .5, .6), reg=.02, lic=.05, deps=[], gate=2, src="evidence: Section 11 claims 8 and 9 failed"),
    "mcp_smoke_run": dict(h=(1, 3, 8), v=(35, 50, 70), fit=(.6, .5, .5, .5), reg=.05, lic=0, deps=[], gate=1, src="evidence: Section 11 claim 7 is a gap"),
    "atomic_batch": dict(h=(4, 10, 24), v=(50, 70, 90), fit=(.8, 1, 1, .8), reg=.25, lic=0, deps=[], gate=1, src="evidence: Section 11 claim 6 failed, cli.py writes partial output"),
    "row_links": dict(h=(8, 20, 50), v=(60, 80, 95), fit=(1, .8, .7, 1), reg=.3, lic=0, deps=[], gate=1, src="evidence: Section 11 claim 3 failed, MT940 entries have no page or row"),
    "web_build_and_deploy": dict(h=(2, 5, 12), v=(60, 75, 90), fit=(.4, .3, .3, .3), reg=.1, lic=0, deps=[], gate=0, src="evidence: build fails on pnpm symlinks, passes hoisted"),
    "ortools_reconciliation": dict(h=(25, 50, 120), v=(55, 75, 92), fit=(.9, 1, .9, .9), reg=.15, lic=.05, deps=[], gate=0, src="assumption"),
    "tacle_formula_discovery": dict(h=(30, 70, 160), v=(40, 70, 95), fit=(.7, .8, .5, .7), reg=.2, lic=.25, deps=[], gate=0, src="assumption, license unverified"),
    "formualizer_spreadsheet": dict(h=(20, 40, 90), v=(45, 65, 85), fit=(.8, 1, .6, .7), reg=.12, lic=.1, deps=[], gate=0, src="assumption"),
    "tieout_multi_match": dict(h=(15, 30, 70), v=(40, 60, 80), fit=(.9, 1, .8, .9), reg=.12, lic=.15, deps=[], gate=0, src="assumption"),
    "splink_matching": dict(h=(20, 40, 90), v=(35, 55, 80), fit=(.6, .7, .5, .7), reg=.15, lic=.05, deps=[], gate=0, src="assumption"),
    "reconkit_native": dict(h=(10, 22, 50), v=(40, 60, 80), fit=(.9, 1, .8, .9), reg=.1, lic=.1, deps=[], gate=0, src="assumption"),
    "pyxirr_financial": dict(h=(6, 12, 30), v=(30, 50, 70), fit=(.7, .5, .5, .6), reg=.1, lic=.02, deps=[], gate=0, src="assumption, XIRR is a solver so exactness fit is low"),
    "ironcalc_spreadsheet_ui": dict(h=(30, 60, 140), v=(25, 45, 70), fit=(.6, .8, .4, .5), reg=.2, lic=.1, deps=["formualizer_spreadsheet"], gate=0, src="assumption"),
    "arelle_xbrl": dict(h=(40, 90, 200), v=(20, 40, 65), fit=(.8, .9, .5, .8), reg=.2, lic=.05, deps=[], gate=0, src="assumption"),
    "full_native_port_pdf_ocr": dict(h=(150, 350, 900), v=(60, 85, 98), fit=(1, 1, .9, .9), reg=.35, lic=.2, deps=["native_csv_npm"], gate=0, src="assumption, 9 of 11 layouts remain unported"),
    "byo_erp_tally_sap": dict(h=(80, 160, 400), v=(50, 75, 95), fit=(.7, .9, 1, .8), reg=.25, lic=.05, deps=["license_and_docs_fix"], gate=0, src="assumption"),
    "cloud_erp_qbo_xero_zoho": dict(h=(60, 120, 300), v=(45, 70, 90), fit=(.7, .9, 1, .8), reg=.25, lic=.05, deps=["byo_erp_tally_sap"], gate=0, src="assumption"),
    "retention_audit": dict(h=(3, 6, 14), v=(20, 35, 50), fit=(.6, .5, .5, .5), reg=.02, lic=0, deps=[], gate=0, src="assumption"),
}

NAMES = list(ITEMS)

BRIEF_ORDER = ["web_build_and_deploy", "native_csv_npm", "mcp_smoke_run", "license_and_docs_fix", "byo_erp_tally_sap", "cloud_erp_qbo_xero_zoho", "retention_audit",
               "tacle_formula_discovery", "ortools_reconciliation", "formualizer_spreadsheet", "tieout_multi_match", "splink_matching", "reconkit_native",
               "pyxirr_financial", "ironcalc_spreadsheet_ui", "arelle_xbrl", "atomic_batch", "row_links", "full_native_port_pdf_ocr"]
GATE_FIRST = ["license_and_docs_fix", "mcp_smoke_run", "native_csv_npm", "atomic_batch", "row_links", "web_build_and_deploy",
              "tacle_formula_discovery", "ortools_reconciliation", "formualizer_spreadsheet", "tieout_multi_match", "splink_matching", "reconkit_native",
              "pyxirr_financial", "ironcalc_spreadsheet_ui", "arelle_xbrl", "full_native_port_pdf_ocr", "byo_erp_tally_sap", "cloud_erp_qbo_xero_zoho", "retention_audit"]
LIBS_FIRST = ["tacle_formula_discovery", "ortools_reconciliation", "formualizer_spreadsheet", "tieout_multi_match", "splink_matching", "reconkit_native",
              "pyxirr_financial", "ironcalc_spreadsheet_ui", "arelle_xbrl", "native_csv_npm", "license_and_docs_fix", "mcp_smoke_run", "web_build_and_deploy",
              "atomic_batch", "row_links", "full_native_port_pdf_ocr", "byo_erp_tally_sap", "cloud_erp_qbo_xero_zoho", "retention_audit"]


def tri_mean(t):
    return sum(t) / 3


def fit_mean(it):
    return sum(w * f for w, f in zip(WEIGHTS, it["fit"]))


def expected_value(name):
    it = ITEMS[name]
    base = tri_mean(it["v"]) * (0.4 + 0.6 * fit_mean(it)) + GATE_BONUS * it["gate"]
    return base * (1 - it["reg"]) * (1 - 0.7 * it["lic"])


def greedy_order(density, available_deps=ITEMS):
    done = set()
    order = []
    remaining = set(NAMES)
    while remaining:
        ready = [n for n in remaining if all(d in done for d in available_deps[n]["deps"])]
        if not ready:
            break
        best = max(ready, key=lambda n: density[n])
        order.append(best)
        done.add(best)
        remaining.discard(best)
    return order


def draw(rng):
    out = {}
    for name, it in ITEMS.items():
        h = rng.triangular(it["h"][0], it["h"][2], it["h"][1])
        v = rng.triangular(it["v"][0], it["v"][2], it["v"][1])
        fit = sum(w * min(1, max(0, f + rng.uniform(-.1, .1))) for w, f in zip(WEIGHTS, it["fit"]))
        value = v * (0.4 + 0.6 * fit) + GATE_BONUS * it["gate"]
        if rng.random() < it["lic"]:
            value *= 0.3
        failed = rng.random() < it["reg"]
        out[name] = (h, value, failed)
    return out


def run(order, d):
    t = 0.0
    done = set()
    events = []
    for name in order:
        if any(x not in done for x in ITEMS[name]["deps"]):
            continue
        h, value, failed = d[name]
        t += h
        if failed:
            events.append((t, -FAIL_PENALTY))
        else:
            done.add(name)
            events.append((t, value))
    return {k: sum(v for tt, v in events if tt <= hz) for k, hz in HORIZONS.items()}


def pct(xs, p):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(p * len(xs)))]


def ranks(xs):
    order = sorted(range(len(xs)), key=lambda i: xs[i])
    r = [0] * len(xs)
    for pos, i in enumerate(order):
        r[i] = pos
    return r


def corr(a, b):
    n = len(a)
    ma, mb = sum(a) / n, sum(b) / n
    cov = sum((x - ma) * (y - mb) for x, y in zip(a, b))
    va = sum((x - ma) ** 2 for x in a)
    vb = sum((y - mb) ** 2 for y in b)
    return cov / ((va * vb) ** 0.5) if va and vb else 0.0


def main():
    rng = random.Random(SEED)
    mean_density = {n: expected_value(n) / tri_mean(ITEMS[n]["h"]) for n in NAMES}
    value_density = greedy_order(mean_density)
    hybrid = [n for n in GATE_FIRST[:3]] + [n for n in value_density if n not in GATE_FIRST[:3]]
    hybrid = [n for n in hybrid if all(d in hybrid[:hybrid.index(n)] for d in ITEMS[n]["deps"])] or hybrid
    strategies = {
        "brief_order": BRIEF_ORDER,
        "gate_first": GATE_FIRST,
        "libs_first": LIBS_FIRST,
        "value_density": value_density,
        "hybrid_gate_then_density": hybrid,
    }
    results = {s: {k: [] for k in HORIZONS} for s in strategies}
    oracle = {k: [] for k in HORIZONS}
    top8 = {n: 0 for n in NAMES}
    hs = {n: [] for n in NAMES}
    vs = {n: [] for n in NAMES}
    for _ in range(RUNS):
        d = draw(rng)
        for s, order in strategies.items():
            r = run(order, d)
            for k in HORIZONS:
                results[s][k].append(r[k])
        dens = {n: (0 if d[n][2] else d[n][1]) / d[n][0] for n in NAMES}
        ro = run(greedy_order(dens), d)
        for k in HORIZONS:
            oracle[k].append(ro[k])
        for n in sorted(NAMES, key=lambda x: -dens[x])[:8]:
            top8[n] += 1
        for n in NAMES:
            hs[n].append(d[n][0])
            vs[n].append(d[n][1])
    summary = {}
    for s in strategies:
        summary[s] = {}
        for k in HORIZONS:
            xs = results[s][k]
            wins = sum(1 for i in range(RUNS) if all(results[s][k][i] >= results[o][k][i] for o in strategies))
            summary[s][k] = dict(mean=round(sum(xs) / RUNS, 1), p10=round(pct(xs, .1), 1), p50=round(pct(xs, .5), 1), p90=round(pct(xs, .9), 1), win_pct=round(100 * wins / RUNS, 1))
    oracle_mean = {k: round(sum(oracle[k]) / RUNS, 1) for k in HORIZONS}
    best = max(strategies, key=lambda s: summary[s]["week"]["mean"])
    drivers = []
    for n in NAMES:
        drivers.append((n, "hours", round(corr(ranks(hs[n]), ranks(results[best]["week"])), 3)))
        drivers.append((n, "value", round(corr(ranks(vs[n]), ranks(results[best]["week"])), 3)))
    drivers.sort(key=lambda x: -abs(x[2]))
    plan = []
    cum = 0.0
    for n in value_density:
        cum += tri_mean(ITEMS[n]["h"])
        bucket = "now_3h_swarm" if cum <= HORIZONS["now_3h_swarm"] else "week" if cum <= HORIZONS["week"] else "month" if cum <= HORIZONS["month"] else "later"
        plan.append(dict(item=n, expected_hours=round(tri_mean(ITEMS[n]["h"]), 1), cumulative_hours=round(cum, 1), expected_value=round(expected_value(n), 1),
                         density=round(mean_density[n], 2), top8_pct=round(100 * top8[n] / RUNS, 1), bucket=bucket, source=ITEMS[n]["src"]))
    out = dict(runs=RUNS, seed=SEED, horizons_lane_hours=HORIZONS, best_by_week_mean=best, strategies=summary, oracle_upper_bound_mean=oracle_mean,
               plan_value_density=plan, top_drivers_for_best=[dict(item=a, variable=b, rank_corr=c) for a, b, c in drivers[:10]],
               strategy_orders={s: o for s, o in strategies.items()})
    Path(__file__).with_name("results.json").write_text(json.dumps(out, indent=2), encoding="utf-8")
    print("best by week mean:", best)
    for s in strategies:
        print(s, {k: (summary[s][k]["mean"], summary[s][k]["win_pct"]) for k in HORIZONS})
    print("oracle", oracle_mean)
    for p in plan:
        print(p["bucket"], p["item"], p["expected_hours"], p["expected_value"], p["top8_pct"])
    for a, b, c in drivers[:8]:
        print("driver", a, b, c)


main()
