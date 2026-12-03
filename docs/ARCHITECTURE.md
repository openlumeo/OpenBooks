# Open Books: product architecture

Open Books turns financial files into **one proven JSON document per file**, or into a **typed refusal**. It never emits partial output and never guesses a layout.

## 1. Product contract

| Rule | Meaning |
|---|---|
| One file in, one JSON out | Output schema is `openbooks.v1` (`openbooks/core/schema/*.json` and `validate_output` in `openbooks.core.schema`; `openbooks` and `openbooks.pipeline` re-export them). |
| Proven or refused | A file is released only if every assertion passes and at least one assertion is independent evidence. Otherwise it is refused with a typed code. |
| Money is `Decimal` end to end | Nothing is rounded silently; amounts are formatted with the currency exponent. |
| Evidence for decision fields | Amounts and dates are linked to source evidence; evidence records carry the available page, bbox, row, raw text and extraction method. |
| Models propose roles | The optional typed heads can only affect the model-enabled PDF/image front end: they cross-check known tables or propose roles for a headerless document. Release still requires independent arithmetic evidence and a schema-valid result. |

### Output document

```
{ schema_version, status: "ok",
  file:       { sha256, name, detected_format, layout_version, method },
  data:       { accounts, batches, transactions, ... }   # Transaction, Batch, Claim, Account, Party
  evidence:   { "<record_id>.<field>": { page, bbox, row, raw_text, method, provenance? } },
  assertions: [ { id, rule, expected, computed, passed, independent, provenance } ],
  verification: "independent", coverage?: { transactions, independent_covered, ... } }
```

A refusal is `{ schema_version, status: "refused", data: null, error: { code, message, file_sha256 } }` (no `file` block; see `refusal_doc` in `core.schema`).

### Refusal codes

| Code | When |
|---|---|
| `UNKNOWN_LAYOUT` | No known layout matches the file. Never guessed. |
| `UNSUPPORTED_INPUT` | Wrong type, over the 2 GiB general limit or 64 MiB text limit, scan with `--no-ocr`, `--model` without weights, and similar. |
| `PARSE_ERROR` | The file matched a layout but a field could not be read unambiguously. |
| `BALANCE_MISMATCH` | An assertion failed, or the file offers no independent balance evidence. |
| `LOW_CONFIDENCE` | The typed heads disagree with, or cannot support, the rule-based reading. |
| `OUTPUT_INVALID` | The result failed its own schema check. |

## 2. The end-to-end pipeline

```mermaid
flowchart LR
    A[Input file] --> G[Guard: type, size, readable]
    G --> B[1 Detect format and layout version]
    B -- unknown layout --> R[Typed refusal; no partial output]
    B --> C[2 Parse and attach source evidence]
    C -. PDF or image with --model .-> M[Optional role model in document front end]
    M -- disagreement or ambiguous headerless reading --> R
    M -- accepted or unique supported headerless reading --> D
    C --> D[3 Normalise Decimal, ISO dates, currency and references]
    D --> E[4 Deterministic proof gates]
    E -- does not tie out --> R
    E -- ties out --> V[5 Validate openbooks.v1 schema and references]
    V -- invalid --> R
    V -- valid --> O[One JSON per file: data, evidence, assertions]
    M -. advisory only; cannot release .-> E
```

The guard rejects unsupported, unreadable or oversized inputs before parsing. The public stage hook reports `detect`, `parse`, `normalise`, `balance` and `validate`; guards are preflight checks. The optional model branch is limited to PDFs and images when model checking is requested. It can add a refusal or resolve a uniquely supported headerless reading; it cannot bypass independent arithmetic proof or schema validation.

1. **Detect** (`core.registry`): resolve the supported format and layout version. Unknown layouts are refused, never guessed.
2. **Parse and extract**: layout parsers and document frontends produce canonical records plus evidence linked to source rows or page geometry.
3. **Normalise** (`core.normalise` and parser builders): convert amounts to `Decimal`, dates to ISO form, and references/currencies to typed values.
4. **Prove** (`run_gate`): require document-specific balance and total assertions, including independent source evidence.
5. **Validate** (`core.schema`): check the versioned JSON Schema plus evidence coverage, record references, and assertion invariants before returning a released document.
### Supported inputs today

| Input | Layout id / path | Module |
|---|---|---|
| Bank CSV | `bank_csv.v1` | `pipeline.py` |
| OFX / QFX | `ofx.v1` | `pipeline.py` |
| MT940 | `mt940.v1` | `pipeline.py` |
| Stripe balance export | `stripe_balance.v1` | `pipeline.py` |
| Razorpay settlement | `razorpay_settlement.v1` | `pipeline.py` |
| Form 26AS (TDS), AIS, FIRA | `tds_26as.v1`, `ais.v1`, `fira.v1` | `parsers_extra.py` |
| Trial balance | `trial_balance.v1` | `parsers_extra.py` |
| Excel workpapers | `.xlsx` | `parsers_extra.parse_xlsx` |
| Bank statement PDFs (text layer) and scans (OCR) | `pdf_front.extract_document` | `pdf_front.py` |

The parts on the diagram (core, statements, gateways, tax, doctor) are modules of the one `openbooks` package in `packages/py/openbooks/` (`openbooks.core`, `openbooks.statements`, ...). They were six separate distributions in 0.1.0 and were merged in 0.2.0.

### Balance checks (stage 4)

