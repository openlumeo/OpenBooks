import type { RefusalCode } from "@/lib/types";

export interface ReviewAction {
  title: string;
  operatorNeeds: string;
  releaseCondition: string;
}

export const REVIEW_ACTIONS: Record<RefusalCode, ReviewAction> = {
  UNKNOWN_LAYOUT: {
    title: "Select layout or header mapping",
    operatorNeeds: "File or sheet choice, candidate headers, and a mapping preview.",
    releaseCondition: "Exactly one supported layout with required columns.",
  },
  AMBIGUOUS_DATE: {
    title: "Confirm day/month order",
    operatorNeeds: "Declared day/month order and a source date example.",
    releaseCondition: "Consistent dates on every page.",
  },
  PARSE_ERROR: {
    title: "Inspect unreadable row",
    operatorNeeds: "Page and row, highlighted source cell, original token, or re-export option.",
    releaseCondition: "Unambiguous fields and complete rows.",
  },
  LOW_CONFIDENCE: {
    title: "Verify low-confidence cell",
    operatorNeeds: "Side-by-side cell crop and independent reading, or a clearer statement.",
    releaseCondition: "Required confidence with no silent value changes.",
  },
  BALANCE_MISMATCH: {
    title: "Reconcile running balance",
    operatorNeeds: "First divergent row, printed opening and closing balances, omitted or duplicate rows.",
    releaseCondition: "Independently verified running balances and totals.",
  },
  UNSUPPORTED_INPUT: {
    title: "Supply a supported file",
    operatorNeeds: "File type, lock status, size limits, and conversion guidance.",
    releaseCondition: "Supported, unlocked input within engine limits.",
  },
  OUTPUT_INVALID: {
    title: "Report engine fault",
    operatorNeeds: "Internal trace identifier and a synthetic reproduction.",
    releaseCondition: "Corrected engine passes schema checks.",
  },
};

export interface ReviewRow {
  id: string;
  label: string;
  delta: string; // signed decimal, e.g. "-250.00" or "1200.50"
  page?: number;
  box?: [number, number, number, number];
}

export interface ReconciledRow extends ReviewRow {
  deltaCents: bigint;
  runningCents: bigint;
  running: string;
}

export interface ReconciliationResult {
  ok: boolean;
  error?: string;
  rows: ReconciledRow[];
  expectedClosing?: string;
  statedClosing?: string;
  difference?: string;
}

const DECIMAL_RE = /^([+-])?(\d+)(?:\.(\d{1,2}))?$/;

/** Parse a signed decimal money string into exact integer cents (no floating point). */
export function parseCents(raw: string): bigint | null {
  const value = raw.trim();
  if (value.length > 64) return null;
  if (value.includes(",") && !/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(value)
    && !/^[+-]?\d{1,2}(?:,\d{2})+,\d{3}(?:\.\d{1,2})?$/.test(value)) return null;
  const cleaned = value.replaceAll(",", "");
  const m = DECIMAL_RE.exec(cleaned);
  if (!m) return null;
  const sign = m[1] === "-" ? -1n : 1n;
  const whole = BigInt(m[2]!);
  const frac = BigInt((m[3] ?? "").padEnd(2, "0"));
  return sign * (whole * 100n + frac);
}

export function formatCents(cents: bigint): string {
  const neg = cents < 0n;
  const abs = neg ? -cents : cents;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, "0");
  return `${neg ? "-" : ""}${whole}.${frac}`;
}

export function reconcileCorrections(
  opening: string,
  closing: string,
  rows: ReviewRow[],
): ReconciliationResult {
  const openCents = parseCents(opening);
  if (openCents === null) return { ok: false, error: "Opening balance must be a valid decimal amount.", rows: [] };
  const closeCents = parseCents(closing);
  if (closeCents === null) return { ok: false, error: "Closing balance must be a valid decimal amount.", rows: [] };

  let running = openCents;
  const out: ReconciledRow[] = [];
  for (const row of rows) {
    const deltaCents = parseCents(row.delta);
    if (deltaCents === null) {
      return { ok: false, error: `Row "${row.label}" has an invalid amount "${row.delta}".`, rows: out };
    }
    running += deltaCents;
    out.push({ ...row, deltaCents, runningCents: running, running: formatCents(running) });
  }
  const diff = running - closeCents;
  return {
    ok: diff === 0n,
    rows: out,
    expectedClosing: formatCents(running),
    statedClosing: formatCents(closeCents),
    difference: formatCents(diff),
  };
}

export function reviewReasonLabel(code: RefusalCode, message: string): string | null {
  if (code === "UNKNOWN_LAYOUT" && /multiple|ambiguous/i.test(message)) {
    return "AMBIGUOUS_LAYOUT";
  }
  return null;
}

export function reviewRegion(message: string) {
  const match = /^page ([1-9]\d{0,4}): OCR confidence .* \[region (\d{1,5}),(\d{1,5}),(\d{1,5}),(\d{1,5})\]$/.exec(message);
  if (!match) return null;
  const [, page, left, top, right, bottom] = match.map(Number);
  if (right! > 10000 || bottom! > 10000 || left! >= right! || top! >= bottom!) return null;
  return { page, left: left! / 100, top: top! / 100, width: (right! - left!) / 100, height: (bottom! - top!) / 100 };
}
