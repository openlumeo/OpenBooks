import { describe, expect, it } from "vitest";
import { refusalMeaningFor, REFUSAL_MEANING } from "@/lib/stages";

describe("refusalMeaningFor payout copy", () => {
  it("does not show payout copy for an unrelated balance error that mentions net", () => {
    expect(refusalMeaningFor("BALANCE_MISMATCH", "batch-1: net change does not match the closing balance")).toBe(
      REFUSAL_MEANING.BALANCE_MISMATCH,
    );
  });

  it("does not show payout copy for an unrelated balance error that mentions tax", () => {
    expect(refusalMeaningFor("BALANCE_MISMATCH", "batch-1: withholding tax line missing")).toBe(
      REFUSAL_MEANING.BALANCE_MISMATCH,
    );
  });

  it("still shows payout copy for a payout or settlement mismatch", () => {
    expect(refusalMeaningFor("BALANCE_MISMATCH", "batch-1: payout total does not tie")).toMatch(/payout/i);
    expect(refusalMeaningFor("BALANCE_MISMATCH", "batch-1: settlement total does not tie")).toMatch(/settlement/i);
  });

  it("still shows payout copy for the gross-fees-tax and sum(net) forms", () => {
    expect(refusalMeaningFor("BALANCE_MISMATCH", "batch-1: gross - fees - tax = net on every row")).toMatch(
      /gross minus fees and tax/i,
    );
    expect(refusalMeaningFor("BALANCE_MISMATCH", "batch-1: sum(net) = 99.00")).toMatch(/sum\(net\)/);
  });
});
