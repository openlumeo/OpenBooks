import { getAuth } from "@/lib/auth/server";
import { MAX_JSON_BYTES, rejectOversize } from "@/lib/guards";
import { NO_STORE_HEADERS } from "@/lib/http";
import { engineDown, engineFetch, relay } from "@/lib/server/engine";
import { limitOr429 } from "@/lib/server/limiter";

export async function POST(req: Request) {
  const { data: session } = await getAuth().getSession();
  if (!session?.user) return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  const limited = await limitOr429(req, "link");
  if (limited) return limited;
  const tooBig = rejectOversize(req, MAX_JSON_BYTES);
  if (tooBig) return tooBig;
  try {
    const upstream = await engineFetch("/v1/link", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: await req.text(),
      signal: req.signal,
    });
    return relay(upstream);
  } catch {
    return engineDown();
  }
}
