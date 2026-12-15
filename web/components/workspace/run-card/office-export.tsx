"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { downloadText } from "@/lib/format";
import type { ReleasedDoc, RunParams } from "@/lib/types";

type OfficeFormat = "docx" | "xlsx" | "pptx" | "ods" | "sap" | "tally";

export function OfficeExport({ doc, file, params }: { doc: ReleasedDoc; file: File; params: RunParams }) {
  const [format, setFormat] = useState<OfficeFormat>("xlsx");
  const [bank, setBank] = useState("");
  const [clearing, setClearing] = useState("");
  const [currency, setCurrency] = useState("");
  const accounting = format === "sap" || format === "tally";
  const ext = format === "sap" ? "csv" : format === "tally" ? "xml" : format;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function exportFile() {
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("params", JSON.stringify({ doc, params, format, mapping: accounting ? { bank, clearing, currency } : undefined }));
      const response = await fetch("/api/office-export", { method: "POST", body: form });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(typeof body?.message === "string" ? body.message : "Document export failed.");
      }
      downloadText(`${file.name.replace(/\.[^.]+$/, "") || "openbooks"}.${ext}`, await response.blob(), "application/octet-stream");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Document export failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Document export format" value={format} disabled={busy}
        onChange={(event) => setFormat(event.target.value as OfficeFormat)}>
        <option value="xlsx">Excel</option>
        <option value="docx">Word</option>
        <option value="pptx">PowerPoint</option>
        <option value="ods">OpenOffice Calc · ODS</option>
        <option value="sap">SAP Business One · mapped CSV</option>
        <option value="tally">TallyPrime · voucher XML</option>
      </select>
      {accounting && <label>Company currency <input size={3} maxLength={3} value={currency}
        onChange={e => setCurrency(e.target.value.toUpperCase())} /></label>}
      {format === "tally" && <>
        <label>Bank ledger <input value={bank} onChange={e => setBank(e.target.value)} /></label>
        <label>Clearing ledger <input value={clearing} onChange={e => setClearing(e.target.value)} /></label>
        <small>Review vouchers before import. Importing twice can duplicate entries.</small>
      </>}
      <button type="button" className="btn btn-ghost btn-xs" disabled={busy} onClick={exportFile}>
        <Download size={14} /> {busy ? "Verifyingâ€¦" : "Download"}
      </button>
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
