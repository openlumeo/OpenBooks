"use client";

import { Archive, Download, RotateCw, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { authClient } from "@/lib/auth/client";
import { downloadText, fmtBytes } from "@/lib/format";
import {
  BUFFERED_DOWNLOAD_BYTES,
  fetchOriginal,
  fmtExpiry,
  loadSavedOriginals,
  originalUrl,
  type SavedList,
  type SavedOriginal,
} from "@/lib/workspace/saved-originals";

export function SavedOriginals() {
  const { data: session } = authClient.useSession();
  const [open, setOpen] = useState(false);
  if (process.env.NEXT_PUBLIC_OPENBOOKS_RETENTION_ENABLED !== "1" || !session?.user) return null;
  return (
    <>
      <button type="button" className="ob-maturity ob-saved-open" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Archive size={15} aria-hidden="true" />
        <span>Saved originals</span>
      </button>
      {open && <SavedDialog key={session.user.id} onClose={() => setOpen(false)} />}
    </>
  );
}

function SavedDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [list, setList] = useState<SavedList | null>(null);
  const [attempt, setAttempt] = useState(0);
  const title = useId();

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  useEffect(() => {
    const request = new AbortController();
    void loadSavedOriginals(request.signal).then((result) => {
      if (!request.signal.aborted) setList(result);
    });
    return () => request.abort();
  }, [attempt]);

  return (
    <dialog ref={dialog} className="ob-saved" aria-labelledby={title} onClose={onClose}>
      <header className="ob-saved-head">
        <h2 id={title} className="t-card-title">
          Saved originals
        </h2>
        <button type="button" className="icon-btn" aria-label="Close saved originals" onClick={() => dialog.current?.close()}>
          <X size={15} aria-hidden="true" />
        </button>
      </header>
      <p className="t-body-sm">Files you chose to keep are encrypted and deleted 30 days after upload.</p>
      <div aria-live="polite">
        {list === null && (
          <>
            <span className="sr-only">Loading saved originals</span>
            <div className="skeleton-run" aria-hidden="true">
              <div className="skeleton" style={{ width: "62%" }} />
              <div className="skeleton" style={{ width: "38%" }} />
            </div>
          </>
        )}
        {list !== null && list.state !== "ready" && (
          <div className="ob-saved-notice">
            <p className="t-body-sm" role="alert">
              {list.message}
            </p>
            {list.state !== "signed-out" && (
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => {
                  setList(null);
                  setAttempt((n) => n + 1);
                }}
              >
                <RotateCw size={14} aria-hidden="true" /> Try again
              </button>
            )}
          </div>
        )}
        {list?.state === "ready" && list.items.length === 0 && (
          <p className="t-body-sm">
            No saved originals. To keep a file, select “Keep these originals privately for 30 days” before you run it.
          </p>
        )}
        {list?.state === "ready" && list.items.length > 0 && (
          <ul className="ob-saved-list">
            {list.items.map((item) => (
              <SavedRow key={item.id} item={item} />
            ))}
          </ul>
        )}
      </div>
    </dialog>
  );
}

function SavedRow({ item }: { item: SavedOriginal }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function download() {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    try {
      const blob = await fetchOriginal(item.id, controller.signal);
      if (!controller.signal.aborted) downloadText(item.name, blob, "application/octet-stream");
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "The download failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="ob-saved-row">
      <div className="ob-saved-file">
        <span className="ob-saved-name">{item.name}</span>
        <span className="mono-label">
          {fmtBytes(item.size)} · {fmtExpiry(item.expires_at)}
        </span>
      </div>
      {item.size > BUFFERED_DOWNLOAD_BYTES ? (
        <a className="btn btn-ghost btn-xs" href={originalUrl(item.id)} download={item.name} aria-label={`Download ${item.name}`}>
          <Download size={14} aria-hidden="true" /> Download
        </a>
      ) : (
        <button type="button" className="btn btn-ghost btn-xs" disabled={busy} aria-label={`Download ${item.name}`} onClick={download}>
          <Download size={14} aria-hidden="true" /> {busy ? "Preparing…" : "Download"}
        </button>
      )}
      {error && (
        <p className="fix-note" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
