import { lifetimeTotal, packages, parseWeek } from "@/lib/npm-downloads";
import { limitOr429 } from "@/lib/server/limiter";

export const dynamic = "force-dynamic";

async function read(path: string) {
  const response = await fetch("https://api.npmjs.org/downloads/" + path, {
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error("npm statistics unavailable");
  return response.json();
}

export async function GET(req: Request) {
  const limited = await limitOr429(req, "npmDownloadsRead");
  if (limited) return limited;
  const results = await Promise.all(packages.map(async (name) => {
    try {
      const week = parseWeek(name, await read("range/last-week/" + name));
      if (!week) return null;
      const total = await lifetimeTotal(name, week.end, read).catch(() => null);
      return { ...week, total };
    } catch {
      return null;
    }
  }));
  return Response.json(results, {
    headers: { "Cache-Control": results.every((r) => r?.total != null)
      ? "public, max-age=0, s-maxage=300, must-revalidate" : "no-store" },
  });
}
