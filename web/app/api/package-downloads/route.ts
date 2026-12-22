import { NextResponse } from "next/server";
import { downloadSnapshot, npmPackage, parseNpmPoint, type DownloadCount } from "@/lib/package-downloads";

export const runtime = "nodejs";

const url = `https://api.npmjs.org/downloads/point/last-year/${npmPackage}`;
const cacheMs = 60 * 60 * 1000;
const failureCacheMs = 60 * 1000;
const timeoutMs = 4000;

let cached: { value: DownloadCount | null; expiresAt: number } | null = null;

async function fetchCount(): Promise<DownloadCount | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!response.ok) return null;
    return parseNpmPoint(await response.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET() {
  if (!cached || cached.expiresAt <= Date.now()) {
    const value = await fetchCount();
    cached = { value, expiresAt: Date.now() + (value ? cacheMs : failureCacheMs) };
  }
  const count = cached.value ?? downloadSnapshot;
  return NextResponse.json(count, {
    headers: { "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400" },
  });
}
