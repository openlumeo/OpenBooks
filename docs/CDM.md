# ScaleDown constrained decisions

Open Books has optional adapters for `scaledown/classify-1` and `scaledown/toolcall:free`.
They assign roles to existing money tokens on PDF/image statements with no recognized table header.
They never generate amounts, dates, coordinates or executable tool actions. Recognized headers,
CSV, Excel, tax and gateway parsers retain their existing local paths. An explicitly requested
local typed-head model takes precedence over the CDM fallback.

## Configure

Get a key at https://openrouter.ai/settings/keys. The supplied development key is stored only
in the ignored root `.env`. It is not embedded in source or benchmark evidence.

For a Python/CLI process, export the variables in its environment (Python does not load `.env`
automatically):

```bash
export OPENROUTER_API_KEY='<your-key>'
export OPENBOOKS_CDM=toolcall  # or classify
export OPENBOOKS_ALLOW_REMOTE_OCR=1
openbooks run statement.pdf --currency INR --date-order dmy
```

The Python CLI defaults to local typed-head checking off; omit `--model` to use this fallback.
For the npm wrapper or workspace UI, disable the local model cross-check for this experiment.
Docker Compose forwards these three values from the root `.env` to the engine only.
Leave `OPENBOOKS_CDM` empty to disable remote decisions. The saved key alone enables no calls.
No deployment was performed.

## Contract and safety

- `classify` calls `POST https://openrouter.ai/api/alpha/decisions`, using one `choice`
  question per money token. ScaleDown requires text in `state.text`; the generic API's arbitrary
  object state is rejected by this provider. Each answer must contain all four role probabilities,
  sum approximately to one and select its maximum with probability at least 0.95. This threshold
  is a conservative experiment setting, not an independently calibrated accuracy guarantee.
- `toolcall` calls `POST https://openrouter.ai/api/v1/chat/completions` with one `assign_roles`
  function and a schema listing every token. It accepts exactly one call to that function and
  validates its argument keys, role labels and one balance per row locally. It does not use
  `response_format`, which this model does not support.
- Unknown roles, missing or extra tokens, malformed output and low confidence refuse. At most
  100 rows, two money tokens per row and 64 KB of source context are allowed. Oversized inputs
  refuse before transmission; no silent truncation or model switching occurs.
- The existing bounded HTTP transport, redirect refusal and rate-limit handling are reused.
  Error bodies and credentials are withheld. There is no new dependency or response cache.
- All date, currency, OCR confidence, schema and arithmetic checks remain in force. The receipt
  method remains `pdf_text+model` or `ocr+model`, with layout `bank_statement_pdf.cdm.v1`.
  Existing provenance rules treat the model-assisted opening as predicted. In the measured cases,
  even correct candidate roles cannot supply the independent evidence needed for release.

This is an opt-in experimental adapter. The measured results do not justify enabling it to
speed up production parsing. See [the before/after report](CDM_REPORT.md).

## Reproduce

From an editable development checkout with the environment above set:

```bash
python scripts/bench_cdm.py --runs 3 --out docs/evidence/cdm_2026-12-07.json
python -m pytest packages/py/openbooks/tests/statements/test_cdm.py packages/py/openbooks/tests/statements/test_statements.py packages/py/openbooks/tests/statements/test_pdf_date_provenance.py -q
```

The benchmark enables both adapters in sequence, sends synthetic text only, records actual
API usage, checks exact role assignments and released transaction values, and restores its
environment afterward. API calls can incur charges. No real customer files are sent.

## Primary references (checked 2026-12-07)

- https://openrouter.ai/scaledown/classify-1
- https://openrouter.ai/scaledown/toolcall:free
- https://openrouter.ai/docs/guides/features/decisions
- https://openrouter.ai/docs/guides/features/decisions-schema
