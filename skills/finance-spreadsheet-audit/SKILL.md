---
name: finance-spreadsheet-audit
description: Use when a financial workbook must be recalculated and checked for inconsistent totals, broken cross-sheet references and undocumented hardcoded values, or when a cash flow forecast must be modelled under explicit scenarios.
---

# Finance spreadsheet audit

## When to use

Use this skill when an Open Books workspace receives a financial workbook and must confirm its numbers: recalculate every formula, compare the results with the stored values, trace the dependencies behind each total, and flag totals that disagree with what they claim to sum. The same engines also model future cash balances under named scenarios.

The output is an audit report and, for forecasts, labelled scenario estimates. This skill does not release a workbook's figures as verified. The Open Books verification engine alone releases or refuses records.

Do not use this skill to find the formulas inside an unknown table with no formulas (use `finance-formula-discovery`) or to match records across datasets (use `finance-reconciliation`).

Source of truth for every library fact: [`docs/FINANCIAL_WORKFLOW_LIBRARIES.md`](../../docs/FINANCIAL_WORKFLOW_LIBRARIES.md) in this repository. Priority key (from that doc, section 5): P0 is the first integration target, then P1, P2, P3.

## Libraries

| Library | Technology | What it does | Real-world workflow | CTA | Priority |
|---|---|---|---|---|---|
| [Formualizer](https://github.com/PSU3D0/formualizer) | Rust + Python | Evaluates 400+ Excel-compatible functions and cross-sheet formulas. | A CA uploads a financial workbook to recalculate totals, identify discrepancies and check formula dependencies before closing the books. | **Verify my spreadsheet** | P0 (implementation complexity: Medium) |
| [IronCalc](https://github.com/ironcalc/IronCalc) | Rust + Python | Provides an embeddable spreadsheet and calculation engine. | A CFO adjusts payment schedules, operating expenses and revenue assumptions to understand future cash availability. | **Simulate cash flow** | P2 (implementation complexity: Medium) |

## Feature map

| Product feature | Libraries | What the user can accomplish | CTA |
|---|---|---|---|
| Spreadsheet auditing | Formualizer + IronCalc | Recalculate formulas and identify inconsistent financial totals. | **Audit workbook** |
| Cash flow forecasting | IronCalc + Formualizer | Model future cash balances under different financial scenarios. | **Forecast cash flow** |

## Workflow: audit a workbook

1. Register the workbook. Store an unchanged copy in the workspace and record the file name and the sheet names.
2. Inventory. For each sheet, list the used range and the formula cells. Flag a hardcoded number sitting inside a block where the neighbouring cells hold formulas.
3. Recalculate with Formualizer. Compare each recalculated value with the value stored in the file. Every difference becomes a discrepancy row: sheet, cell reference, stored value, recalculated value, difference. Compare as exact decimals where both values are exact. Stored values may come from a file format that holds binary floats; in that case use a stated tolerance and print the tolerance in the report.
4. Trace dependencies. For each total, list the input cells and sheets it depends on, using the formula dependency checks in Formualizer. The reference doc does not describe that API, so take the call details from the upstream documentation.
5. Test each total against its claimed inputs. A total whose recalculated value disagrees with the sum of the cells it claims to add is flagged, even when the workbook's own formula produced that value.
6. Flag cross-sheet references that point to empty, shifted or deleted ranges.
7. Output: the discrepancy list, the dependency map for each total, and the cells that could not be checked. Pass the output to the Open Books verification engine. The engine alone decides whether the figures are released.

## Workflow: forecast cash flow

1. Put every assumption in its own input cell or table, with its source and its owner. An assumption with no source is listed as unsourced, not used silently.
2. Define each scenario as a named set of inputs. Scenario names come from the user. Keep the base case in its own set so the others can be compared against it.
3. Calculate with IronCalc and Formualizer. For each period, closing cash equals opening cash plus inflows minus outflows, in exact decimals.
4. Report each scenario's closing balance per period and its lowest balance. Flag any scenario whose balance goes negative.
5. Label every output "forecast, not verified". Forecasts are never presented as ledger facts.

## Guardrails

- The Open Books verification engine alone releases or refuses records. An audit result is evidence, and a forecast is an estimate.
- Exact decimal arithmetic only. Never floats for amounts, sums, differences or scenario balances. Where a stored value forces a tolerance, state the tolerance.
- Never guess a cell's meaning. A hardcoded value or a broken reference is reported with its location and left unresolved.
- No financial data sent to external services. Recalculate inside the workspace only.
- License: not verified for Formualizer or IronCalc. State "license not verified" for each and do not assert a license. Review each library's license and its compatibility with Apache-2.0 before adding it as a dependency.
- P0 first. Formualizer is the P0 target in this skill; IronCalc is P2 and comes after the audit path works.
- Do not invent library API calls or code. Read the upstream documentation linked from the reference doc before integration. The reference doc contains no API details.
