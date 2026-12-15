import { createHash } from "node:crypto";
import { getAuth } from "@/lib/auth/server";
import { jsonError, NO_STORE_HEADERS } from "@/lib/http";
import { engineDown, engineFetch, relay } from "@/lib/server/engine";
import { limitOr429 } from "@/lib/server/limiter";

export const dynamic = "force-dynamic";
const ID = /^[a-f0-9]{32}$/;

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!ID.test(id)) return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE_HEADERS });
  const limited = await limitOr429(req, "retainedOriginals");
  if (limited) return limited;
  if (process.env.OPENBOOKS_RETENTION_ENABLED !== "1") {
    return jsonError(503, "retention_unavailable", "Saved originals are unavailable.", NO_STORE_HEADERS);
  }
  const { data: session } = await getAuth().getSession();
  if (!session?.user) return jsonError(401, "sign_in_required", "Sign in to download saved originals.", NO_STORE_HEADERS);
  const owner = createHash("sha256").update(session.user.id).digest("hex");
  try {
    const upstream = await engineFetch(`/v1/retained-originals/${id}`, {
      headers: { "x-openbooks-retain-owner": owner }, cache: "no-store", signal: req.signal,
    });
    return relay(upstream, NO_STORE_HEADERS);
  } catch {
    return engineDown();
  }
}
