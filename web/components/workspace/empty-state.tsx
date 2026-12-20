"use client";

import { ArrowUpRight, Paperclip } from "lucide-react";
import { fmtBytes } from "@/lib/format";
import { MAX_TEXT_FILE_BYTES } from "@/lib/guards";
import type { Formats } from "@/lib/types";
import { MAX_FILES } from "./composer-parts/problems";

export function EmptyState({ formats, onAttach, disabled, onSample }: {
  formats: Formats | null;
  onAttach: () => void;
  disabled: boolean;
  onSample?: () => void;
}) {
  return (
    <div className="ob-empty">
      <div className="ob-empty-head">
        <h1>Verify a <span>document</span></h1>
        <p>Check the numbers in a statement, settlement, tax document or workpaper. Trace each figure back to its source.</p>
        <div className="ob-empty-actions">
          <button type="button" className="btn btn-primary-landing btn-sm" onClick={onAttach} disabled={disabled}>
            <Paperclip size={15} aria-hidden="true" /> Attach files
          </button>
          {onSample && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onSample} disabled={disabled}>
              Try a sample <span aria-hidden="true">→</span>
            </button>
          )}
        </div>
        <div className="ob-empty-links">
          {formats && (
            <details className="ob-empty-formats">
              <summary>File limits</summary>
              <p>{formats.allowed_extensions.join(", ")}</p>
              <p>
                Up to {MAX_FILES} files and {fmtBytes(formats.max_bytes)} per run.
                Text files may be up to {fmtBytes(Math.min(MAX_TEXT_FILE_BYTES, formats.max_bytes))} each.
              </p>
            </details>
          )}
          <a href="/get-started">Connect an agent <ArrowUpRight size={13} aria-hidden="true" /></a>
          <a href="/docs">Docs</a>
        </div>
      </div>
    </div>
  );
}
