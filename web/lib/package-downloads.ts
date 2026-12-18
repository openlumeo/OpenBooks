// npm download count for @lumeo_hq/openbooks, shown on the landing page.
// The snapshot is the figure npm reported for the dates below. It is shown until
// the live count loads, and whenever npm cannot be reached.
export const npmPackage = "@lumeo_hq/openbooks";

export type DownloadCount = { downloads: number; start: string; end: string; live: boolean };

export const downloadSnapshot: DownloadCount = {
  downloads: 60757,
  start: "2025-12-18",
  end: "2026-12-17",
  live: false,
};

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function parseNpmPoint(body: unknown): DownloadCount | null {
  if (typeof body !== "object" || body === null) return null;
  const { downloads, start, end } = body as Record<string, unknown>;
  if (typeof downloads !== "number" || !Number.isSafeInteger(downloads) || downloads < 0) return null;
  if (typeof start !== "string" || !datePattern.test(start)) return null;
  if (typeof end !== "string" || !datePattern.test(end)) return null;
  return { downloads, start, end, live: true };
}

export function isDownloadCount(value: unknown): value is DownloadCount {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return parseNpmPoint(v) !== null && typeof v.live === "boolean";
}

// Rounds down so the page never claims more than npm reports: 60,757 -> "60,000+".
export function roundedDownloads(downloads: number): string {
  if (downloads < 1000) return downloads.toLocaleString("en-US");
  const step = downloads >= 10000 ? 5000 : 1000;
  return (Math.floor(downloads / step) * step).toLocaleString("en-US") + "+";
}
