---
name: finance-returns-and-loans
description: Use when checking investment returns (XIRR, XNPV) from dated cash flows, verifying an EMI schedule or loan statement row by row, or comparing financing proposals with different payment schedules.
---

# Finance returns and loans

## When to use

Use this skill when an Open Books workspace must independently recalculate a return or a loan figure: an annualized return from deposits and withdrawals, a discounted cash flow, an EMI schedule, the interest charged per period, the outstanding principal, or the present value of competing financing offers.

The output is recalculated figures, discrepancy lists and comparison tables, each labelled as calculated and not yet released. The Open Books verification engine alone releases or refuses records.

Do not use this skill to discover formulas in an unknown table (use `finance-formula-discovery`) or to model scenario balances in a workbook (use `finance-spreadsheet-audit`).

Source of truth for every library fact: [`docs/FINANCIAL_WORKFLOW_LIBRARIES.md`](../../docs/FINANCIAL_WORKFLOW_LIBRARIES.md) in this repository. Priority key (from that doc, section 5): P0 is the first integration target, then P1, P2, P3.

## Libraries

| Library | Technology | What it does | Real-world workflow | CTA | Priority |
|---|---|---|---|---|---|
| [PyXIRR](https://github.com/Anexen/pyxirr) | Rust + Python | Calculates investment returns, discounted cash flows and loan payments. | An investor uploads a portfolio statement to independently calculate annualized returns using actual deposits and withdrawals. | **Check investment returns** | P2 (implementation complexity: Low) |
| [financial](https://docs.rs/financial/latest/financial/) | Rust | Implements Excel-style financial mathematics, including XIRR and XNPV. | A finance team compares equipment financing proposals with different payment schedules and interest assumptions. | **Compare financing options** | P2 (implementation complexity: Low) |

## Feature map

| Product feature | Libraries involved | What the user can accomplish | CTA |
|---|---|---|---|
| Loan verification | PyXIRR + custom rules | Check EMI schedules, interest charges and outstanding principal. | **Verify loan statement** |
| Investment analysis | PyXIRR + financial | Independently calculate portfolio returns and discounted cash flows. | **Calculate returns** |

The EMI formula, the interest-per-period rule and the rounding rule are custom rules. The reference doc names no library for them.

## Workflow: verify an investment return

1. Load the dated cash flows from the statement. State the sign convention (money in and money out) in the workspace before calculating. Keep the dates as dates.
2. Parse every amount as an exact decimal. Compute the sum of inflows, the sum of outflows and the net in exact decimals.
3. Compute XIRR with PyXIRR and again with financial. If the two results differ by more than the tolerance set for the workspace, report a discrepancy. Do not average them.
4. Verify the returned rate. Recompute the net present value of the cash flows at that rate and report the residual with the tolerance used. A rate from a numeric solver is an approximation. The reference doc does not say whether either library computes internally in floating point, so the report must label the rate as approximate.
5. Output: the rate, both implementations' results, the residual, the tolerance, and any discrepancy. Pass it to the Open Books verification engine.

## Workflow: verify a loan or EMI schedule

1. Take the loan terms from the statement: principal, annual rate, tenor, EMI amount, first payment date, and every schedule row.
2. Recompute the EMI from principal, rate and tenor with the custom rules in the workspace. Take the rounding rule from the loan agreement. Do not assume one.
3. For each schedule row, recompute the interest charged for the period and the outstanding principal after the payment. Compare each with the statement and list every difference with its row number.
4. If the stated rate and the rate implied by the schedule disagree, compute the effective rate from the schedule's cash flows with PyXIRR and report the gap as a discrepancy.
5. Output: the recomputed EMI, the row-by-row differences, the effective rate check, and the tolerance. Pass it to the Open Books verification engine.

## Workflow: compare financing options

1. Put each proposal on the same date basis: the same start date and the same payment timing convention.
2. Choose one discount rate for all proposals and state it in the report.
3. Compute the present value of each proposal's payments with XNPV from financial. Rank the proposals by that value and show each one's payments, total interest and final payment date.
4. Report the ranking as calculated. Do not recommend a proposal unless the user asks for one.

## Guardrails

- The Open Books verification engine alone releases or refuses records. Recalculated figures are evidence until the engine accepts them.
- Exact decimal arithmetic for every amount, sum, difference and residual. Solver rates are labelled approximate, with the tolerance printed beside them.
- Never guess a rate, a rounding rule, a sign convention or a date. Missing or conflicting inputs are reported as ambiguous.
- No financial data sent to external services. Run the calculations inside the workspace.
- License: not verified for PyXIRR or financial. State "license not verified" for each and do not assert a license. Review each library's license and its compatibility with Apache-2.0 before adding it as a dependency.
- P2 libraries come after the P0 and P1 skills are integrated. Start here only when the returns and loans features are scheduled.
- Do not invent library API calls or code. Read the upstream documentation linked from the reference doc before integration. The reference doc contains no API details.
