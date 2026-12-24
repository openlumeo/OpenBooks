"use client";

import { useEffect, useRef, useState } from "react";
import { predictRoles } from "@/lib/engine-client";
import type { RolesDoc, RunParams } from "@/lib/types";
import { runReading } from "./model-reading-request";

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

export function ReadingProgress({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="t-body-sm">
      <p role="status">Reading words and predicting roles. Scanned images can take a few minutes.</p>
      <button type="button" className="btn btn-ghost btn-xs" onClick={onCancel}>
        Cancel reading
      </button>
    </div>
  );
}

export function ModelReading({ file, params, disabled }: { file: File; params: RunParams; disabled: boolean }) {
  const [reading, setReading] = useState<RolesDoc>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [uncertainOnly, setUncertainOnly] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  async function inspect() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(undefined);
    const outcome = await runReading(controller, (signal) => predictRoles(file, params, signal));
    request.current = null;
    setLoading(false);
    if (outcome.status === "ok") setReading(outcome.value);
    if (outcome.status === "failed") setError(outcome.message);
  }

  return (
    <details className="panel">
      <summary>Model reading</summary>
      <p className="t-body-sm">
        Inspect the words and roles the model read. The statement checks determine whether the file is released.
      </p>
      {!reading && (
        <button type="button" className="btn btn-ghost btn-xs" disabled={disabled || loading} onClick={inspect}>
          {error ? "Retry model reading" : "Read with model"}
        </button>
      )}
      {loading && <ReadingProgress onCancel={() => request.current?.abort()} />}
      {error && <p role="alert">{error}</p>}
      {reading && (
        <>
          <p role="status" className="checks-line">
            <span>
              {reading.method === "ocr"
                ? /\.(png|jpe?g|webp|tiff?)$/i.test(file.name)
                  ? "OCR (image input)"
                  : "OCR"
                : /\.pdf$/i.test(file.name)
                  ? "PDF text"
                  : /\.(png|jpe?g|webp|tiff?)$/i.test(file.name)
                    ? "Image input (method unspecified)"
                    : "Extracted text"}{" "}
              · {reading.summary.tokens} words
            </span>
            <span>
              {reading.summary.abstained} uncertain from model ({percent(reading.summary.abstain_rate)})
            </span>
            {reading.layout && reading.layout.resolved_abstentions > 0 && (
              <span>{reading.layout.resolved_abstentions} assigned by checked layout</span>
            )}
            <span>
              {reading.summary.inference_ms} ms inference · {reading.summary.device}
            </span>
          </p>
          {reading.pages.length === 0 && <p>No readable words found.</p>}
          {reading.pages.length > 0 && (() => {
            const pageTokens = reading.pages[pageIndex]?.tokens ?? [];
            const visibleTokens = uncertainOnly ? pageTokens.filter((token) => token.abstained) : pageTokens;
            return (
            <>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, marginBottom: 8 }}>
                <label>
                  Page{" "}
                  <select value={pageIndex} onChange={(e) => setPageIndex(Number(e.target.value))}>
                    {reading.pages.map((page, i) => (
                      <option key={page.page} value={i}>
                        {page.page}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  aria-pressed={uncertainOnly}
                  onClick={() => setUncertainOnly((prev) => !prev)}
                >
                  {uncertainOnly ? "Showing uncertain only" : "Filter uncertain only"}
                </button>
                <span className="t-body-sm">
                  {visibleTokens.length} of {pageTokens.length} words shown
                </span>
              </div>
              {visibleTokens.length === 0 ? (
                <p className="t-body-sm">No uncertain words on this page.</p>
              ) : (
              <div style={{ maxHeight: 320, overflow: "auto" }}>
                <table style={{ width: "100%", textAlign: "left" }}>
                  <thead>
                    <tr>
                      <th>Word</th>
                      <th>Model role</th>
                      <th>Checked layout role</th>
                      <th>Value type</th>
                      <th>OCR confidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleTokens.map((token, i) => (
                      <tr key={i}>
                        <td>
                          {token.text}
                          {token.ocr_text && <small> (OCR read {token.ocr_text})</small>}
                        </td>
                        <td>
                          {token.abstained
                            ? `Uncertain (${token.role_set.join(", ") || "no candidates"})`
                            : token.role_set[0]}
                        </td>
                        <td>{token.layout_role ?? "—"}</td>
                        <td>{token.type_set.join(", ") || "Uncertain"}</td>
                        <td>{token.ocr_confidence == null ? "—" : percent(token.ocr_confidence)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              )}
            </>
            );
          })()}
        </>
      )}
    </details>
  );
}
