import { describe, expect, it } from "vitest";
import type { ReleasedDoc, RolesDoc } from "@/lib/types";
import { classifyRows, extensionOf, extractRows, isAccepted, megabytes, methodLabel, modelRows, sourceText, transactionRows } from "@/components/landing/playground-data";

const doc = {
  schema_version: "openbooks.v1",
  status: "ok",
  file: { sha256: "abcdef0123456789", name: "s.csv", detected_format: "csv", layout_version: "bank_csv.v1", method: "pdf_text" },
  data: {
    accounts: [],
    parties: [],
    batches: [{ id: "b1", kind: "statement", currency: "INR", period_start: "2025-01-01", period_end: "2025-01-31", opening: { amount: "1000.00", currency: "INR" }, closing: { amount: "900.00", currency: "INR" } }],
    transactions: [{ id: "txn-00001", batch_id: "b1", date: "2025-01-02", description: "Fee", amount: { amount: "-100.00", currency: "INR" } }],
    claims: [],
  },
  evidence: { "txn-00001.amount": { page: 1, bbox: null, row: 4, raw_text: "-100.00", method: "csv" } },
  assertions: [
    { id: "a1", rule: "closing", expected: "900.00", computed: "900.00", passed: true, independent: true },
    { id: "a2", rule: "count", expected: "1", computed: "2", passed: false, independent: true },
  ],
} as unknown as ReleasedDoc;

describe("playground data", () => {
  it("reads extensions case-insensitively", () => {
    expect(extensionOf("A.PDF")).toBe(".pdf");
    expect(extensionOf("noext")).toBe("");
    expect(isAccepted("x.docx", [".csv", ".pdf"])).toBe(false);
    expect(isAccepted("x.CSV", [".csv"])).toBe(true);
  });

  it("rounds megabytes", () => {
    expect(megabytes(20 * 1024 * 1024)).toBe(20);
  });

  it("labels the text layer method", () => {
    expect(methodLabel("pdf_text")).toBe("text layer");
    expect(methodLabel("ocr")).toBe("ocr");
  });

  it("builds classify and extract rows", () => {
    expect(classifyRows(doc).map((r) => r.label)).toEqual(["Detected format", "Layout", "Document kind", "Read by", "File SHA-256"]);
    expect(extractRows(doc).find((r) => r.label === "Checks passed")?.value).toBe("1 of 2");
    expect(extractRows(doc).find((r) => r.label === "Period")?.value).toBe("2025-01-01 to 2025-01-31");
  });

  it("ties each transaction to its source evidence", () => {
    const [row] = transactionRows(doc);
    expect(row?.source).toBe("page 1 · row 4 · -100.00");
    expect(sourceText(undefined)).toBe("—");
  });

  it("summarises a model reading", () => {
    const roles = {
      summary: { tokens: 10, abstained: 2, abstain_rate: 0.2, by_role: { amount: 3, date: 5 }, inference_ms: 41.6, device: "cpu" },
      pages: [],
    } as unknown as RolesDoc;
    const rows = modelRows(roles);
    expect(rows.find((r) => r.label === "Abstained")?.value).toBe("2 (20%)");
    expect(rows.find((r) => r.label === "Roles found")?.value).toBe("date 5, amount 3");
  });
});
