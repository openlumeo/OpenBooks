# OpenBooks and LUMEO Office

## Integration design

The organization publishes three Apache-2.0 Office engines. The source repositories expose Python packages, local CLIs and MCP servers.

| Format | Source | Reviewed revision |
| --- | --- | --- |
| Word | [lumeo-docx](https://github.com/openlumeo/lumeo-docx) | `e0a248fc12bd53c826ed13778fb59a653b7d5877` |
| Excel | [lumeo-xlsx](https://github.com/openlumeo/lumeo-xlsx) | `8eeb7bf8d346ae9b5674b2f50c0063c81015001d` |
| PowerPoint | [lumeo-pptx](https://github.com/openlumeo/lumeo-pptx) | `043243516cb772a833475fbe11a85d2cd34ccb93` |

Use the existing OpenBooks export verification and source recheck before creating any Office file. Generate editable documents locally through the Office engines. Preserve exact monetary strings, the source hash, verification status and assertions. Write to a temporary file and publish only after the engine verifies its output. Missing engines and refused edits must produce a typed error with no partial output.

Keep the engines optional so existing JSON, Markdown, CSV and Excel exports remain available. Pin upstream revisions and retain their licenses. Native builds require the upstream Rust toolchain and Python bindings.

## Using the export

Install the local engine with `python -m pip install -e "packages/py/openbooks[office]"`. The engine container also installs the Office extra.

In the workspace, select Word, Excel or PowerPoint on a released result and choose **Export Office**. The browser sends the original file and result back to the engine for verification. A restored session without the original file cannot export until the file is processed again.

From the CLI, use the same parameters that produced the release.

```sh
openbooks export result.json --format docx --source statement.sta --currency INR --date-order dmy --out report.docx
openbooks export result.json --format xlsx --office-engine lumeo --source statement.sta --currency INR --date-order dmy --out report.xlsx
openbooks export result.json --format pptx --source statement.sta --currency INR --date-order dmy --out report.pptx
```

PowerPoint uses a blank template created by python-pptx because the upstream SDK does not support creating presentations. Lumeo performs the edits and verifies the saved file. Office downloads contain editable copies of the data and are not signed receipts.

## Market assessment

Google and Microsoft already offer bank statement extraction. [Google Document AI](https://docs.cloud.google.com/document-ai/docs/processors-list) lists a bank statement parser and its supported fields. [Microsoft Document Intelligence](https://learn.microsoft.com/en-us/azure/ai-services/document-intelligence/prebuilt/bank-statement) documents its prebuilt bank statement model. [Dext](https://help.dext.com/en/articles/455059-how-to-upload-bank-statements-in-dext) offers statement extraction and CSV export. [Microsoft 365 Copilot](https://learn.microsoft.com/en-us/microsoft-365/copilot/release-notes) provides Office editing capabilities.

The proposed differentiator is the traceable path from financial verification to editable Word, Excel and PowerPoint outputs. This is a positioning hypothesis. Validate it with finance teams by measuring review time, incorrect releases and whether provenance survives editing. Editable Office files can be modified after export and should not be treated as signed verification receipts.

## Research limits

Repository descriptions and vendor documentation establish advertised capabilities. They do not establish comparative accuracy. Live customer data and third-party benchmarks remain unverified. The Firecrawl skill was reviewed, but no Firecrawl credential or tool was available in this session. Public documentation and the organization’s repositories supplied the research.

## Deployment qualification

The existing engine Dockerfile downloads OCRia-nano. Its [model license](https://huggingface.co/llamaindex/OCRia-nano/blob/main/LICENSE) restricts competing document extraction services. OpenBooks appears to fall within that definition. Obtain appropriate licensing or replace the dependency and requalify the OCR and Rust inference paths before production deployment. The Office export tests do not qualify that image.

## Local accounting connectors and audit, 15 December 2026

Release decision — local validation only. No production deployment or ERP posting.

1. Process the original statement. For supported PDFs and scans, enable the existing RoleNet model in the workspace or pass --model. OCR words and layout predictions feed the parser. Deterministic financial gates and schema validation control release. No new VLM was trained.
2. Choose a download on the released card. The server reprocesses the original, compares SHA-256 and financial data, and exports the fresh result. Office verification metadata includes extraction method and available model fingerprints. OpenOffice Calc uses ODS with text cells for monetary precision.
3. Accounting requires one independently verified statement, positive dated movements and confirmed currency. Confirm the account, dates and company before importing. The source hash and line index support manual duplicate checks. Reimport can duplicate vouchers.

| Target | Local handoff | Required configuration |
| --- | --- | --- |
| SAP Business One | UTF-8 CSV with header, CRLF, StatementSHA256, Line, Date (YYYY-MM-DD), Currency, Debit (outgoing), Credit (incoming) | Configure a [BFP project](https://help.sap.com/docs/SAP_BUSINESS_ONE/f32c1b5df15647889e089dc0e9ebe54e/002ecc548fcecc38e10000000a441470.html) for the selected house bank. Map direction and validate balances in a test company. |
| TallyPrime | [Voucher XML](https://help.tallysolutions.com/article/DeveloperReference/integration-capabilities/case_study_1.htm) for Payment and Receipt | Select the correct base-currency company. Supply two distinct existing ledger names. All counterpart entries use the nominated clearing ledger and require reconciliation. Do not use the [bank statement importer](https://help.tallysolutions.com/bank-recon/bank-statement/) for converted PDFs. |

Reuse the original run parameters, including --model when applicable.

    openbooks export result.json --source statement.sta --currency INR --format sap --out bank.csv
    openbooks export result.json --source statement.sta --currency INR --format tally --bank-ledger "Bank" --clearing-ledger "Clearing" --out vouchers.xml
    openbooks export result.json --source statement.sta --currency INR --format ods --out review.ods

Focused audit covered upload limits, admission, temporary files, source rechecks, XML escaping, sign handling, auth tests and text cells. Initial pattern scan of 166 files across engine, server, web library and API reported no matches. This scan preceded connector edits. Tests cover currency mismatch, equal ledgers, changed data and changed originals. The browser, external application imports, duplicate prevention across imports, customer-specific mappings, dependency audit and production image remain unqualified. No automatic synchronization, account discovery, new visual model or chart generation is included.
