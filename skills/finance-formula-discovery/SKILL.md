---
name: finance-formula-discovery
description: Use when a financial table arrives without its formulas, such as a payment gateway report, and the workflow must find how its columns relate (gross, deductions, net settlement) and what each column means.
---

# Finance formula discovery

## When to use

Use this skill when an Open Books workspace receives a financial table whose formulas or column meanings are unknown: a payment gateway settlement report, a vendor statement, or an export with no column documentation. The output is a set of proposed formulas and column roles, each with its evidence. This skill does not decide that any record is correct. The Open Books verification engine alone releases or refuses records.

Do not use this skill to match two datasets against each other (use `finance-reconciliation`), or to audit formulas already sitting in a workbook (use `finance-spreadsheet-audit`).

Source of truth for every library fact: [`docs/FINANCIAL_WORKFLOW_LIBRARIES.md`](../../docs/FINANCIAL_WORKFLOW_LIBRARIES.md) in this repository. Priority key (from that doc, section 5): P0 is the first integration target, then P1, P2, P3.

## Libraries

| Library | Technology | What it does | Real-world workflow | CTA | Priority |
|---|---|---|---|---|---|
| [TaCLe](https://github.com/ML-KULeuven/tacle) | Python | Automatically discovers mathematical relationships and constraints within tabular data. | An accountant uploads an unfamiliar payment gateway report. The engine discovers relationships between columns that can help identify gross amounts, deductions and net settlements. | **Discover financial formulas** | P0 (implementation complexity: High) |
| RoleNet (existing) | Not stated in the reference doc | The reference doc names RoleNet as the existing component for understanding the financial meaning of individual columns. It gives no link, technology or priority for it. | Paired with TaCLe for automatic formula discovery: discovers how financial columns relate even when formulas are missing. | **Discover formulas** | Not ranked in the reference doc |

## When to call which library

- TaCLe proposes candidate relationships between numeric columns.
- RoleNet proposes what each column means. Its output is an input to the proposal, not a fact.
- Neither library is a dependency yet. Both need the license review in Guardrails before integration.

## Workflow

1. Register the input. Record the file name, the row count and the date range in the workspace. Keep the original file unchanged.
2. Parse every numeric-looking value as an exact decimal. Keep the raw text next to the parsed value. Any value that does not parse goes to the exception list with its row number. Never convert an amount to a binary float.
3. Profile each column: inferred type, null count, distinct count, sign pattern (all positive, mixed sign, parenthesised negatives). Keep text and date columns out of the numeric search.
4. Run TaCLe over the numeric columns. For each candidate relationship, record the formula in column names, the number of rows where it holds, and the row numbers where it fails. Drop a candidate that cannot be tested row by row.
5. Run RoleNet over the headers and the column profiles. For each column, record the proposed role (for example gross amount, deduction, net settlement, reference, date). If RoleNet gives no role, or two plausible roles, mark the column ambiguous and list both roles.
6. Cross-check roles against formulas. A role assignment counts as supported only when the candidate formula that uses it holds on the stated rows and agrees with the role. Keep every failing row in the exception list.
7. Write a proposal bundle: candidate formulas, column roles, support counts, failing rows, and ambiguities. Mark every item as proposed. Do not write derived values into the ledger.
8. Pass the bundle to the Open Books verification engine. It alone decides what is released or refused. Send settlement checks to `finance-reconciliation`.

## Guardrails

- The Open Books verification engine alone releases or refuses records. A discovered formula is a proposal until the engine accepts it.
- Exact decimal arithmetic only. Never floats, for parsing, sums, differences or tolerance checks.
- Never guess. A column with two plausible roles, or a formula that fails on some rows without a clear cause, is reported as ambiguous with the evidence: column names, row numbers, and counts.
- No financial data sent to external services. Do not upload rows to a hosted endpoint to run discovery.
- License: not verified for TaCLe or RoleNet. State "license not verified" and do not assert a license. Review each library's license and its compatibility with Apache-2.0 before adding it as a dependency.
- P0 first. TaCLe is the first integration target for this skill.
- Do not invent library API calls or code. Read the upstream documentation linked from the reference doc before integration. The reference doc contains no API details.
