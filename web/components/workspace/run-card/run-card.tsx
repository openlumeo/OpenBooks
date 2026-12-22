"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, Copy, Download, Paperclip, RotateCw } from "lucide-react";
import { downloadText, fmtBytes, jsonFileName } from "@/lib/format";
import { fixesFor, refusalMeaningFor } from "@/lib/stages";
import { recallFile } from "@/lib/session-files";
import type { FileRun, RunParams, RunTurn } from "@/lib/types";
import { StageTrail } from "./stage-trail";
import { DataTab } from "./data-tab";
import { AssertionsTab } from "./assertions-tab";
import { EvidenceTab } from "./evidence-tab";
import { JsonTab, docText } from "./json-tab";
import { RefusalFix } from "./refusal-fix";
import { ReviewPanel } from "./review-panel";
import { ModelReading } from "./model-reading";
import { readingKey } from "./model-reading-request";

type Tab = "data" | "checks" | "evidence" | "json";
const TABS: { id: Tab; label: string }[] = [
  { id: "checks", label: "Checks" },
  { id: "data", label: "Data" },
  { id: "evidence", label: "Evidence" },
  { id: "json", label: "JSON" },
];

export function RunCard({
  id,
  file,
  run,
  recoveryDisabled,
  onRerun,
  onAttach,
}: {
  id: string;
  file: FileRun;
  run: RunTurn;
  recoveryDisabled: boolean;
  onRerun: (index: number, p: RunParams) => void;
  onAttach: () => void;
}) {
  const doc = file.doc;
  const [tabOverride, setTabOverride] = useState<Tab | null>(null);
  const tab = tabOverride ?? (doc?.status === "ok" && doc.data.transactions.length <= 5000 ? "data" : "checks");
  const [record, setRecord] = useState("batch-1");
  const [pages, setPages] = useState<Record<string, number>>({});
  const [copied, setCopied] = useState(false);
  const base = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const sourceFile = recallFile(run.sourceTurnId, file.index);
  const available = !!sourceFile;

  const onTabKey = (e: KeyboardEvent, i: number) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + TABS.length) % TABS.length;
    setTabOverride(TABS[n]!.id);
    tabRefs.current[n]?.focus();
  };

  const sha = doc?.status === "ok" ? doc.file.sha256 : doc?.status === "refused" ? doc.error.file_sha256 : null;

  return (
    <article
      id={id}
      tabIndex={-1}
      className={`run-card${doc?.status === "refused" ? " run-card--refused" : ""}`}
      aria-label={`${file.name}: ${verdictWord(file)}`}
    >
      <header className="run-card-head">
        <h3 className="run-card-name">{file.name}</h3>
        <Verdict file={file} />
        <div className="run-card-meta">
          <span className="meta-item">{fmtBytes(file.size)}</span>
          {doc?.status === "ok" && (
            <>
              <span className="meta-item">
                <b>{doc.file.detected_format}</b>
              </span>
              <span className="meta-item">
                <b>{doc.file.layout_version}</b>
              </span>
              <span className="meta-item">
                method <b>{doc.file.method}</b>
              </span>
              {doc.file.model && (
                <span
                  className="meta-item"
                  title={`Cross-checked by weights ${doc.file.model.weights_sha256} with calibration ${doc.file.model.calibration_sha256}`}
                >
                  model <b>{doc.file.model.weights_sha256.slice(0, 12)}</b>
                </span>
              )}
            </>
          )}
          {sha && (
            <button
              type="button"
              className="copy-inline"
              title={`sha256 ${sha} (copy)`}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(sha);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1400);
                } catch {
                  setCopied(false);
                }
              }}
            >
              sha256 {sha.slice(0, 12)} {copied ? <Check size={12} /> : <Copy size={12} />}
              <span className="sr-only">{copied ? "copied" : "copy full hash"}</span>
            </button>
          )}
        </div>
      </header>

      <StageTrail file={file} error={file.state === "interrupted" ? run.error : undefined} />

      <div className="run-card-body">
        {!doc && file.state !== "interrupted" && (
          <div aria-live="polite" className="panel">
            <span className="t-body-sm">
              {file.state === "queued" ? "Waiting for the files before it." : "Reading and checking this file."}
            </span>
            <div className="skeleton-run" aria-hidden="true">
              <div className="skeleton" style={{ width: "62%" }} />
              <div className="skeleton" style={{ width: "38%" }} />
            </div>
          </div>
        )}

        {file.state === "interrupted" && (
          <div className="interrupted-recovery">
            <p className="fix-note">
              {available
                ? "The run stopped before this file finished. Retry with the same settings."
                : "The run stopped before this file finished. Attach the original file again to retry."}
            </p>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              disabled={recoveryDisabled}
              onClick={() => (available ? onRerun(file.index, {}) : onAttach())}
            >
              {available ? <RotateCw size={14} /> : <Paperclip size={14} />}
              {available ? "Retry file" : "Attach original file"}
            </button>
          </div>
        )}

        {doc?.status === "refused" && (
          <div id={`${id}-refusal`} tabIndex={-1} className="refusal">
            <p className="refusal-meaning">{refusalMeaningFor(doc.error.code, doc.error.message)}</p>
            <p className="refusal-msg">{doc.error.message}</p>
            {fixesFor(doc.error.message).length > 0 && (
              <RefusalFix
                fields={fixesFor(doc.error.message)}
                available={available}
                disabled={recoveryDisabled}
                onRerun={(p) => onRerun(file.index, p)}
                onAttach={onAttach}
              />
            )}
            <ReviewPanel
              key={doc.error.file_sha256 + doc.error.message}
              source={sourceFile}
              onAttach={onAttach}
              code={doc.error.code}
              message={doc.error.message}
              available={available}
              disabled={recoveryDisabled}
              onRerun={() => onRerun(file.index, {})}
            />
          </div>
        )}

        {doc?.status === "ok" && (
          <>
            <p className="checks-line">
              <span>
                <strong>
                  {doc.assertions.filter((a) => a.passed).length} of {doc.assertions.length}
                </strong>{" "}
                checks tie out
              </span>
              <span>{doc.assertions.filter((a) => a.independent).length} independent of the parser</span>
              <span>{doc.data.transactions.length} rows</span>
            </p>
            <div role="tablist" aria-label={`${file.name} result`} className="tabs">
              {TABS.map((t, i) => (
                <button
                  key={t.id}
                  ref={(el) => {
                    tabRefs.current[i] = el;
                  }}
                  role="tab"
                  data-tab={t.id}
                  type="button"
                  id={`${base}-tab-${t.id}`}
                  aria-controls={`${base}-panel-${t.id}`}
                  aria-selected={tab === t.id}
                  tabIndex={tab === t.id ? 0 : -1}
                  className="tab"
                  onClick={() => setTabOverride(t.id)}
                  onKeyDown={(e) => onTabKey(e, i)}
                >
                  {t.label}
                  {t.id === "checks" && <span className="tab-count">{doc.assertions.length}</span>}
                </button>
              ))}
            </div>
            <div role="tabpanel" id={`${base}-panel-${tab}`} aria-labelledby={`${base}-tab-${tab}`}>
              {tab === "data" && (
                <DataTab
                  doc={doc}
                  pages={pages}
                  onPage={(batchId, page) => setPages((prev) => ({ ...prev, [batchId]: page }))}
                  onPick={(id) => {
                    setRecord(id);
                    setTabOverride("evidence");
                    tabRefs.current[TABS.findIndex((t) => t.id === "evidence")]?.focus();
                  }}
                />
              )}
              {tab === "checks" && <AssertionsTab assertions={doc.assertions} />}
              {tab === "evidence" && <EvidenceTab doc={doc} record={record} onRecord={setRecord} />}
              {tab === "json" && <JsonTab doc={doc} name={file.name} />}
            </div>
          </>
        )}

        {doc && sourceFile && /\.(pdf|png|jpe?g)$/i.test(sourceFile.name) && (
          <ModelReading
            key={readingKey(sourceFile, file.index)}
            file={sourceFile}
            params={file.params}
            disabled={recoveryDisabled}
          />
        )}

        {doc && (
          <div className="run-card-foot">
            <span className="mono-label">{doc.schema_version}</span>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => downloadText(jsonFileName(file.name), docText(doc))}
            >
              <Download size={14} /> {doc.status === "ok" ? "Download JSON" : "Download refusal"}
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

function verdictWord(f: FileRun): string {
  if (f.doc?.status === "ok") return "released";
  if (f.doc?.status === "refused") return `refused, ${f.doc.error.code}`;
  if (f.state === "interrupted") return "interrupted";
  return f.state === "queued" ? "queued" : "processing";
}

function Verdict({ file }: { file: FileRun }) {
  const doc = file.doc;
  if (doc?.status === "ok") {
    return (
      <span className="verdict verdict--ok">
        <Check size={13} strokeWidth={2.25} aria-hidden="true" /> Released
      </span>
    );
  }
  if (doc?.status === "refused") {
    return (
      <span className="verdict verdict--bad">
        <span className="dot" aria-hidden="true" /> Refused · {doc.error.code}
      </span>
    );
  }
  return (
    <span className="verdict verdict--pending">
      {file.state === "running" && <span className="dot dot--live" aria-hidden="true" />}
      {file.state === "interrupted" ? "Interrupted" : file.state === "queued" ? "Queued" : "Checking"}
    </span>
  );
}
