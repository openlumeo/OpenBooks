import { NextResponse } from "next/server";

export const runtime = "nodejs";

const packages = ["openbooks", "openbooks-mcp"] as const;
type PackageName = (typeof packages)[number];
type CachedValue = { value: number | null; expiresAt: number };
type PackageCount = { count: number; period: "last-year" | "2025-12-13:2026-12-12" };

const verifiedSnapshot: Record<PackageName, number> = {
  openbooks: 39621,
  "openbooks-mcp": 19134,
};

const cache = new Map<PackageName, CachedValue>();
const cacheDurationMs = 60 * 60 * 1000;
const failureCacheDurationMs = 60 * 1000;
const timeoutMs = 4000;

async function downloadsFor(packageName: PackageName): Promise<PackageCount> {
  const cached = cache.get(packageName);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value === null
      ? { count: verifiedSnapshot[packageName], period: "2025-12-13:2026-12-12" }
      : { count: cached.value, period: "last-year" };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  let value: number | null = null;
  try {
    const url = `https://api.npmjs.org/downloads/point/last-year/@lumeo_hq/${packageName}`;
    const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (response.ok) {
      const body: unknown = await response.json();
      if (typeof body === "object" && body !== null && "downloads" in body) {
        const downloads = body.downloads;
        if (typeof downloads === "number" && Number.isSafeInteger(downloads) && downloads >= 0) value = downloads;
      }
    }
  } catch {
    // Unavailable package statistics should not prevent returning the other package's count.
  } finally {
    clearTimeout(timeout);
  }
  if (value !== null) {
    cache.set(packageName, { value, expiresAt: Date.now() + cacheDurationMs });
  } else {
    cache.set(packageName, { value, expiresAt: Date.now() + failureCacheDurationMs });
  }
  return value === null
    ? { count: verifiedSnapshot[packageName], period: "2025-12-13:2026-12-12" }
    : { count: value, period: "last-year" };
}

export async function GET() {
  const [openbooks, mcp] = await Promise.all(packages.map(downloadsFor));
  return NextResponse.json(
    { openbooks, mcp },
    { headers: { "Cache-Control": "no-store" } },
  );
}
