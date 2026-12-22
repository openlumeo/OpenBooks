import { describe, expect, it } from "vitest";
import { formatValue, hundredths } from "@/app/(marketing)/bank-statement-calculator/amount";

describe("balance calculator", () => {
  it("retains every paisa even above Number.MAX_SAFE_INTEGER", () => {
    expect(hundredths("999999999999999.99", true)).toBe(99999999999999999n);
    expect(hundredths(" 0.1 ", true)).toBe(10n);
    expect(hundredths("0.01", false)).toBe(1n);
    expect(hundredths("100", false)).toBe(10000n);
  });

  it("allows signed balances and rejects signed transaction totals", () => {
    expect(hundredths("-0.01", true)).toBe(-1n);
    expect(hundredths("-1", false)).toBeNull();
    expect(hundredths("0", false)).toBe(0n);
  });

  it.each(["", "1,000", "+1", "1.", ".5", "1e2", "0.001", "1234567890123456", "NaN"])("rejects %j", amount => {
    expect(hundredths(amount, true)).toBeNull();
  });

  it("formats Indian digit groups and negative sub-rupee amounts", () => {
    expect(formatValue(123456789n)).toBe("₹12,34,567.89");
    expect(formatValue(-1n)).toBe("−₹0.01");
    expect(formatValue(0n)).toBe("₹0.00");
  });
});
