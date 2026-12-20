"use client";

import { useEffect, useState } from "react";
import { reviewRegion } from "@/lib/workspace/review";
import { RotateCw } from "lucide-react";
import { REVIEW_ACTIONS, reconcileCorrections, reviewReasonLabel, type ReviewRow } from "@/lib/workspace/review";
import type { RefusalCode } from "@/lib/types";

export function ReviewPanel({
  source, onAttach,
  code,
  message,
  available,
  disabled,
  onRerun,
}: {
  code: RefusalCode;
  source: File | undefined;
  onAttach: () => void;
  message: string;
  available: boolean;
  disabled: boolean;
  onRerun: () => void;
}) {
  const action = REVIEW_ACTIONS[code];
  const region = code === "LOW_CONFIDENCE" ? reviewRegion(message) : null;
  const [preview, setPreview] = useState("");
  const showImage = region?.page === 1 && source && /^image\/(png|jpeg)$/.test(source.type);
  useEffect(() => {
    if (!showImage || !source) return;
    const url = URL.createObjectURL(source);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [source, showImage]);
  const reason = reviewReasonLabel(code, message);
  const [open, setOpen] = useState(false);
  const [opening, setOpening] = useState("");
  const [closing, setClosing] = useState("");
  const [delta, setDelta] = useState("");
  const rows: ReviewRow[] = delta.trim() ? [{ id: "adj-1", label: "Proposed adjustment", delta }] : [];
  const check = opening.trim() && closing.trim() ? reconcileCorrections(opening, closing, rows) : null;

  return (
    <div className="review-panel" aria-label={`Review action for ${code}`}>
      <p className="review-panel-head">
        <strong>{action.title}</strong>
        {reason ? <span className="mono-label"> · {reason}</span> : null}
      </p>
      <p className="review-panel-line">
        <b>Need:</b> {action.operatorNeeds}
      </p>
      <p className="review-panel-line">
        <b>Release condition:</b> {action.releaseCondition}
      </p>
      {region && (
        <figure className="review-region">
          <div className="review-page">
            {showImage && preview && <img src={preview} alt="Original statement" />}
            <span style={{ left: region.left + "%", top: region.top + "%", width: region.width + "%", height: region.height + "%" }} />
          </div>
          <figcaption>Page {region.page} · {showImage ? "Check the highlighted cell" : "Cell location on the original page (diagram)"}</figcaption>
        </figure>
      )}
      <div className="review-panel-actions">
        <button type="button" className="btn btn-ghost btn-xs" disabled={disabled} onClick={onAttach}>Attach corrected file</button>
        <button type="button" className="btn btn-ghost btn-xs" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? "Hide check" : "Check reconciliation"}
        </button>
        {available && (
          <button type="button" className="btn btn-ghost btn-xs" disabled={disabled} onClick={onRerun}>
            <RotateCw size={13} aria-hidden="true" /> Rerun verification
          </button>
        )}
      </div>
      {open && (
        <div className="review-scratchpad">
          <p className="fix-note">
            Local check only — never approves a refused ledger. Re-run with a corrected source file to release.
          </p>
          <div className="review-fields">
            <label>
              <span>Opening</span>
              <input value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0.00" inputMode="decimal" />
            </label>
            <label>
              <span>Closing</span>
              <input value={closing} onChange={(e) => setClosing(e.target.value)} placeholder="0.00" inputMode="decimal" />
            </label>
            <label>
              <span>Net change (signed)</span>
              <input value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="+0.00 / -0.00" inputMode="decimal" />
            </label>
          </div>
          {check && (
            <p role="status" className={check.ok ? "review-status review-status--ok" : "review-status review-status--bad"}>
              {check.error
                ? check.error
                : check.ok
                  ? `Ties out at ${check.expectedClosing} (difference 0.00).`
                  : `Still mismatched: expected ${check.expectedClosing}, stated ${check.statedClosing} (diff ${check.difference}).`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
