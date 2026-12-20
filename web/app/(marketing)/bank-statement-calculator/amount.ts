export function hundredths(value: string, signed: boolean): bigint | null {
  const match = /^(-?)(\d{1,15})(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match?.[2] || match[1] === undefined || (!signed && match[1])) return null;
  return BigInt(match[1] + match[2] + (match[3] ?? "").padEnd(2, "0"));
}

export function formatValue(amount: bigint): string {
  const value = amount < 0n ? -amount : amount;
  return (amount < 0n ? "−₹" : "₹") + (value / 100n).toLocaleString("en-IN") +
    "." + String(value % 100n).padStart(2, "0");
}
