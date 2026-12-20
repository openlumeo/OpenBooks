/** C01, C03, C05 and C24 in the redesign claims register. */
export const sceneClaims = {
  workflow: "A statement goes in. Released JSON or a typed refusal comes out. No copying rows, re-adding totals or eyeballing the closing balance.",
  evidence: "Every amount and date that decides release links to its page, row, raw text and extraction method. PDFs and scans add a bounding box.",
  checks: "Opening plus movements must equal closing, every running balance must tie, and at least one check must use a figure the file prints.",
  conventions: "The file establishes date order, or you choose it. Open Books reads lakh grouping. Dr and Cr suffixes and brackets set the sign.",
  architecture: "RoleNet is an optional 19M-parameter layout model trained only on synthetic data. It can abstain. Releases record the hashes of any model weights used.",
} as const;
