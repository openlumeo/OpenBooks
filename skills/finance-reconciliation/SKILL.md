---
name: finance-reconciliation
description: Use when matching bank statements, gateway settlements, invoices, payments or ledger entries against each other, finding duplicates, resolving ambiguous OCR amounts, or cross-checking documents for the same transaction.
---

# Finance reconciliation

## When to use

Use this skill when an Open Books workspace must compare two or more financial record sets and explain every match, non-match and ambiguity. Typical cases: daily bank reconciliation against the ledger, gateway settlements against bank deposits, one payment against several open invoices, duplicate suppliers or payment records, and a transaction that appears in an invoice, a settlement, a deposit and a ledger entry.

The output is a list of matches, exceptions and ambiguities, each with evidence. This skill does not release a reconciled record. The Open Books verification engine alone releases or refuses records.

Do not use this skill to discover the formulas inside an unknown table (use `finance-formula-discovery`) or to audit a workbook (use `finance-spreadsheet-audit`).

Source of truth for every library fact: [`docs/FINANCIAL_WORKFLOW_LIBRARIES.md`](../../docs/FINANCIAL_WORKFLOW_LIBRARIES.md) in this repository. Priority key (from that doc, section 5): P0 is the first integration target, then P1, P2, P3.

## Libraries

| Library | Technology | What it does | Real-world workflow | CTA | Priority |
|---|---|---|---|---|---|
| [Google OR-Tools](https://developers.google.com/optimization/cp/cp_solver/) | Python + C++ | Solves mathematical constraints, transaction combinations and allocation problems. | A customer makes a single ₹2,50,000 payment against several outstanding invoices. The engine identifies possible invoice combinations and checks whether the allocation is unique. | **Match payments to invoices** | P0 (implementation complexity: Medium–High) |
| [Tieout](https://pypi.org/project/tieout/) | Python | Supports one-to-one, one-to-many and many-to-one financial reconciliation with explainable exceptions. | An e-commerce business matches hundreds of Razorpay or Stripe settlement records against consolidated bank deposits. | **Reconcile my payouts** | P1 (implementation complexity: Medium) |
| [recon-kit](https://docs.rs/recon-kit/latest/recon_kit/) | Rust | Matches bank transactions against ledger entries using amounts, references and date windows. | An accountant performs daily bank reconciliation and identifies unmatched payments, missing entries and ambiguous transactions. | **Match bank transactions** | P1 (implementation complexity: Low–Medium) |
| [Splink](https://github.com/moj-analytical-services/splink) | Python | Uses probabilistic matching to identify related records across inconsistent datasets. | A company identifies duplicate suppliers, inconsistent vendor names and potentially related transactions across bank statements and accounting exports. | **Find matching records** | P1 (implementation complexity: Medium) |

RoleNet appears in this skill only for OCR ambiguity resolution. The reference doc names it without a link, technology or priority.

## Feature map

| Product feature | Libraries | CTA |
|---|---|---|
| Bank reconciliation | recon-kit + Open Books | **Reconcile accounts** |
| Settlement verification | Tieout + TaCLe | **Verify settlements** |
| Invoice reconciliation | OR-Tools + Splink | **Match invoices** |
| Duplicate detection | Splink + financial rules | **Find duplicates** |
| OCR ambiguity resolution | RoleNet + OR-Tools | **Resolve discrepancies** |
| Cross-document verification | Tieout + Splink + OR-Tools | **Cross-check documents** |

## Workflow

1. Name both sides and the match rules before matching. Examples: bank statement against ledger, gateway settlements against bank deposits, invoices and payments against the ledger. Write the match keys (amount, reference, date window) into the workspace.
2. Normalize both sides. Parse amounts as exact decimals, dates as dates, references as trimmed text. Keep the raw values beside the parsed ones. Rows that fail to parse become exceptions.
3. Exact pass. Use recon-kit for bank against ledger, and Tieout for settlements against deposits, to find one-to-one, one-to-many and many-to-one matches on amount, reference and date window. For each match, record which keys agreed.
4. Reason every exception. Each unmatched row gets one reason code: no counterpart, counterpart already matched, several counterparts, or amount difference. Keep the counterpart candidates with their keys.
5. Multi-invoice allocation. When one payment may cover several open invoices, use OR-Tools to enumerate the invoice combinations whose exact sum equals the payment. Exactly one combination: propose it, with the check that showed uniqueness. More than one: report every combination as ambiguous. None: report the residual.
6. Duplicate and related-record search. Use Splink on vendor names, references and amounts to propose candidate pairs with match scores. Scores are candidates, not decisions. Pairs below the threshold set for the workspace are dropped; pairs above it are still listed for review, and pairs that compete for the same record are ambiguous.
7. OCR ambiguity. When an extracted amount has several readings, test each reading against the constraints it must satisfy: invoice total, payment total, deposit amount. Accept a reading only when it is the sole reading that satisfies every constraint. Otherwise report every reading and the constraint each one breaks. Use RoleNet to decide which column the amount belongs to.
8. Cross-document check. For one transaction, compare the invoice, the settlement, the bank deposit and the ledger entry. Report each difference in exact decimal units, with the document it came from.
9. Output: matched set, exceptions with reason codes, ambiguities with every candidate and its evidence, and cross-document differences. Pass the output to the Open Books verification engine. Reconciled status is set only after the engine releases the records.

## Guardrails

- The Open Books verification engine alone releases or refuses records. Matches, scores and solver results are evidence for that decision.
- Exact decimal arithmetic only. Never floats, for amounts, sums, differences or tolerances.
- Never guess a match. Unknown or ambiguous matches are reported as ambiguous with the evidence. A Splink score or an OR-Tools solution is never treated as a confirmed match.
- No financial data sent to external services. Run matching inside the workspace, not on a hosted endpoint.
- License: not verified for Tieout, recon-kit, OR-Tools or Splink. State "license not verified" for each and do not assert a license. Review each library's license and its compatibility with Apache-2.0 before adding it as a dependency.
- P0 first. OR-Tools is the P0 target in this skill; Tieout, recon-kit and Splink follow as P1.
- Do not invent library API calls or code. Read the upstream documentation linked from the reference doc before integration. The reference doc contains no API details.
