import { fetchSampleFile, getSamples, runFiles } from "@/lib/engine-client";
import type { EngineDoc, RunParams, Stage } from "@/lib/types";

export const samples = [
  { id: "ok_bank_csv", label: "Bank statement CSV", category: "Bank statements" },
  { id: "ok_pdf_text", label: "Bank statement PDF", category: "Bank statements" },
  { id: "bad_bank_balance_break", label: "Statement that does not tie out", category: "Bank statements" },
  { id: "ok_razorpay", label: "Razorpay settlement", category: "Settlements" },
  { id: "ok_tds", label: "Form 26AS", category: "Tax documents" },
  { id: "ok_tb_xlsx", label: "Trial balance XLSX", category: "Workpapers" },
] as const;
export type DemoSample = typeof samples[number];
export const categories = Array.from(new Set(samples.map(item => item.category)));
export const stages: Stage[] = ["detect", "parse", "normalise", "balance", "validate"];

export function fileProblem(files: ArrayLike<Pick<File, "name" | "size">>): string | undefined {
  const file = files[0];
  if (files.length !== 1 || !file?.size || !/\.(pdf|csv|xlsx)$/i.test(file.name)) {
    return "Choose one non-empty PDF, CSV or XLSX file.";
  }
  if (file.size >= 4 * 1024 * 1024) {
    return "This file is too large for the demo. Try a smaller file or sign in to the workspace.";
  }
}

export async function runDemo(
  selection: DemoSample | File,
  params: RunParams,
  signal: AbortSignal,
  onStage: (stage: Stage) => void,
): Promise<EngineDoc> {
  let file: File;
  if ("id" in selection) {
    const entry = (await getSamples()).find(sample => sample.id === selection.id);
    signal.throwIfAborted();
    if (!entry) throw new Error("Sample unavailable. Choose another sample or upload a file.");
    file = await fetchSampleFile(entry, signal);
  } else {
    file = selection;
  }
  // The sample CSV prints its opening. Send only the visitor's visible choices.
  for await (const event of runFiles([file], params, {}, signal)) {
    signal.throwIfAborted();
    if (event.type === "error") throw new Error(event.message);
    if (event.type === "stage") onStage(event.stage);
    if (event.type === "done") return event.doc;
  }
  throw new Error("No result was returned. Please try again.");
}
