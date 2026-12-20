export const packages = ["@lumeo_hq/openbooks", "@lumeo_hq/openbooks-mcp"] as const;
export type DownloadWeek = { start: string; end: string; daily: number[] };

export function parseWeek(pkg: string, data: unknown): DownloadWeek | null {
  if (!data || typeof data !== "object") return null;
  const { start, end, downloads, package: name } = data as Record<string, unknown>;
  if (name !== pkg || typeof start !== "string" || typeof end !== "string" ||
      !Array.isArray(downloads) || downloads.length !== 7) return null;
  const first = Date.parse(start + "T00:00:00Z");
  // Bound the history lookup even if the upstream date is malformed.
  if (!Number.isFinite(first) || first > Date.now() || isoDay(first) !== start) return null;
  const daily: number[] = [];
  for (const [i, row] of downloads.entries()) {
    const day = new Date(first + i * 86400000).toISOString().slice(0, 10);
    if (row?.day !== day || !Number.isSafeInteger(row.downloads) || row.downloads < 0) return null;
    daily.push(row.downloads);
  }
  return downloads[6].day === end ? { start, end, daily } : null;
}

export type PackageDownloads = DownloadWeek & { total: number | null };

// UTC creation dates from each npm registry record (time.created).
const published = {
  "@lumeo_hq/openbooks": "2026-11-18",
  "@lumeo_hq/openbooks-mcp": "2026-11-24",
};

type PackageName = (typeof packages)[number];
const dayMs = 86400000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

// npm limits a single request to 18 months. Partition longer histories into
// non-overlapping inclusive intervals and reject partial responses.
export async function lifetimeTotal(
  name: PackageName,
  end: string,
  read: (path: string) => Promise<unknown>,
): Promise<number> {
  const last = Date.parse(end);
  const first = Date.parse(published[name]);
  if (!Number.isFinite(last) || last < first) throw new Error("Invalid reporting date");
  let total = 0;
  for (let cursor = first; cursor <= last; cursor += 365 * dayMs) {
    const start = isoDay(cursor);
    const through = isoDay(Math.min(last, cursor + 364 * dayMs));
    const result = await read("point/" + start + ":" + through + "/" + name);
    if (!result || typeof result !== "object") throw new Error("Missing npm history");
    const row = result as Record<string, unknown>;
    if (row.package !== name || row.start !== start || row.end !== through ||
        typeof row.downloads !== "number" || !Number.isSafeInteger(row.downloads) || row.downloads < 0) {
      throw new Error("Incomplete npm history");
    }
    total += row.downloads;
  }
  return total;
}
