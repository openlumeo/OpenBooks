"use client";

import { useEffect, useId, useRef, useState, type Ref } from "react";
import styles from "./settings.module.css";
import { keysAfterCreate } from "./key-list";

type Key = {
  id: string;
  name: string;
  prefix: string;
  created_at?: string | null;
  last_used_at: string | null;
};

type Billing = {
  month: string;
  calls: number;
  quota: number;
  remaining: number;
  resets_at: string;
};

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

function formatApiError(err: unknown, fallback: string): string {
  const failure = err as ApiError;
  const msg = failure instanceof Error ? failure.message : fallback;
  if (failure.requestId) {
    return `${msg} (HTTP ${failure.status ?? "error"}; request ID: ${failure.requestId})`;
  }
  if (failure.status) {
    return `${msg} (HTTP ${failure.status})`;
  }
  return msg;
}

function formatTimestamp(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString();
}

export function ErrorBanner({ message, busy, onRefresh }: { message: string; busy: boolean; onRefresh?: () => void }) {
  return (
    <div role="alert" className={styles.bannerError}>
      {message}
      {onRefresh && (
        <>
          {" "}
          <button type="button" disabled={busy} onClick={onRefresh}>
            Refresh
          </button>
        </>
      )}
    </div>
  );
}

export function QuotaPolicy() {
  return (
    <>
      <p>No charges apply.</p>
      <p>
        An HTTP <strong>2xx</strong> response means the run was <strong>accepted</strong>, not that the document was
        released.
      </p>
      <p>A run counts against quota even if a later check refuses the file.</p>
      <p>Never blindly retry after a timeout or uncertain network error. Check the request ID first.</p>
    </>
  );
}

export function OneTimeKeyField({
  secret,
  hintId,
  inputRef,
}: {
  secret: string;
  hintId: string;
  inputRef?: Ref<HTMLInputElement>;
}) {
  return (
    <>
      <label>
        One-time key
        <input
          ref={inputRef}
          readOnly
          autoComplete="off"
          spellCheck={false}
          value={secret}
          aria-describedby={hintId}
          onFocus={(e) => e.target.select()}
        />
      </label>
      <p id={hintId} className={styles.mutedMeta}>
        Shown only once. It is never logged or revealed again.
      </p>
    </>
  );
}

