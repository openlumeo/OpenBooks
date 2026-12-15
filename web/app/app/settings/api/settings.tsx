"use client";

import { useEffect, useState } from "react";
import styles from "./settings.module.css";

type Key = { id: string; name: string; prefix: string; last_used_at: string | null };
type Billing = { month: string; calls: number; quota: number; remaining: number; resets_at: string };
type ApiError = Error & { requestId?: string; status?: number };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch("/api/v1/" + path, { cache: "no-store", ...init });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const error = new Error(body?.message || "API settings are unavailable. Try again.") as ApiError;
    error.requestId = response.headers.get("request-id") ?? response.headers.get("x-request-id") ?? undefined;
    error.status = response.status;
    throw error;
  }
  return response.json();
}

export function ApiSettings() {
  const [keys, setKeys] = useState<Key[]>([]);
  const [billing, setBilling] = useState<Billing>();
  const [name, setName] = useState("");
  const [secret, setSecret] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setBusy(true);
    setError("");
    Promise.all([
      request<{ keys: Key[] }>("keys", { signal }),
      request<Billing>("billing", { signal }),
    ]).then(([list, summary]) => {
      if (signal.aborted) return;
      setKeys(list.keys);
      setBilling(summary);
    }).catch((err) => {
      if (!signal.aborted) {
        const failure = err as ApiError;
        const message = failure instanceof Error ? failure.message : "Could not load keys and usage.";
        setError(failure.requestId ? `${message} (HTTP ${failure.status ?? "error"}; request ID: ${failure.requestId})` : message);
      }
    }).finally(() => { if (!signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [refresh]);

  async function changeKey(id?: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (id) {
        await request("keys/" + encodeURIComponent(id), { method: "DELETE" });
        setKeys(previous => previous.filter(item => item.id !== id));
        setMessage("Key revoked.");
      } else {
        const created = await request<Key & { key: string }>("keys", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim() }),
        });
        setSecret(created.key);
        setKeys(previous => [{ id: created.id, prefix: created.prefix, name: created.name, last_used_at: null }, ...previous]);
        setName("");
        setMessage("Key created. Save it now. You won’t see it again.");
      }
      setConfirm("");
    } catch (err) {
      const failure = err as ApiError;
      const message = failure instanceof Error ? failure.message : "Could not confirm the change. Refresh before retrying.";
      setError(failure.requestId ? `${message} (HTTP ${failure.status ?? "error"}; request ID: ${failure.requestId})` : message);
    } finally { setBusy(false); }
  }

  return (
    <>
      <div role="status">{busy ? "Updating API settings…" : message}</div>
      {error && <div role="alert">{error}</div>}
      <button disabled={busy} onClick={() => setRefresh(n => n + 1)}>Refresh usage and keys</button>
      {billing && <section>
        <h2>Usage · {billing.month}</h2>
        <p><strong>{billing.calls} of {billing.quota}</strong> runs accepted · {billing.remaining} remaining</p>
        <progress aria-label="Monthly calls" max={billing.quota} value={billing.calls} />
        <p>Resets {billing.resets_at.slice(0, 10)} UTC. No charges apply. A run counts when the engine accepts it, even if a later check refuses the document.</p>
      </section>}
      {billing && <section>
        <h2>Access keys</h2>
        {secret ? <div className={styles.row}>
          <label>One-time key<input readOnly autoComplete="off" value={secret} onFocus={e => e.target.select()} /></label>
          <button onClick={async () => {
            try { await navigator.clipboard.writeText(secret); setMessage("Copied. Store your key securely."); }
            catch { setMessage("Select the key and copy it manually."); }
          }}>Copy key</button>
          <button onClick={() => { setSecret(""); setMessage(""); }}>Done</button>
        </div> : <form className={styles.row} onSubmit={e => { e.preventDefault(); if (!busy && name.trim()) void changeKey(); }}>
          <label>Key name<input required maxLength={64} placeholder="Month-end importer" value={name} onChange={e => setName(e.target.value)} /></label>
          <button disabled={busy || !name.trim()}>Create key</button>
        </form>}
        {!keys.length && <p>No active keys.</p>}
        {keys.map(item => <div key={item.id} className={styles.row}>
          <div><strong>{item.name}</strong> · <code>{item.prefix}…</code>
            <p>{item.last_used_at ? "Last used " + new Date(item.last_used_at).toLocaleString() : "Never used"}</p>
          </div>
          {confirm === item.id ? <>
            <button disabled={busy} onClick={() => changeKey(item.id)}>Revoke permanently</button>
            <button disabled={busy} onClick={() => setConfirm("")}>Cancel</button>
          </> : <button disabled={busy || !!secret} aria-label={"Revoke " + item.name} onClick={() => setConfirm(item.id)}>Revoke</button>}
        </div>)}
      </section>}
    </>
  );
}
