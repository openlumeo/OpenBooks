import { limitOr429 } from "@/lib/server/limiter";
import { apiDatabase, apiError, sameOrigin, sessionIdentity, withApiRequestId } from "@/lib/server/api-v1";

export const dynamic = "force-dynamic";
const ID = /^[a-f0-9]{32}$/;

async function revokeKey(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return apiError(403, "invalid_origin", "Request origin is not allowed.");
  const { id } = await ctx.params;
  if (!ID.test(id)) return apiError(404, "not_found", "API key not found.");
  const limited = await limitOr429(req, "apiV1Keys");
  if (limited) return limited;
  try {
    const identity = await sessionIdentity();
    if (!identity) return apiError(401, "sign_in_required", "Sign in to revoke an API key.");
    const sql = apiDatabase();
    const rows = await sql`update public.api_v1_keys set revoked_at = now() where id = ${id} and owner_id = ${identity.ownerId} and revoked_at is null returning id` as unknown as { id: string }[];
    if (!rows.length) return apiError(404, "not_found", "API key not found.");
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch { return apiError(503, "api_unavailable", "API key management is temporarily unavailable."); }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withApiRequestId(() => revokeKey(req, ctx));
}
