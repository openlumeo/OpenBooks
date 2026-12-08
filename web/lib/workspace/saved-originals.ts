export type SavedOriginal = { id: string; name: string; size: number; expires_at: string };

export type SavedList =
  | { state: "ready"; items: SavedOriginal[] }
  | { state: "unavailable" | "signed-out" | "failed"; message: string };

const ID = /^[a-f0-9]{32}$/;

/** Above this the browser streams the download itself instead of buffering it to report errors in the page. */
export const BUFFERED_DOWNLOAD_BYTES = 256 * 1024 * 1024;

export function originalUrl(id: string): string {
  return `/api/retained-originals/${id}`;
}

function failure(status: number, fallback: string): string {
  if (status === 401) return "Your session ended. Sign in again to use saved originals.";
  if (status === 404) return "This original is no longer available. It may have expired.";
  if (status === 429) return "Too many requests. Wait about half a minute, then try again.";
  if (status === 503) return "Saved originals are unavailable right now.";
  return fallback;
}

function isOriginal(value: unknown): value is SavedOriginal {
  const item = value as Partial<SavedOriginal> | null;
  return (
    typeof item?.id === "string" && ID.test(item.id) && typeof item.name === "string" &&
    typeof item.size === "number" && typeof item.expires_at === "string"
  );
}

export async function loadSavedOriginals(signal?: AbortSignal): Promise<SavedList> {
  const fallback = "Could not load saved originals.";
  try {
    const res = await fetch("/api/retained-originals", { cache: "no-store", signal });
    if (!res.ok) {
      const state = res.status === 503 ? "unavailable" : res.status === 401 ? "signed-out" : "failed";
      return { state, message: failure(res.status, fallback) };
    }
    const body = (await res.json()) as { items?: unknown };
    if (!Array.isArray(body.items)) return { state: "failed", message: fallback };
    return { state: "ready", items: body.items.filter(isOriginal) };
  } catch {
    return { state: "failed", message: fallback };
  }
}

export async function fetchOriginal(id: string, signal?: AbortSignal): Promise<Blob> {
  const fallback = "The download failed. Try again.";
  if (!ID.test(id)) throw new Error(fallback);
  let res: Response;
  try {
    res = await fetch(originalUrl(id), { cache: "no-store", signal });
    if (res.ok) return await res.blob();
  } catch {
    throw new Error(fallback);
  }
  throw new Error(failure(res.status, fallback));
}

export function fmtExpiry(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Expiry unknown";
  return `Expires ${date.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}`;
}
