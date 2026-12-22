import { readSmallJson } from "@/lib/guards";
import { limitOr429 } from "@/lib/server/limiter";
import { apiDatabase, apiError, newApiKey, sameOrigin, sessionIdentity, withApiRequestId } from "@/lib/server/api-v1";

export const dynamic = "force-dynamic";

async function listKeys(req: Request) {
  const limited = await limitOr429(req, "apiV1Read");
  if (limited) return limited;
  try {
    const identity = await sessionIdentity();
    if (!identity) return apiError(401, "sign_in_required", "Sign in to manage API keys.");
    const sql = apiDatabase();
    const rows = await sql`select id, name, prefix, created_at, last_used_at from public.api_v1_keys where owner_id = ${identity.ownerId} and revoked_at is null order by created_at desc`;
    return Response.json({ keys: rows }, { headers: { "cache-control": "no-store" } });
  } catch { return apiError(503, "api_unavailable", "API key management is temporarily unavailable."); }
}

export async function GET(req: Request) { return withApiRequestId(() => listKeys(req)); }

async function createKey(req: Request) {
  if (!sameOrigin(req)) return apiError(403, "invalid_origin", "Request origin is not allowed.");
  const limited = await limitOr429(req, "apiV1Keys");
  if (limited) return limited;
  if (req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") return apiError(415, "expected_json", "Send application/json.");
  const body = await readSmallJson(req, 1024).catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((key) => key !== "name")) return apiError(400, "invalid_request", "Provide an optional key name.");
  const rawName = (body as { name?: unknown }).name;
  const name = rawName === undefined ? "API key" : typeof rawName === "string" ? rawName.trim() : "";
  if (!name || name.length > 64 || /[\u0000-\u001f\u007f]/.test(name)) {
    return apiError(422, "invalid_name", "Key name must contain 1 to 64 printable characters.");
  }
  try {
    const identity = await sessionIdentity();
    if (!identity) return apiError(401, "sign_in_required", "Sign in to create an API key.");
    const sql = apiDatabase();
    const key = newApiKey();
    const rows = await sql`select * from public.create_api_v1_key(${key.id}, ${identity.ownerId}, ${name}, ${key.hash}, ${key.prefix})` as unknown as { id: string; name: string; prefix: string; created_at: string; created: boolean }[];
    const result = rows[0];
    if (!result) throw new Error("Key creation returned no result");
    if (!result.created) return apiError(409, "key_limit", "Revoke an API key before creating another.");
    return Response.json({ id: result.id, name: result.name, prefix: result.prefix, created_at: result.created_at, key: key.token }, { status: 201, headers: { "cache-control": "no-store" } });
  } catch { return apiError(503, "api_unavailable", "API key management is temporarily unavailable."); }
}

export async function POST(req: Request) { return withApiRequestId(() => createKey(req)); }
