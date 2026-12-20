# Roadmap decision model (Monte Carlo)

10,000 runs, seed 20261220, `python -I simulate.py`; raw output in `results.json`. Hours are lane-hours; horizons are 15 (this 3-hour window with a 5-lane swarm), 100 (week) and 400 (month). Value is a 0-100 score scaled by fit to the four product principles (never guess 0.35, exact decimals 0.25, all-or-nothing 0.2, every figure links to page and row 0.2), plus 20 per Section 11 claim closed. Failed work costs its hours and 5 points.

Inputs marked evidence come from measurements in this repo (Section 11 run, crate coverage 2 of 11 layouts, web build). Everything else is an assumption written down in `simulate.py`; change a number and rerun. The model is single-lane sequential, so a plan's first item can exceed the 15-hour horizon (libraries-first scores 0 there for that reason).

## Strategy results (mean value, share of runs where it wins)

| Strategy | 3h swarm | Week | Month |
|---|---|---|---|
| value_density (best) | 156.0, 69.0% | 409.9, 98.8% | 652.1, 89.8% |
| hybrid gate then density | 142.7, 50.0% | 409.9, 98.8% | 652.1, 89.8% |
| gate_first | 142.2, 49.0% | 348.3, 1.1% | 611.9, 9.7% |
| brief_order | 64.4, 2.5% | 222.4, 0.1% | 331.4, 0.3% |
| libs_first | 0.0, 0.0% | 28.0, 0.0% | 310.8, 0.2% |
| oracle upper bound | 167.2 | 443.7 | 687.2 |

Value density reaches 93%, 92% and 95% of the oracle that knows every draw in advance. The brief's order and libraries-first lose because they start with items that cost 50 to 470 hours before closing any Section 11 claim.

## What to do, when, and what kind of task

| When | Item | Expected hours | Kind | Owner lane |
|---|---|---|---|---|
| Now (3h) | license and docs fix (claims 8, 9) | 2.7 | S, mechanical | Haiku builder |
| Now | MCP smoke run (claim 7) | 4.0 | S, needs npm install | Haiku builder |
| Now | web build and deploy | 6.3 | M, release | release owner; deploy needs principal approval |
| Now (running) | native CSV npm (crate, wrapper, CI) | 10.7 | M | Haiku builders A1-A3 |
| Week | atomic batch (claim 6) | 12.7 | M, changes product behavior | judgment first, then builder |
| Week | row links (claim 3) | 26.0 | L, strongest outcome driver | judgment first, then builder |
| Week | retention audit | 7.7 | S, read-only | Haiku scout |
| Week | PyXIRR and financial skills | 16.0 | M | Haiku builder |
| Month | recon-kit, Tieout, Formualizer, OR-Tools, Splink | 27 to 65 each | M to L | builders, one lane per library |
| Later | TaCLe, IronCalc, Arelle, ERP waves, full native port | 77 to 467 each | L | needs design and license review first |

## What the model says about the principles

- Closing the failed Section 11 claims comes first: they are cheap, and "never guess, exact decimals, all-or-nothing, every figure links to its row" are the claims the product is sold on. Claims 3 and 6 are the only items where the product itself, not its packaging, falls short of that philosophy.
- Reconciliation libraries that keep decimals exact and report ambiguity (recon-kit, Tieout, OR-Tools) fit the principles best and rank ahead of TaCLe, which has the highest effort and an unverified license.
- Every integration stays additive: the verification engine alone releases or refuses records, and no financial data leaves the machine.

## How to make it better (largest sensitivities)

1. Row links hours is the strongest driver (rank correlation -0.16 with week value). Split it by layout and do MT940 and CSV opening rows first.
2. Native CSV value (+0.11) depends on shipping it quickly. Keep scope CSV-only and the Python fallback.
3. Atomic batch hours (-0.10): write the refusal test before touching the writer.
4. Check TaCLe, Tieout and recon-kit licenses in one hour. The model assumes a 25% license-problem chance for TaCLe, and that assumption alone moves it from "later" to "month" if it comes back clean.
5. ERP waves rank late because their value and effort are unmeasured assumptions. Ten hours spent measuring one Tally voucher round trip would replace those priors with evidence.

## Limits

Priors other than the evidence-marked ones are mine, not measurements. Strategy wins describe this model, not the world. The parallelism of the swarm is folded into the horizon sizes rather than simulated per lane.
