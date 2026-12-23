import { lifetimeTotal, packages, parseWeek, type PackageDownloads } from "@/lib/npm-downloads";
import { limitLocalOr429 } from "@/lib/server/limiter";

export const dynamic = "force-dynamic";

const CACHE_TTL_MS = 5 * 60 * 1000;

type DownloadList = (PackageDownloads | null)[];

let cached: { value: DownloadList; expiresAt: number } | null = null;
let inFlight: Promise<DownloadList> | null = null;

function isComplete(results: DownloadList): boolean {
  return results.length === packages.length && results.every((r) => r?.total != null);
}

async function read(path: string) {
  const response = await fetch("https://api.npmjs.org/downloads/" + path, {
    cache: "no-store",
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error("npm statistics unavailable");
  return response.json();
}

async function fetchAll(): Promise<DownloadList> {
  return Promise.all(
    packages.map(async (name) => {
      try {
        const week = parseWeek(name, await read("range/last-week/" + name));
        if (!week) return null;
        const total = await lifetimeTotal(name, week.end, read).catch(() => null);
        return { ...week, total };
      } catch {
        return null;
      }
    }),
  );
}

async function getDownloads(): Promise<DownloadList> {
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }
  if (!inFlight) {
    inFlight = fetchAll().finally(() => {
      inFlight = null;
    });
  }
  const results = await inFlight;
  if (isComplete(results)) {
    cached = { value: results, expiresAt: Date.now() + CACHE_TTL_MS };
    return results;
  }
  // If npm momentarily failed, prefer the last known complete response over blanking out counts.
  if (cached) {
    return cached.value;
  }
  return results;
}

export async function GET(req: Request) {
  const limited = limitLocalOr429(req, "npmDownloadsRead");
  if (limited) return limited;
  const results = await getDownloads();
  return Response.json(results, {
    headers: {
      "Cache-Control": isComplete(results)
        ? "public, max-age=60, s-maxage=300, stale-while-revalidate=3600"
        : "no-store",
    },
  });
}
