---
name: finance-filing-validation
description: Use when an XBRL financial report must be validated against its taxonomy and declared calculation relationships before submission, to find tagging errors and internally inconsistent figures.
---

# Finance filing validation

## When to use

Use this skill when an Open Books workspace holds an XBRL financial report and must check it against the taxonomy it declares and against the calculation relationships the taxonomy declares. Typical case: a statutory reporting team checking inconsistent figures and tagging errors before a regulatory filing.

The output is a validation report of messages, each tied to a fact or concept, plus a list of inconsistencies with their exact differences. This skill does not correct tags or figures, and it does not establish that a regulator will accept the filing. The Open Books verification engine alone releases or refuses records.

Do not use this skill for reconciling bank or ledger records (use `finance-reconciliation`) or for workbook checks (use `finance-spreadsheet-audit`).

Source of truth for every library fact: [`docs/FINANCIAL_WORKFLOW_LIBRARIES.md`](../../docs/FINANCIAL_WORKFLOW_LIBRARIES.md) in this repository. Priority key (from that doc, section 5): P0 is the first integration target, then P1, P2, P3. This skill is P3.

## Libraries

| Library | Technology | What it does | Real-world workflow | CTA | Priority |
|---|---|---|---|---|---|
| [Arelle](https://github.com/Arelle/Arelle) | Python | Validates XBRL financial reports against taxonomies and declared calculation relationships. | A statutory reporting team identifies inconsistent financial figures and tagging errors before submitting a regulatory filing. | **Validate financial filings** | P3 (implementation complexity: High) |

## Feature map

| Product feature | Libraries involved | What the user can accomplish | CTA |
|---|---|---|---|
| Financial statement validation | Arelle + Open Books | Check declared financial relationships and reporting consistency. | **Validate statements** |

## Workflow

1. Identify the filing's taxonomy entry point and version from the filing itself. Record both in the workspace. Do not guess a version.
2. Keep the filing and the taxonomy local. Run validation inside the workspace. Do not send filing contents to a remote validation service.
3. Run the XBRL validation with Arelle. Collect every message with its severity, the rule or relationship it refers to, and the fact or concept involved.
4. Sort the messages into two groups. Tagging errors: a fact attached to the wrong concept, context or unit. Calculation inconsistencies: a declared total that does not equal the sum of its declared components.
5. For each calculation inconsistency, record the declared value, the computed value, the difference in exact decimals, and the fact identifiers involved.
6. Do not correct tags or figures automatically. Report each finding to the preparer with its evidence.
7. Output: the validation messages grouped as above, the inconsistency table, and the taxonomy and version used. Pass it to the Open Books verification engine. The engine alone decides whether the statement is released.

## Guardrails

- The Open Books verification engine alone releases or refuses records. A clean Arelle run is evidence for that decision, not a release.
- Validation covers only the rules and relationships of the taxonomy in use. Do not state that a filing passes any regulator's acceptance rules.
- Exact decimal arithmetic for every declared value, computed value and difference. Never floats.
- Never guess a taxonomy version, a concept or a context. Unknown items are reported as unresolved.
- No financial data sent to external services. Keep the filing contents inside the workspace.
- License: not verified for Arelle. State "license not verified" and do not assert a license. Review Arelle's license and its compatibility with Apache-2.0 before adding it as a dependency.
- P3 is the last integration target. Do not start this skill's integration until the P0 and P1 skills are in place.
- Do not invent library API calls or code. Read the upstream documentation linked from the reference doc before integration. The reference doc contains no API details.