export function ApiSettings() {
  const [keys, setKeys] = useState<Key[]>([]);
  const [keysLoaded, setKeysLoaded] = useState(false);
  const [keysError, setKeysError] = useState("");
  const [billing, setBilling] = useState<Billing>();
  const [billingError, setBillingError] = useState("");
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null);
  const [stale, setStale] = useState(false);

  const [name, setName] = useState("");
  const [secret, setSecret] = useState("");
  const [secretCopied, setSecretCopied] = useState(false);
  const [secretConfirmed, setSecretConfirmed] = useState(false);
  const [confirm, setConfirm] = useState("");

  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [refreshable, setRefreshable] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const mutationVersion = useRef(0);
  const inFlight = useRef(false);
  const secretInputRef = useRef<HTMLInputElement | null>(null);
  const secretHintId = useId();
  const busy = loading || mutating;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const versionAtStart = mutationVersion.current;

    setLoading(true);
    setKeysError("");
    setBillingError("");

    Promise.allSettled([
      request<{ keys: Key[] }>("keys", { signal }),
      request<Billing>("billing", { signal }),
    ]).then(([keysResult, billingResult]) => {
      if (signal.aborted) return;

      let anyOk = false;
      let anyFailed = false;

      if (keysResult.status === "fulfilled") {
        // Ignore stale GET responses if a create/revoke completed while refreshing.
        if (mutationVersion.current === versionAtStart) {
          setKeys(Array.isArray(keysResult.value.keys) ? keysResult.value.keys : []);
          setKeysLoaded(true);
        }
        anyOk = true;
      } else {
        setKeysError(formatApiError(keysResult.reason, "Could not load API keys."));
        anyFailed = true;
      }

      if (billingResult.status === "fulfilled") {
        setBilling(billingResult.value);
        anyOk = true;
      } else {
        setBillingError(formatApiError(billingResult.reason, "Could not load usage."));
        anyFailed = true;
      }

      if (anyOk && !anyFailed) {
        setLastRefreshedAt(new Date());
        setStale(false);
      } else if (anyOk && anyFailed) {
        setLastRefreshedAt(new Date());
        setStale(true);
      } else if (lastRefreshedAt !== null) {
        setStale(true);
      }
    }).finally(() => {
      if (!signal.aborted) setLoading(false);
    });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh]);

  function refreshNow() {
    setError("");
    setRefreshable(false);
    setRefresh((n) => n + 1);
  }

  async function createKey() {
    const trimmed = name.trim();
    if (inFlight.current || busy) return;
    if (!trimmed) {
      setError("Enter a key name between 1 and 64 characters.");
      return;
    }
    if (trimmed.length > 64) {
      setError("Key name must be 64 characters or fewer.");
      return;
    }
    inFlight.current = true;
    mutationVersion.current += 1;
    setMutating(true);
    setError("");
    setRefreshable(false);
    setMessage("");
    try {
      const created = await request<Key & { key: string }>("keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      setSecret(created.key);
      setSecretCopied(false);
      setSecretConfirmed(false);
      const next = keysAfterCreate(
        { keys, keysLoaded },
        {
          id: created.id,
          prefix: created.prefix,
          name: created.name,
          created_at: created.created_at ?? new Date().toISOString(),
          last_used_at: null,
        },
      );
      setKeys(next.keys);
      setKeysLoaded(next.keysLoaded);
      setRefresh((n) => n + 1);
      setName("");
      setConfirm("");
      setMessage("Key created. Save it now — it will not be shown again.");
    } catch (err) {
      setError(formatApiError(err, "Could not confirm key creation. Refresh before retrying."));
      setRefreshable(true);
    } finally {
      inFlight.current = false;
      setMutating(false);
    }
  }

  async function revokeKey(item: Key) {
    if (inFlight.current || busy) return;
    inFlight.current = true;
    mutationVersion.current += 1;
    setMutating(true);
    setError("");
    setRefreshable(false);
    setMessage("");
    try {
      await request("keys/" + encodeURIComponent(item.id), { method: "DELETE" });
      setKeys((previous) => previous.filter((entry) => entry.id !== item.id));
      setConfirm("");
      setMessage(`Key "${item.name}" (${item.prefix}…) revoked immediately. Active requests using it will now fail.`);
    } catch (err) {
      setError(formatApiError(err, "Could not confirm revocation. Refresh before retrying."));
      setRefreshable(true);
    } finally {
      inFlight.current = false;
      setMutating(false);
    }
  }

  const quotaMax = billing ? Math.max(1, billing.quota) : 1;
  const quotaVal = billing ? Math.min(Math.max(0, billing.calls), quotaMax) : 0;
  const quotaExhausted = billing ? billing.remaining <= 0 : false;
  const quotaLow = billing ? !quotaExhausted && billing.quota > 0 && billing.remaining / billing.quota <= 0.2 : false;

  return (
    <>
      <div className={styles.toolbar}>
        <button type="button" disabled={busy} onClick={() => setRefresh((n) => n + 1)}>
          {loading ? "Refreshing…" : "Refresh usage and keys"}
        </button>
        {lastRefreshedAt && (
          <span className={styles.mutedMeta}>
            Last refreshed {lastRefreshedAt.toLocaleTimeString()}
            {stale ? " · Some data may be stale" : ""}
          </span>
        )}
      </div>

      {stale && (
        <div role="status" className={styles.bannerWarn}>
          Showing the most recent data available. Some settings could not be refreshed — retry above.
        </div>
      )}
      {message && <div role="status" className={styles.bannerOk}>{message}</div>}
      {error && <ErrorBanner message={error} busy={busy} onRefresh={refreshable ? refreshNow : undefined} />}

      <section aria-labelledby="usage-heading">
        <h2 id="usage-heading">Usage{billing ? ` · ${billing.month}` : ""}</h2>
        {loading && !billing && <p role="status">Loading monthly usage…</p>}
        {billingError && (
          <div role="alert" className={styles.bannerError}>
            {billingError}
            {billing ? " Showing previously loaded usage." : ""}
          </div>
        )}
        {billing && (
          <>
            <p className={styles.usageStats}>
              <span><strong>{billing.calls}</strong> accepted</span>
              <span><strong>{billing.quota}</strong> quota</span>
              <span><strong>{billing.remaining}</strong> remaining</span>
              <span>Resets <strong>{billing.resets_at.slice(0, 10)} UTC</strong></span>
            </p>
            <progress
              aria-label="Monthly accepted calls"
              max={quotaMax}
              value={quotaVal}
            />
            {quotaExhausted && (
              <p role="alert" className={styles.bannerError}>
                Monthly quota reached. New runs will be rejected until {billing.resets_at.slice(0, 10)} UTC.
              </p>
            )}
            {quotaLow && (
              <p role="status" className={styles.bannerWarn}>
                You have {billing.remaining} run{billing.remaining === 1 ? "" : "s"} remaining this month.
              </p>
            )}
            <QuotaPolicy />
          </>
        )}
      </section>

      <section aria-labelledby="keys-heading">
        <h2 id="keys-heading">Access keys</h2>
        <p>
          Per-key usage is not tracked separately; all keys share the monthly quota above. If your account is at its active-key limit, revoke an old key before creating a replacement and updating your server environment.
        </p>

        {secret ? (
          <div className={styles.secretBox} role="region" aria-label="One-time API key">
            <OneTimeKeyField secret={secret} hintId={secretHintId} inputRef={secretInputRef} />
            <div className={styles.actions}>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(secret);
                    setSecretCopied(true);
                    setSecretConfirmed(true);
                    setMessage("Copied to clipboard. Store it in your server secret manager.");
                  } catch {
                    secretInputRef.current?.select();
                    setMessage("Clipboard unavailable. The key is selected — copy it manually.");
                  }
                }}
              >
                {secretCopied ? "Copied" : "Copy key"}
              </button>
              <label className={styles.confirmCheck}>
                <input
                  type="checkbox"
                  checked={secretConfirmed}
                  onChange={(e) => setSecretConfirmed(e.target.checked)}
                />
                I have stored this key securely
              </label>
              <button
                type="button"
                disabled={!secretConfirmed}
                onClick={() => {
                  setSecret("");
                  setSecretCopied(false);
                  setSecretConfirmed(false);
                  setMessage("One-time key dismissed. If you lose it, create a new key and revoke this one.");
                }}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form
            className={styles.row}
            onSubmit={(e) => {
              e.preventDefault();
              void createKey();
            }}
          >
            <label>
              Key name
              <input
                required
                maxLength={64}
                placeholder="Month-end importer"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button type="submit" disabled={busy || !name.trim()}>
              {mutating ? "Working…" : "Create key"}
            </button>
          </form>
        )}

        {keysError && (
          <div role="alert" className={styles.bannerError}>
            {keysError}
            {keysLoaded ? " Showing previously loaded keys." : ""}
          </div>
        )}
        {loading && !keysLoaded && <p role="status">Loading access keys…</p>}
        {keysLoaded && !keys.length && <p>No active keys yet. Create one above to connect a server.</p>}

        {keys.map((item) => {
          const createdLabel = formatTimestamp(item.created_at);
          const lastUsedLabel = formatTimestamp(item.last_used_at);
          return (
            <div key={item.id} className={styles.row}>
              <div>
                <div className={styles.keyTitle}>
                  <strong>{item.name}</strong>
                  <code className={styles.prefix}>{item.prefix}…</code>
                  <span className={styles.badgeActive}>Active</span>
                </div>
                <p className={styles.mutedMeta}>
                  {createdLabel ? `Created ${createdLabel} · ` : ""}
                  {lastUsedLabel ? `Last used ${lastUsedLabel}` : "Never used"}
                </p>
              </div>
              {confirm === item.id ? (
                <div className={styles.confirmRevoke} role="region" aria-label={`Confirm revoking ${item.name}`}>
                  <p className={styles.revokeWarn}>
                    Revoking <strong>{item.name}</strong> ({item.prefix}…) immediately rejects all requests using it. This cannot be undone.
                  </p>
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={styles.dangerBtn}
                      disabled={busy}
                      onClick={() => void revokeKey(item)}
                    >
                      Revoke permanently
                    </button>
                    <button type="button" disabled={busy} onClick={() => setConfirm("")}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={"Revoke " + item.name}
                  onClick={() => setConfirm(item.id)}
                >
                  Revoke
                </button>
              )}
            </div>
          );
        })}
      </section>
    </>
  );
}