For every statement batch: `opening + sum(transactions) = closing`; running balance ties on every row; no-movement rows leave the balance unchanged; the document's stated closing equals the last running balance; and each period's closing equals the next period's opening. For settlements: `gross - fees - tax = net` on every row and in total, and `sum(net) = payout`. Tax documents add their own totals through `extra_gate`. An assertion marked `independent` is evidence that does not come from the parser's own arithmetic (for example a figure printed in the document). Derived opening balances (`--allow-derived-opening`) are never counted as independent.

## 3. PDF and scan front end

```mermaid
flowchart LR
    P[PDF or image] --> W{Text layer?}
    W -- yes --> T[Words and boxes from the PDF]
    W -- no --> O[OCR words and boxes]
    T --> G[Column geometry: rebuild rows]
    O --> G
    G --> H{Header line found?}
    H -- yes --> RB[Rule-based column assignment]
    H -- no and model enabled --> M[RoleNet proposes calibrated debit / credit / balance sets]
    H -- no and model disabled --> R[Typed refusal]
    M --> S[Decimal search across rows and printed balance anchors]
    S -- no unique chain --> R
    RB --> X[Optional --model cross-check: can only add LOW_CONFIDENCE]
    S -- unique chain --> BG[Balance gate]
    X --> BG
    BG -- assertions fail --> R
    BG -- assertions pass --> J[Schema-validated JSON with field evidence]
```

Rows are rebuilt from column geometry and handed to the same statement builder and balance gate as CSV, so a misread number becomes a `BALANCE_MISMATCH`, not a wrong release.

### Typed heads (optional, `--model`)

- `encoder.py`: a LayoutLM-style encoder (hashed word and shape embeddings plus 2D box embeddings), about 19M parameters, trained **from scratch on synthetic data only**, stored as int8 (about 19 MB).
- `roles.py`: two heads per token: column role and value type, with abstention.
- `calibration.py`: temperature scaling plus split-conformal prediction sets. A token is trusted only when its set holds exactly one class; otherwise it abstains.
- `Predictions.resolve`: inside an abstaining set, enumerate readings and keep those that tie the previous running balance; resolve only if exactly one survives.
- Coverage guarantees need exchangeable data. On layouts unlike the calibration set they can weaken, so the abstain rate and coverage are measured on held-out layouts (`docs/evidence/`).

## 4. Linking (`link.py`, `openbooks.links.v1`)

Links gateway payouts and FIRA remittances to the bank credits that received them. Amounts must be exactly equal (Decimal) with the same currency and a bank date inside a window after the source date. Date closeness and reference matches only rank candidates. The best assignment is a maximum-weight bipartite matching. If a second assignment ties, the link is reported as ambiguous and not made. Several sources may share one credit only when their exact sum equals it and exactly one such subset exists.

## 5. Synthetic data and evaluation

All training and test data is synthetic. No real statements are used or scored.

- `synth.py` renders random bank-statement layouts to PDF (text layer) and to scans, and labels every word by the cell it came from.
- Splits use disjoint layout seeds: train, calibration, test, and a **shifted** test (font sizes, header words and date formats never seen in training).
- Layout **families** (`random_layout(..., family="sign" | "branch" | "skew")`) model whole unseen statement styles: a +/- indicator column, dot-matrix branch print with truncated narration, and transaction/value-date skew. Families are held out for leave-one-family-out evaluation. Details: `docs/format_catalog.md`.
- `golden.py` and `golden_docs.py` build a golden set: balanced documents plus tampered twins that must be refused (`python -m openbooks.pipeline eval <root>`).
- Evidence for measured claims lives in `docs/evidence/*.json`.

## 6. Repository map

```
packages/py/openbooks/src/openbooks/core/
  registry.py        known layouts and detection order, entry-point provider discovery
  normalise.py, builders.py, gates.py, schema.py, process.py, cli.py   normalisation, shared builders, balance gates, contract, pipeline, CLI
packages/py/openbooks/src/openbooks/pipeline.py   compatibility facade over openbooks.core
packages/py/openbooks/src/openbooks/gateways/, tax/, doctor/   Stripe/Razorpay/PayPal/Wise; 26AS/AIS/FIRA/1099-B/trial balance, with their gates; installation checks
packages/py/openbooks/src/openbooks/statements/
  parsers.py         bank CSV, OFX, MT940
  gates.py           the OCR date-order gate
  pdf_front.py       PDF and scan front end (text layer, OCR, column geometry)
  roles.py           typed heads at inference time, constraint-aware resolution
  encoder.py         layout encoder and int8 quantisation
  calibration.py     temperature scaling and conformal sets at inference
  assets.py, labels.py   where the weights are, and the label names (no torch import)
packages/py/openbooks-lab/src/openbooks_lab/   (private)
  link.py            payout / remittance to bank-credit linking (registered as the optional linker)
  synth.py           synthetic statement renderer, layout families, scan noise
  golden.py, golden_docs.py   golden sets and tampered twins
  calibration_fit.py temperature fitting and conformal thresholds
  bitenc.py          experimental byte-level word embedding
scripts/             training, calibration, promotion gate, evaluation, baselines
tests/               pytest suite (OB_SLOW=1 enables the slow tests)
models/              shipped int8 heads, calibration, manifest
docs/                architecture, format catalog, datasets, handoff, evidence
```

## 7. Roadmap (not yet implemented)

- PayPal, Wise and 1099 parsers; separate installable packages.
- Parser rules or head coverage for the sign-indicator and skew families (currently typed refusals, never wrong releases).
- Real, redacted samples from pilot users; synthetic-only results do not prove real-world accuracy.
- Export of the heads to ONNX int8 for NPU inference.
