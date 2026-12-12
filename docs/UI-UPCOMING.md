# Open Books UI roadmap for search and AI discovery

Updated 12 December 2026 · Proposed work · Primary audience: CA firms preparing client books for month-end close.

## Where to start

The [balance calculator](../web/app/(marketing)/bank-statement-calculator/page.tsx) is on the feature branch. It checks four totals in the browser. Confirm it is live and measurable before using it as a baseline. A matching balance alone cannot establish that every entry agrees with the ledger.

**Next build:** a PDF-to-Excel workflow for supported statements. Start with one synthetic statement that a reviewer can trace from PDF to workbook. That same fixture can support the reconciliation tool, import guides and benchmark.

The priority order below is a product hypothesis. Search demand, AI citations and lead quality have not yet been measured. Reorder the backlog using real queries, task completions and feedback from firms.

| Priority | Proposed destination | Visitor's goal | Evidence of success |
| --- | --- | --- | --- |
| 1 | `/tools/pdf-bank-statement-to-excel` | Get editable, checked rows | Verified workbook downloaded |
| 2 | `/tools/bank-reconciliation` | Find entries needing review | Exception report reviewed |
| 3 | `/benchmarks/bank-statement-ocr` | Evaluate scan accuracy | Benchmark reproduced or sample inspected |
| 4 | `/guides/import-to-tally` and `/guides/import-to-zoho-books` | Move reviewed rows into accounting software | Sample import completed |
| 5 | `/guides/bank-statements/{bank}` | Understand a specific export | Supported sample processed |
| 6 | `/research/statement-extraction-errors` | Understand why extraction fails | Method cited or dataset downloaded |
| 7 | `/customers/{firm}` | Evaluate fit for a practice | Qualified inquiry or sample run |

All paths are proposals. Add links and sitemap entries only when a destination works. Keep the existing `/benchmark` agent leaderboard distinct from OCR accuracy.

## 1. PDF bank statement to Excel

**Why it matters.** A junior accountant may spend the first part of a review copying a statement into a workbook. A downloadable example lets the accountant judge the column layout and lets a partner check the provenance of a number before sharing client data.

**Experience.** Start with “Try a sample PDF” and a separate file chooser. Explain supported layouts, limits and where processing occurs before upload. Show the source page beside the extracted rows on desktop. On mobile switch between source and rows without losing the selected transaction. Display the opening balance, credits, debits and closing balance above the export action.

**Ready when**

- [ ] Confirm that the engine supports the example and implement a real XLSX writer if needed. Preserve dates, signed amounts, currency and source references. Store untrusted descriptions as text so spreadsheet formulas cannot run.
- [ ] Reopen the exported workbook and compare every amount and the closing balance with the fixture. Handle precision limits explicitly.
- [ ] A mismatched, encrypted or unsupported document has a clear explanation and recovery step. A refused run cannot download a verified workbook.
- [ ] Link to the [PDF and OCR guide](../web/content/docs/pdf-and-ocr.mdx) and the balance calculator. Track sample completion separately from actual exports.

## 2. Bank statement reconciliation

**Why it matters.** A statement can balance even when two incorrect entries cancel out. Reviewers need to see which bank entries and ledger rows disagree before they sign off.

**Experience.** Start with a synthetic statement and ledger containing a duplicate, a bank fee and a timing difference. Let the reviewer map date, reference, debit and credit columns. Show matched, bank-only, ledger-only and ambiguous rows with totals and an explanation for each proposed match.

**Ready when**

- [ ] Start with one account, currency and period. Reject incompatible inputs explicitly. Keep matching rules visible and require confirmation for ambiguous pairs.
- [ ] Each row participates in at most one confirmed match. Cover repeated amounts, reversals, missing references and offsetting errors.
- [ ] Export an exception report with both source references and decisions. Never post entries automatically. Link from the calculator’s explanation of full reconciliation.

## 3. Reproducible statement OCR benchmark

**Why it matters.** A firm needs to know whether a scanned debit, date or balance survives extraction. A single accuracy percentage hides the difference between a safe refusal and an incorrect release.

**Experience.** Lead with the test population and engine version. Show a scan, expected row and actual output together. Break results down by native PDF, clean scan and degraded scan. Offer accessible tables plus downloadable inputs, labels, results and a reproduction command.

**Ready when**

- [ ] Use synthetic or redistribution-approved documents with independently checked labels. Separate evaluation fixtures from training data. Publish sample counts, exclusions and file hashes.
- [ ] Define exact amount and date accuracy, refusal rate and incorrect releases with explicit denominators. Show both counts and percentages, including failures.
- [ ] Reproduce the published table from a clean run. Date each release and retain earlier results. Publish comparisons only under equivalent conditions.

## 4. Tally and Zoho Books import guides

**Why it matters.** A verified file still leaves work if staff must reformat columns for each client. A tested mapping makes the next step predictable and reveals whether a dedicated integration is justified.

