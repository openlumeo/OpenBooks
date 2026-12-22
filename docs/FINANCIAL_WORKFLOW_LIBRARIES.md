# Financial intelligence libraries for Open Books

Ten libraries covering financial calculation, pattern recognition, reconciliation and verification. Each CTA is a candidate user-facing feature. These are proposed integrations: the Open Books verification engine keeps control over releasing or refusing financial records, and no library below is a dependency until its license and fit are reviewed.

## 1. Financial formulas and calculations

| Library | Technology | What it does | Real-world financial workflow | Short CTA |
|---|---|---|---|---|
| [Formualizer](https://github.com/PSU3D0/formualizer) | Rust + Python | Evaluates 400+ Excel-compatible functions and cross-sheet formulas. | A CA uploads a financial workbook to recalculate totals, identify discrepancies and check formula dependencies before closing the books. | **Verify my spreadsheet** |
| [IronCalc](https://github.com/ironcalc/IronCalc) | Rust + Python | Provides an embeddable spreadsheet and calculation engine. | A CFO adjusts payment schedules, operating expenses and revenue assumptions to understand future cash availability. | **Simulate cash flow** |
| [PyXIRR](https://github.com/Anexen/pyxirr) | Rust + Python | Calculates investment returns, discounted cash flows and loan payments. | An investor uploads a portfolio statement to independently calculate annualized returns using actual deposits and withdrawals. | **Check investment returns** |
| [financial](https://docs.rs/financial/latest/financial/) | Rust | Implements Excel-style financial mathematics, including XIRR and XNPV. | A finance team compares equipment financing proposals with different payment schedules and interest assumptions. | **Compare financing options** |
| [Arelle](https://github.com/Arelle/Arelle) | Python | Validates XBRL financial reports against taxonomies and declared calculation relationships. | A statutory reporting team identifies inconsistent financial figures and tagging errors before submitting a regulatory filing. | **Validate financial filings** |

## 2. Pattern recognition and financial intelligence

| Library | Technology | What it does | Real-world financial workflow | Short CTA |
|---|---|---|---|---|
| [TaCLe](https://github.com/ML-KULeuven/tacle) | Python | Automatically discovers mathematical relationships and constraints within tabular data. | An accountant uploads an unfamiliar payment gateway report. The engine discovers relationships between columns that can help identify gross amounts, deductions and net settlements. | **Discover financial formulas** |
| [Splink](https://github.com/moj-analytical-services/splink) | Python | Uses probabilistic matching to identify related records across inconsistent datasets. | A company identifies duplicate suppliers, inconsistent vendor names and potentially related transactions across bank statements and accounting exports. | **Find matching records** |

## 3. Financial reconciliation and constraint solving

| Library | Technology | What it does | Real-world financial workflow | Short CTA |
|---|---|---|---|---|
| [Tieout](https://pypi.org/project/tieout/) | Python | Supports one-to-one, one-to-many and many-to-one financial reconciliation with explainable exceptions. | An e-commerce business matches hundreds of Razorpay or Stripe settlement records against consolidated bank deposits. | **Reconcile my payouts** |
| [recon-kit](https://docs.rs/recon-kit/latest/recon_kit/) | Rust | Matches bank transactions against ledger entries using amounts, references and date windows. | An accountant performs daily bank reconciliation and identifies unmatched payments, missing entries and ambiguous transactions. | **Match bank transactions** |
| [Google OR-Tools](https://developers.google.com/optimization/cp/cp_solver/) | Python + C++ | Solves mathematical constraints, transaction combinations and allocation problems. | A customer makes a single ₹2,50,000 payment against several outstanding invoices. The engine identifies possible invoice combinations and checks whether the allocation is unique. | **Match payments to invoices** |

## 4. How these translate into Open Books features

| Product feature | Libraries involved | What the user can accomplish | CTA |
|---|---|---|---|
| **Bank reconciliation** | recon-kit + Open Books | Compare bank statements against accounting ledgers. | **Reconcile accounts** |
| **Settlement verification** | Tieout + TaCLe | Check gateway payouts, processing fees, taxes and deductions. | **Verify settlements** |
| **Automatic formula discovery** | TaCLe + RoleNet | Discover how financial columns relate even when formulas are missing. | **Discover formulas** |
| **Invoice reconciliation** | OR-Tools + Splink | Match incoming payments against multiple outstanding invoices. | **Match invoices** |
| **Spreadsheet auditing** | Formualizer + IronCalc | Recalculate formulas and identify inconsistent financial totals. | **Audit workbook** |
| **Duplicate detection** | Splink + financial rules | Identify potential duplicate invoices, vendors and payment records. | **Find duplicates** |
| **Loan verification** | PyXIRR + custom rules | Check EMI schedules, interest charges and outstanding principal. | **Verify loan statement** |
| **Investment analysis** | PyXIRR + financial | Independently calculate portfolio returns and discounted cash flows. | **Calculate returns** |
| **Financial statement validation** | Arelle + Open Books | Check declared financial relationships and reporting consistency. | **Validate statements** |
| **OCR ambiguity resolution** | RoleNet + OR-Tools | Use financial constraints to evaluate uncertain extracted amounts. | **Resolve discrepancies** |
| **Cross-document verification** | Tieout + Splink + OR-Tools | Compare invoices, settlements, bank deposits and ledger entries. | **Cross-check documents** |
| **Cash flow forecasting** | IronCalc + Formualizer | Model future cash balances under different financial scenarios. | **Forecast cash flow** |

## 5. Recommended implementation priority

| Priority | Library | Strategic value | Implementation complexity |
|---|---|---|---|
| **P0** | TaCLe | Automatic financial relationship discovery | High |
| **P0** | OR-Tools | Advanced reconciliation and constraint solving | Medium–High |
| **P0** | Formualizer | Universal spreadsheet calculation layer | Medium |
| **P1** | Tieout | Multi-transaction reconciliation | Medium |
| **P1** | Splink | Intelligent record matching | Medium |
| **P1** | recon-kit | Native Rust reconciliation | Low–Medium |
| **P2** | PyXIRR | Investment and lending workflows | Low |
| **P2** | financial | Native financial calculations | Low |
| **P2** | IronCalc | Interactive spreadsheet experience | Medium |
| **P3** | Arelle | Regulatory financial reporting | High |

Explore TaCLe + OR-Tools + Formualizer + the existing RoleNet first. Together they enable four capabilities:

- **Discover** mathematical relationships in unfamiliar financial documents.
- **Understand** the financial meaning of individual columns.
- **Calculate** expected values using financial formulas.
- **Verify** extracted records against independent financial evidence.
