import { engineDown, engineFetch, relay } from "@/lib/server/engine";
import { limitOr429 } from "@/lib/server/limiter";

const ALLOWED = [/^health$/, /^formats$/, /^samples$/, /^samples\/[a-z0-9_]{1,80}$/];

export async function GET(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const path = (await ctx.params).path.join("/");
  if (!ALLOWED.some((re) => re.test(path))) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  if (path !== "health") {
    const limited = await limitOr429(req, "engineRead");
    if (limited) return limited;
  }
  try {
    const upstream = await engineFetch(`/v1/${path}`, { cache: "no-store", signal: req.signal });
    return relay(upstream);
  } catch {
    return engineDown();
  }
}
