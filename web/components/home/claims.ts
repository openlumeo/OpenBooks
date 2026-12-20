// Approved homepage claims from the combined PRD, blocks 0–4.
export const intro = {
  calculator: "Check a statement’s closing balance without uploading it",
  equation: "Opening plus credits minus debits, compared with the printed closing.",
  lead: "Turn financial statements into proven data.",
  rest: "Proven or refused, never guessed.",
  summary: "Open Books reads bank statements, payment settlements and tax documents, and releases JSON only when the file’s own arithmetic ties out.",
  storage: "One file. Processed in a temporary copy, deleted after the run.",
  layouts: "Reads these layouts today, tested on synthetic files. Anything else is refused, never guessed.",
};

export const properties = [
  ["Proven", "Released only when a printed figure confirms the arithmetic."],
  ["Refused", "Every refusal carries one of seven typed codes."],
  ["Traced", "Values carry page, box, row, raw text and method."],
  ["Exact", "Money is exact decimal end to end. Nothing is rounded."],
  ["Open", "Engine, npm package and model files are Apache-2.0."],
  ["Agent-ready", "One MCP server with two tools, search and execute."],
] as const;

export const layouts = [
  ["CSV", "bank_csv.v1"], ["OFX", "ofx.v1"], ["QFX", "ofx.v1"],
  ["MT940", "mt940.v1"], ["CAMT.053", "camt053.v1"],
  ["PDF TEXT LAYER", "bank_statement_pdf.v1"], ["SCANNED PDF", "bank_statement_pdf.v1"],
  ["XLSX", "trial_balance.v1"], ["STRIPE BALANCE", "stripe_balance.v1"],
  ["RAZORPAY SETTLEMENT", "razorpay_settlement.v1"], ["FORM 26AS", "tds_26as.v1"],
  ["AIS", "ais.v1"], ["FIRA", "fira.v1"], ["TRIAL BALANCE", "trial_balance.v1"],
] as const;
