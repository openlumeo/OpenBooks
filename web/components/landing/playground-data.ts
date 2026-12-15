import type { EngineDoc, Evidence, Money, ReleasedDoc, RolesDoc, Stage } from "@/lib/types";
import { KIND_LABEL, groupAmount } from "@/lib/ledger";

export type PlaygroundTab = "classify" | "extract" | "split" | "parse" | "model";

export const TABS: readonly { id: PlaygroundTab; label: string }[] = [
  { id: "classify", label: "Classify" },
  { id: "extract", label: "Extract" },
  { id: "split", label: "Split" },
  { id: "parse", label: "Parse" },
  { id: "model", label: "Column roles" },
];

export const STAGES: readonly Stage[] = ["detect", "parse", "normalise", "balance", "validate"];

export const STAGE_LABEL: Record<Stage, string> = {
  detect: "Detect",
  parse: "Parse",
  normalise: "Normalise",
  balance: "Balance",
  validate: "Validate",
};

export const FALLBACK_EXTENSIONS: readonly string[] = [".csv", ".ofx", ".qfx", ".sta", ".mt940", ".txt", ".xml", ".pdf", ".png", ".jpg", ".jpeg", ".xlsx"];
export const FALLBACK_MAX_BYTES = 20 * 1024 * 1024;
export const MODEL_EXTENSIONS: readonly string[] = [".pdf", ".png", ".jpg", ".jpeg"];

export type Row = { label: string; value: string };

export function extensionOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i < 0 ? "" : name.slice(i).toLowerCase();
}

export function isAccepted(name: string, allowed: readonly string[]): boolean {
  return allowed.includes(extensionOf(name));
}

export function megabytes(bytes: number): number {
  return Math.round(bytes / (1024 * 1024));
}

export function formatMoney(m: Money | undefined): string {
  return m ? `${groupAmount(m.amount, m.currency)} ${m.currency}` : "—";
}

export function methodLabel(method: string): string {
  return method === "pdf_text" ? "text layer" : method;
}

export function classifyRows(doc: ReleasedDoc): Row[] {
  const kind = doc.data.batches[0]?.kind;
  return [
    { label: "Detected format", value: doc.file.detected_format },
    { label: "Layout", value: doc.file.layout_version },
    { label: "Document kind", value: kind ? KIND_LABEL[kind] : "—" },
    { label: "Read by", value: methodLabel(doc.file.method) },
    { label: "File SHA-256", value: `${doc.file.sha256.slice(0, 12)}…` },
  ];
}

export function extractRows(doc: ReleasedDoc): Row[] {
  const batch = doc.data.batches[0];
  const passed = doc.assertions.filter((a) => a.passed).length;
  return [
    { label: "Period", value: batch?.period_start && batch.period_end ? `${batch.period_start} to ${batch.period_end}` : "—" },
    ...(batch?.kind === "form_1099b" ? [{ label: "Form", value: "1099-B" }] : [
      { label: "Opening", value: formatMoney(batch?.opening) },
      { label: "Closing", value: formatMoney(batch?.closing) },
    ]),
    { label: "Transactions", value: String(doc.data.transactions.length) },
    { label: "Checks passed", value: `${passed} of ${doc.assertions.length}` },
  ];
}

export function sourceOf(doc: ReleasedDoc, id: string): Evidence | undefined {
  return doc.evidence[`${id}.amount`];
}

export function sourceText(ev: Evidence | undefined): string {
  if (!ev) return "—";
  return `page ${ev.page ?? "—"} · row ${ev.row ?? "—"} · ${ev.raw_text}`;
}

export type TxnRow = { id: string; date: string; description: string; amount: string; source: string };

export function transactionRows(doc: ReleasedDoc, limit = 6): TxnRow[] {
  return doc.data.transactions.slice(0, limit).map((t) => ({
    id: t.id,
    date: t.date ?? "—",
    description: t.description ?? "—",
    amount: formatMoney(t.amount),
    source: sourceText(sourceOf(doc, t.id)),
  }));
}

export function modelRows(doc: RolesDoc): Row[] {
  const roles = Object.entries(doc.summary.by_role)
    .sort((a, b) => b[1] - a[1])
    .map(([role, n]) => `${role} ${n}`)
    .join(", ");
  return [
    { label: "Tokens read", value: String(doc.summary.tokens) },
    { label: "Abstained", value: `${doc.summary.abstained} (${Math.round(doc.summary.abstain_rate * 100)}%)` },
    { label: "Roles found", value: roles || "—" },
    { label: "Inference time", value: `${Math.round(doc.summary.inference_ms)} ms` },
    { label: "Device", value: doc.summary.device },
  ];
}

export type TokenRow = { text: string; role: string; abstained: boolean };

export function tokenRows(doc: RolesDoc, limit = 24): TokenRow[] {
  return doc.pages
    .flatMap((p) => p.tokens)
    .slice(0, limit)
    .map((t) => ({ text: t.text, role: t.role, abstained: t.abstained }));
}

export function isRefused(doc: EngineDoc): doc is Extract<EngineDoc, { status: "refused" }> {
  return doc.status === "refused";
}

export type RunState =
  | { kind: "idle" }
  | { kind: "preview"; preview: import("./playground-examples").Preview; name: string }
  | { kind: "running"; name: string; stages: Stage[] }
  | { kind: "doc"; name: string; doc: EngineDoc }
  | { kind: "roles"; name: string; doc: RolesDoc }
  | { kind: "error"; message: string };
