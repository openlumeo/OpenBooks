"use client";

import { useId, useMemo, useState } from "react";
import type { Evidence, ReleasedDoc } from "@/lib/types";

const METHOD_LABEL: Record<string, string> = {
  parser: "Parser (structured file)",
  pdf_text: "PDF text layer",
  ocr: "OCR",
  "pdf_text+model": "PDF text layer, model cross-checked",
  "ocr+model": "OCR, model cross-checked",
};

export const LOW_CONFIDENCE_THRESHOLD = 0.8;

export type EvidenceFlag = "low_confidence" | "missing_provenance";

export function evidenceFlags(e: Evidence): EvidenceFlag[] {
  const flags: EvidenceFlag[] = [];
  if (typeof e.confidence === "number" && Number.isFinite(e.confidence) && e.confidence < LOW_CONFIDENCE_THRESHOLD) {
    flags.push("low_confidence");
  }
  if (e.page == null && e.row == null && e.bbox == null) {
    flags.push("missing_provenance");
  }
  return flags;
}

export function recordIdForKey(key: string): string {
  const dot = key.indexOf(".");
  return dot === -1 ? key : key.slice(0, dot);
}

export function listEvidenceRecords(evidence: Record<string, Evidence>): string[] {
  const ids = new Set<string>();
  for (const k of Object.keys(evidence)) ids.add(recordIdForKey(k));
  return [...ids].sort((a, b) =>
    a.startsWith("batch") === b.startsWith("batch") ? a.localeCompare(b) : a.startsWith("batch") ? -1 : 1,
  );
}

export type NormalizedBox = {
  key: string;
  record: string;
  field: string;
  x: number;
  y: number;
  w: number;
  h: number;
  raw: [number, number, number, number];
  lowConfidence: boolean;
};

export type CoordinateFrame = {
  page: number | null;
  width: number;
  height: number;
  boxes: NormalizedBox[];
};

function isFiniteBox(bbox: Evidence["bbox"]): bbox is [number, number, number, number] {
  return !!bbox && bbox.length === 4 && bbox.every((n) => typeof n === "number" && Number.isFinite(n));
}

export function pagesWithBoxes(evidence: Record<string, Evidence>): number[] {
  const pages = new Set<number>();
  for (const e of Object.values(evidence)) {
    if (e.page != null && isFiniteBox(e.bbox)) pages.add(e.page);
  }
  return [...pages].sort((a, b) => a - b);
}

export function buildCoordinateFrame(evidence: Record<string, Evidence>, page: number | null): CoordinateFrame {
  const boxes: NormalizedBox[] = [];
  let maxX = 0;
  let maxY = 0;

  for (const [key, e] of Object.entries(evidence)) {
    if (e.page !== page || !isFiniteBox(e.bbox)) continue;
    const [x0, y0, x1, y1] = e.bbox;
    const minX = Math.min(x0, x1);
    const minY = Math.min(y0, y1);
    const boxMaxX = Math.max(x0, x1);
    const boxMaxY = Math.max(y0, y1);
    const record = recordIdForKey(key);
    const field = key.startsWith(`${record}.`) ? key.slice(record.length + 1) : key;
    boxes.push({
      key,
      record,
      field,
      x: minX,
      y: minY,
      w: Math.max(boxMaxX - minX, 0),
      h: Math.max(boxMaxY - minY, 0),
      raw: e.bbox,
      lowConfidence: evidenceFlags(e).includes("low_confidence"),
    });
    if (boxMaxX > maxX) maxX = boxMaxX;
    if (boxMaxY > maxY) maxY = boxMaxY;
  }

  return {
    page,
    width: maxX > 0 ? maxX : 1,
    height: maxY > 0 ? maxY : 1,
    boxes,
  };
}

export function resolveActivePage({
  overridePage,
  selectedPage,
  hasSelection,
  boxPages,
}: {
  overridePage: number | null;
  selectedPage: number | null | undefined;
  hasSelection: boolean;
  boxPages: number[];
}): number | null {
  if (overridePage != null && boxPages.includes(overridePage)) return overridePage;
  if (hasSelection) return selectedPage ?? null;
  return boxPages[0] ?? null;
}

export function pageOptionsFor(boxPages: number[], activePage: number | null): number[] {
  if (activePage == null || boxPages.includes(activePage)) return boxPages;
  return [...boxPages, activePage].sort((a, b) => a - b);
}

function fmtBox(bbox: [number, number, number, number]): string {
  return bbox.map((v) => Math.round(v * 10) / 10).join(", ");
}

