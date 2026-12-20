import { describe, expect, it } from "vitest";
import { formatCents, parseCents, reconcileCorrections, REVIEW_ACTIONS, reviewReasonLabel, reviewRegion } from "@/lib/workspace/review";
import type { RefusalCode } from "@/lib/types";

it("validates amount grouping and source positions", () => {
  expect(parseCents("12,34")).toBeNull();
  expect(parseCents("1,23,456.78")).toBe(12345678n);
  expect(reviewRegion("page 2: OCR confidence low [region 250,100,500,200]")).toEqual({page:2,left:2.5,top:1,width:2.5,height:1});
  expect(reviewRegion("page 2: OCR confidence low [region 250,100,500,10001]")).toBeNull();
  expect(reviewRegion("page 2: OCR confidence low [region 500,100,250,200]")).toBeNull();
});

const ALL_CODES: RefusalCode[] = [
  "UNKNOWN_LAYOUT",
  "AMBIGUOUS_DATE",
  "PARSE_ERROR",
  "LOW_CONFIDENCE",
  "BALANCE_MISMATCH",
  "UNSUPPORTED_INPUT",
  "OUTPUT_INVALID",
];

describe("workspace review guidance and exact reconciliation", () => {
  it("defines operator actions and release conditions for every refusal code", () => {
    for (const code of ALL_CODES) {
      expect(REVIEW_ACTIONS[code].title.length).toBeGreaterThan(3);
      expect(REVIEW_ACTIONS[code].operatorNeeds.length).toBeGreaterThan(10);
      expect(REVIEW_ACTIONS[code].releaseCondition.length).toBeGreaterThan(10);
    }
  });

  it("distinguishes AMBIGUOUS_LAYOUT without changing the error contract", () => {
    expect(reviewReasonLabel("UNKNOWN_LAYOUT", "multiple candidate headers found")).toBe("AMBIGUOUS_LAYOUT");
    expect(reviewReasonLabel("UNKNOWN_LAYOUT", "no statement table found")).toBeNull();
  });

  it("parses and formats exact integer cents without float drift", () => {
    expect(parseCents("1,234.50")).toBe(123450n);
    expect(parseCents("-0.10")).toBe(-10n);
    expect(parseCents("abc")).toBeNull();
    expect(formatCents(-10n)).toBe("-0.10");
  });

  it("reconciles exact running balances and flags mismatches", () => {
    const mismatch = reconcileCorrections("100.00", "125.00", [
      { id: "r1", label: "Credit", delta: "20.00" },
    ]);
    expect(mismatch.ok).toBe(false);
    expect(mismatch.expectedClosing).toBe("120.00");
    expect(mismatch.difference).toBe("-5.00");

    const fixed = reconcileCorrections("100.00", "125.00", [
      { id: "r1", label: "Credit", delta: "20.00" },
      { id: "r2", label: "Missing credit", delta: "5.00" },
    ]);
    expect(fixed.ok).toBe(true);
    expect(fixed.difference).toBe("0.00");
  });

  it("rejects malformed reviewer amounts", () => {
    const bad = reconcileCorrections("100.00", "100.00", [
      { id: "r1", label: "Bad cell", delta: "12.345" },
    ]);
    expect(bad.ok).toBe(false);
    expect(bad.error).toContain("Bad cell");
  });

  it("parses normalized regions on both LOW_CONFIDENCE and PARSE_ERROR messages", () => {
    expect(reviewRegion("page 5: a line with amounts is not a transaction row [region 2000,500,7667,650]")).toEqual({
      page: 5,
      left: 20,
      top: 5,
      width: 56.67,
      height: 1.5,
    });
    expect(reviewRegion("page 2: OCR confidence below 0.3 on amount [region 5000,250,5667,375]")).toEqual({
      page: 2,
      left: 50,
      top: 2.5,
      width: 6.67,
      height: 1.25,
    });
  });
});
