// GENERATED from schema/*.json by scripts/generate-types.mjs. Do not edit; run `pnpm generate`.

export interface OpenBooksDocument {
  schema_version: "openbooks.v1";
  /**
   * The document passed every required check and is eligible for release. A refusal uses the separate refusal schema.
   */
  status: "ok";
  /**
   * independent means every statement transaction is independently covered and all required checks pass. conditional means the released checks depend on a caller-supplied premise.
   */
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
    /**
     * @minItems 1
     */
    transactions: [Transaction, ...Transaction[]];
    claims: {
      [k: string]: unknown;
    }[];
    [k: string]: unknown;
  };
  /**
   * Source evidence keyed by '<record_id>.<field_name>'. Use a record's ID and field name to locate its source reading.
   */
  evidence: {
    [k: string]: Evidence;
  };
  /**
   * @minItems 1
   */
  assertions: [Assertion, ...Assertion[]];
  /**
   * Transaction coverage over statement batches. Optional; present on released documents.
   */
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
/**
 * Exact decimal amount paired with its ISO 4217 currency code. Keep amount as a decimal string; do not parse it as binary floating point.
 */
export interface Money {
  amount: string;
  currency: string;
}
/**
 * A normalized financial movement belonging to a batch. Amount is a non-negative magnitude; direction determines whether it increases or decreases the account balance.
 */
export interface Transaction {
  id: string;
  /**
   * ID of the batch that contains this transaction.
   */
  batch_id: string;
  account_id?: string;
  /**
   * ISO 8601 calendar date when supplied by the source.
   */
  date?: string;
  /**
   * credit increases the account balance; debit decreases it. The amount is the magnitude, not a signed value.
   */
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
/**
 * Exact decimal amount paired with its ISO 4217 currency code. Keep amount as a decimal string; do not parse it as binary floating point.
 */
export interface Money1 {
  amount: string;
  currency: string;
}
export interface Evidence {
  page: number | null;
  /**
   * @minItems 4
   * @maxItems 4
   */
  bbox: [number, number, number, number] | null;
  row: number | null;
  raw_text: string;
  /**
   * Extraction method used for this field's source reading.
   */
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
  /**
   * Human-readable name of the check. Use passed and independent for programmatic decisions.
   */
  rule: string;
  /**
   * Expected value formatted for display; this is not a typed numeric field.
   */
  expected: string;
  /**
   * Computed value formatted for display; this is not a typed numeric field.
   */
  computed: string;
  passed: boolean;
  /**
   * True only when the expected value is supported independently of the computation being checked.
   */
  independent: boolean;
  /**
   * Evidence provenance of the inputs that support this check.
   */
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
