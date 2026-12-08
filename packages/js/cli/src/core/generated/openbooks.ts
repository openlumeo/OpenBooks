// GENERATED from schema/*.json by scripts/generate-types.mjs. Do not edit; run `pnpm generate`.

export interface OpenBooksDocument {
  schema_version: "openbooks.v1";
  status: "ok";
  verification?: "independent" | "conditional";
  file: {
    sha256: string;
    model?: {
      weights_sha256: string;
      calibration_sha256: string;
    };
    name: string;
    detected_format: string;
    layout_version: string;
    method: string;
    [k: string]: unknown;
  };
  data: {
    accounts: Account[];
    parties: {
      [k: string]: unknown;
    }[];
    batches: Batch[];
    transactions: [Transaction, ...Transaction[]];
    claims: {
      [k: string]: unknown;
    }[];
    [k: string]: unknown;
  };
  evidence: {
    [k: string]: Evidence;
  };
  assertions: [Assertion, ...Assertion[]];
  coverage?: {
    transactions: number;
    covered_transactions: number;
    independent_covered: number;
    conditional_transactions: number;
  };
  [k: string]: unknown;
}
export interface Account {
  id: string;
  number?: string | null;
  currency: string;
  [k: string]: unknown;
}
export interface Batch {
  id: string;
  kind: string;
  currency: string;
  account_id?: string;
  period_start?: string;
  period_end?: string;
  opening?: Money;
  closing?: Money;
  stated_closing?: Money;
  payout?: Money | null;
  opening_derived?: boolean;
  source_method?: string;
  totals_are_formulas?: boolean;
  no_movement?: {
    after: string;
    balance: Money;
    [k: string]: unknown;
  }[];
  [k: string]: unknown;
}
export interface Money {
  amount: string;
  currency: string;
}
export interface Transaction {
  id: string;
  batch_id: string;
  account_id?: string;
  date?: string;
  direction?: "credit" | "debit";
  amount?: Money1;
  balance_after?: Money;
  gross?: Money;
  fee?: Money;
  tax?: Money;
  net?: Money;
  kind?: string;
  description?: string;
  reference?: string | null;
  [k: string]: unknown;
}
export interface Money1 {
  amount: string;
  currency: string;
}
export interface Evidence {
  page: number | null;
  bbox: [number, number, number, number] | null;
  row: number | null;
  raw_text: string;
  method: string;
  /**
   * Origin of the value: observed in the source, supplied by the caller, deterministically derived, model-predicted, externally verified, proven by the file's own contents, read from its header, or defaulted because the file has no numeric dates.
   */
  provenance?:
    | "SOURCE_OBSERVED"
    | "CALLER_SUPPLIED"
    | "DETERMINISTICALLY_DERIVED"
    | "MODEL_PREDICTED"
    | "EXTERNALLY_VERIFIED"
    | "FILE_EVIDENCE"
    | "FILE_HEADER"
    | "NO_NUMERIC_DATES";
  confidence?: number;
  [k: string]: unknown;
}
export interface Assertion {
  id: string;
  rule: string;
  expected: string;
  computed: string;
  passed: boolean;
  independent: boolean;
  provenance?:
    "SOURCE_OBSERVED" | "CALLER_SUPPLIED" | "DETERMINISTICALLY_DERIVED" | "MODEL_PREDICTED" | "EXTERNALLY_VERIFIED";
  [k: string]: unknown;
}

export interface OpenBooksRefusal {
  schema_version: "openbooks.v1";
  status: "refused";
  data: null;
  error: {
    code: string;
    message: string;
    internal?: boolean;
    file_sha256: string;
  };
}
