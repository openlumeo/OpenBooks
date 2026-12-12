import { limitOr429 } from "@/lib/server/limiter";
import { apiError, bearerIdentity, markKeyUsed, sessionIdentity, usageSnapshot } from "@/lib/server/api-v1";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const limited = await limitOr429(req, "apiV1Read");
  if (limited) return limited;
  try {
    const bearer = req.headers.has("authorization");
    const identity = bearer ? await bearerIdentity(req) : await sessionIdentity();
    if (!identity) return apiError(401, "unauthorized", "Sign in or provide a valid bearer API key.");
    const usage = await usageSnapshot(identity.ownerId);
    if (identity.keyId) await markKeyUsed(identity.keyId);
    return Response.json(usage, { headers: { "cache-control": "no-store" } });
  } catch { return apiError(503, "api_unavailable", "Usage data is temporarily unavailable."); }
}