export function EvidenceTab({
  doc,
  record,
  onRecord,
}: {
  doc: ReleasedDoc;
  record: string;
  onRecord: (id: string) => void;
}) {
  const recordId = useId();
  const pageSelectId = useId();
  const sha = doc.file.sha256;

  // Scope local selection and page override strictly to the current file hash so stale state never leaks across docs.
  const [selection, setSelection] = useState<{ sha: string; key: string | null }>({ sha, key: null });
  const [pageOverride, setPageOverride] = useState<{ sha: string; page: number | null }>({ sha, page: null });

  const records = useMemo(() => listEvidenceRecords(doc.evidence), [doc.evidence]);
  const current = records.includes(record) ? record : (records[0] ?? "");
  const fields = useMemo(
    () => Object.entries(doc.evidence).filter(([k]) => k.startsWith(`${current}.`)),
    [doc.evidence, current],
  );

  const selectedKey =
    selection.sha === sha && selection.key && doc.evidence[selection.key] && selection.key.startsWith(`${current}.`)
      ? selection.key
      : (fields[0]?.[0] ?? null);
  const selectedEntry = selectedKey ? doc.evidence[selectedKey] : undefined;
  const selectedFlags = selectedEntry ? evidenceFlags(selectedEntry) : [];
  const selectedFieldName =
    selectedKey && selectedKey.startsWith(`${current}.`) ? selectedKey.slice(current.length + 1) : selectedKey ?? "";

  const boxPages = useMemo(() => pagesWithBoxes(doc.evidence), [doc.evidence]);
  const activePage = resolveActivePage({
    overridePage: pageOverride.sha === sha ? pageOverride.page : null,
    selectedPage: selectedEntry?.page,
    hasSelection: selectedEntry !== undefined,
    boxPages,
  });
  const pageOptions = pageOptionsFor(boxPages, activePage);

  const frame = useMemo(() => buildCoordinateFrame(doc.evidence, activePage), [doc.evidence, activePage]);
  const padX = frame.width * 0.04;
  const padY = frame.height * 0.04;
  const viewBox = `${-padX} ${-padY} ${frame.width + padX * 2} ${frame.height + padY * 2}`;
  const strokeUnit = Math.max(frame.width, frame.height) * 0.004;

  const selectField = (key: string, entry: Evidence) => {
    setSelection({ sha, key });
    setPageOverride({ sha, page: entry.page });
  };

  return (
    <div className="panel" style={{ display: "grid", gap: 14 }}>
      <div className="evidence-pick">
        <label htmlFor={recordId} className="mono-label">
          Record
        </label>
        <select
          id={recordId}
          className="field"
          value={current}
          onChange={(e) => {
            onRecord(e.target.value);
            setSelection({ sha, key: null });
          }}
        >
          {records.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <span className="t-body-sm">Click a field to inspect its source provenance and bounding box.</span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.35fr) minmax(260px, 0.9fr)",
          gap: 16,
          alignItems: "start",
        }}
      >
        <div className="ledger-wrap" role="region" tabIndex={0} aria-label="Source evidence">
          <table className="kv">
            <thead>
              <tr>
                <th scope="col">Field</th>
                <th scope="col">Raw text</th>
                <th scope="col">Page</th>
                <th scope="col">Row</th>
                <th scope="col">Method</th>
                <th scope="col">Confidence</th>
              </tr>
            </thead>
            <tbody>
              {fields.map(([k, e]) => {
                const isSelected = k === selectedKey;
                const flags = evidenceFlags(e);
                const fieldName = k.slice(current.length + 1);
                return (
                  <tr
                    key={k}
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => selectField(k, e)}
                    style={{
                      cursor: "pointer",
                      background: isSelected ? "color-mix(in srgb, var(--accent) 11%, transparent)" : undefined,
                    }}
                  >
                    <td
                      className="n"
                      style={{
                        borderLeft: isSelected ? "2px solid var(--accent)" : "2px solid transparent",
                      }}
                    >
                      <button
                        type="button"
                        className="evidence-field-button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          selectField(k, e);
                        }}
                        style={{
                          color: isSelected ? "var(--text)" : undefined,
                          fontWeight: isSelected ? 600 : undefined,
                        }}
                      >
                        <span>{fieldName}</span>
                        {flags.includes("low_confidence") && (
                          <span className="tag tag--bad" style={{ fontSize: 10, padding: "2px 6px" }}>
                            Low confidence
                          </span>
                        )}
                        {flags.includes("missing_provenance") && (
                          <span className="tag" style={{ fontSize: 10, padding: "2px 6px" }}>
                            Missing provenance
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="raw">{e.raw_text || "—"}</td>
                    <td className="n">{e.page ?? "—"}</td>
                    <td className="n">{e.row ?? "—"}</td>
                    <td>{METHOD_LABEL[e.method] ?? e.method}</td>
                    <td className="n">{e.confidence != null ? e.confidence.toFixed(4) : "—"}</td>
                  </tr>
                );
              })}
              {fields.length === 0 && (
                <tr>
                  <td colSpan={6} className="t-body-sm">
                    No evidence recorded for this record.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <aside
          aria-label="Field provenance inspector"
          style={{
            border: "1px solid var(--hairline-soft)",
            borderRadius: 10,
            background: "var(--surface)",
            padding: 12,
            display: "grid",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "grid", gap: 2 }}>
              <span className="mono-label">Coordinate frame</span>
              <span className="t-body-sm" style={{ fontSize: 11.5, color: "var(--text-faint)" }}>
                sha256 {sha.slice(0, 12)}
                {activePage != null ? ` · page ${activePage}` : ""}
              </span>
            </div>
            {pageOptions.length > 1 && (
              <label htmlFor={pageSelectId} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span className="mono-label">Page</span>
                <select
                  id={pageSelectId}
                  className="field"
                  style={{ padding: "4px 8px", width: "auto" }}
                  value={activePage ?? ""}
                  onChange={(e) => setPageOverride({ sha, page: Number(e.target.value) })}
                >
                  {pageOptions.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div
            style={{
              border: "1px solid var(--hairline-soft)",
              borderRadius: 6,
              background: "var(--surface-2, var(--bg))",
              minHeight: 160,
              display: "grid",
              placeItems: "center",
              padding: 8,
            }}
          >
            {frame.boxes.length > 0 ? (
              <svg
                aria-hidden="true"
                viewBox={viewBox}
                preserveAspectRatio="xMidYMid meet"
                style={{ width: "100%", height: "auto", maxHeight: 280, display: "block" }}
              >
                <rect
                  x={0}
                  y={0}
                  width={frame.width}
                  height={frame.height}
                  fill="none"
                  stroke="var(--hairline-soft)"
                  strokeWidth={strokeUnit}
                  strokeDasharray={`${strokeUnit * 3} ${strokeUnit * 2}`}
                />
                {frame.boxes.map((b) => {
                  const active = b.key === selectedKey;
                  const strokeColor = b.lowConfidence ? "var(--unmatched)" : "var(--accent)";
                  return (
                    <rect
                      key={b.key}
                      x={b.x}
                      y={b.y}
                      width={Math.max(b.w, strokeUnit * 2)}
                      height={Math.max(b.h, strokeUnit * 2)}
                      fill={
                        active
                          ? `color-mix(in srgb, ${strokeColor} 22%, transparent)`
                          : "color-mix(in srgb, var(--text-faint) 8%, transparent)"
                      }
                      stroke={active ? strokeColor : "var(--text-faint)"}
                      strokeWidth={active ? strokeUnit * 1.8 : strokeUnit * 0.7}
                      style={{ cursor: "pointer" }}
                      onClick={() => {
                        if (b.record !== current) onRecord(b.record);
                        setSelection({ sha, key: b.key });
                      }}
                    >
                      <title>{`${b.key}: [${fmtBox(b.raw)}]`}</title>
                    </rect>
                  );
                })}
              </svg>
            ) : (
              <p className="t-body-sm" style={{ textAlign: "center", padding: "16px 8px", color: "var(--text-faint)" }}>
                No bounding box coordinates on this page.
              </p>
            )}
          </div>

          {selectedEntry && (
            <div style={{ display: "grid", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span className="mono-label" style={{ color: "var(--text)" }}>
                  {selectedFieldName}
                </span>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {selectedFlags.includes("low_confidence") && (
                    <span className="tag tag--bad" style={{ fontSize: 10, padding: "2px 6px" }}>
                      Low confidence
                    </span>
                  )}
                  {selectedFlags.includes("missing_provenance") && (
                    <span className="tag" style={{ fontSize: 10, padding: "2px 6px" }}>
                      Missing provenance
                    </span>
                  )}
                </div>
              </div>

              <div
                className="t-body-sm"
                style={{
                  fontFamily: "var(--font-mono)",
                  color: "var(--text)",
                  background: "var(--surface-2, var(--bg))",
                  border: "1px solid var(--hairline-soft)",
                  borderRadius: 6,
                  padding: "6px 8px",
                  overflowWrap: "anywhere",
                }}
              >
                {selectedEntry.raw_text || "—"}
              </div>

              <dl
                style={{
                  display: "grid",
                  gridTemplateColumns: "auto minmax(0, 1fr)",
                  gap: "4px 10px",
                  margin: 0,
                  fontSize: 12,
                }}
              >
                <dt className="mono-label">Page</dt>
                <dd style={{ margin: 0, fontFamily: "var(--font-mono)" }}>{activePage ?? "—"}</dd>
                <dt className="mono-label">Row</dt>
                <dd style={{ margin: 0, fontFamily: "var(--font-mono)" }}>{selectedEntry.row ?? "—"}</dd>
                <dt className="mono-label">Method</dt>
                <dd style={{ margin: 0 }}>{METHOD_LABEL[selectedEntry.method] ?? selectedEntry.method}</dd>
                <dt className="mono-label">Box</dt>
                <dd style={{ margin: 0, fontFamily: "var(--font-mono)" }}>
                  {isFiniteBox(selectedEntry.bbox) ? fmtBox(selectedEntry.bbox) : "—"}
                </dd>
                <dt className="mono-label">Confidence</dt>
                <dd style={{ margin: 0, fontFamily: "var(--font-mono)" }}>
                  {selectedEntry.confidence != null ? selectedEntry.confidence.toFixed(4) : "Not reported"}
                </dd>
              </dl>

              <p className="t-body-sm" style={{ margin: 0, fontSize: 11.5, color: "var(--text-faint)" }}>
                Confidence is advisory only; release is determined by independent balance assertions.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