**Experience.** Give each product its own guide after verifying its current import workflow. Show a downloadable sample, a source-to-destination field map, the import preview and the expected final totals. Include a recovery path for incorrect date formats, reversed signs and duplicate imports.

**Ready when**

- [ ] Record the tested product edition, region, version or test date and official documentation. Confirm the supported file format before promising compatibility.
- [ ] Import into a disposable company, compare row counts and balances, then document how to undo or safely retry. Never imply direct synchronization from a manual import.
- [ ] Link each verified guide from the workbook result. Measure template downloads and voluntary completion feedback separately.

## 5. Bank-specific statement guides

**Why it matters.** Two exports from the same bank can differ in date order, debit notation or running balance columns. A concrete example helps visitors determine whether their specific layout is supported.

**Experience.** Choose the first bank from recurring support questions and search queries. Show how to recognize the tested layout, select the export, supply missing opening balances and interpret a refusal. Pair an annotated synthetic row with the resulting fields.

**Ready when**

- [ ] Verify each claimed variant with a fixture. List tested formats, known gaps and last verification date. Avoid implying a bank partnership.
- [ ] Publish a separate page only for materially different instructions. Consolidate identical workflows into the [bank statement guide](../web/content/docs/bank-statements.mdx).
- [ ] Include a working sample and a troubleshooting link. Keep client statements and account identifiers out of public examples.

## 6. Original research on extraction errors

**Why it matters.** Reviewers need examples of errors that survive a balance check. Reproducible findings give practitioners, journalists and answer engines a primary source they can inspect and cite.

**Experience.** Start with “Which statement errors can a balance check miss?” Compare a missing debit with two offsetting errors. Show the original rows, altered rows, arithmetic result and the additional check needed. Distinguish constructed examples from observed error rates.

**Ready when**

- [ ] Reuse the benchmark methodology. Publish the question, author, review date, sample selection, definitions, limitations and downloadable aggregate table.
- [ ] Give each finding a stable section link. Pair every chart with a text conclusion and data table. Keep the original study available when results change.
- [ ] Cite the work from relevant troubleshooting pages. Track independent references and corrections. Do not infer industry prevalence from synthetic data.

## 7. CA firm case studies

**Why it matters.** A partner deciding whether to adopt Open Books needs evidence about review time, exceptions and deployment constraints in a practice similar to theirs.

**Experience.** Recruit a willing pilot early. Record the existing workflow before rollout. Describe the firm’s document mix, review steps, exceptions requiring human judgment and measurable outcome. End with a relevant sample and a clear way to discuss deployment.

**Ready when**

- [ ] Obtain written approval for each quote, logo, screenshot and metric. Use synthetic examples in place of client records. Keep the page unpublished without approval.
- [ ] Compare equivalent periods and document mixes. Show sample size, time per statement and review effort including refused files. Explain confounding changes.
- [ ] Use the firm’s approved words. If the pilot has no measured improvement, describe the workflow and limitations without inventing a saving.

## Shared release checklist

- **Search and answers.** Use a unique title, description, canonical URL and one clear H1. Answer the main question in visible HTML before the interactive section. Use matching structured data, descriptive internal links and the same facts in machine-readable summaries.
- **Visual discovery.** Show original, legible examples with explicit dimensions, descriptive alt text and nearby captions. Include a page-specific share preview. Keep essential numbers in selectable text.
- **Mobile and keyboard.** Check 320px, 390px and desktop layouts. Preserve focus after errors and tab changes. Wrap button labels, avoid page-wide horizontal scrolling and respect reduced motion. Measure slow frames on representative phones against the 24 FPS target.
- **Privacy.** Keep uploaded documents, generated reports and private result URLs out of search and analytics. Record only coarse events such as sample started, sample completed, refusal category and guide opened. Never send amounts, filenames, raw rows or account details.
- **Verification.** Run `pnpm typecheck` and `pnpm seo:check` from `web/` with the local site running for the crawl. Check the deployed canonical, robots directives, sitemap, rendered answers, social image and primary action after release.

## How to decide what to build next

1. **Before release**, record a 28-day baseline for existing pages and capture common questions from firms. Mark new pages as having no history.
2. **After launch**, check indexing and the conversion path weekly. Compare equivalent 28-day windows for non-brand impressions, clicks, image search visits, completed tasks and qualified inquiries. Segment sample use from real workflows.
3. **Monthly**, repeat a small set of questions across search and answer engines. Record date, engine, cited URL and factual accuracy. Track mentions separately from linked citations. Treat this as a sample, not a ranking guarantee.
4. **Act on the bottleneck.** Investigate indexing before rewriting an invisible page. If impressions rise without clicks, revisit the title and intent. If visitors start but fail, fix the workflow before adding another page.

### References

- [Stripe’s reconciliation guide](https://stripe.com/resources/more/accounting-reconciliation-101) illustrates how to explain a financial workflow step by step.
- [Ahrefs free tools](https://ahrefs.com/free-seo-tools) shows how individual utilities can serve distinct questions.
- [Google’s AI search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) covers original content and supporting visuals.
