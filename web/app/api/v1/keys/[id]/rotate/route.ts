import { readSmallJson } from "@/lib/guards";
import { limitOr429 } from "@/lib/server/limiter";
import {
  apiDatabase,
  apiErrorWithRequestId,
  newApiKey,
  sameOrigin,
  sessionIdentity,
  withApiRequestId,
} from "@/lib/server/api-v1";

export const dynamic = "force-dynamic";

const ID = /^[a-f0-9]{32}$/;
const DEFAULT_GRACE_HOURS = 24;
const MIN_GRACE_HOURS = 0;
const MAX_GRACE_HOURS = 168;

async function parseGraceHours(req: Request, requestId: string): Promise<{ ok: true; graceHours: number } | { ok: false; response: Response }> {
  const contentType = req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (!contentType) {
    return { ok: true, graceHours: DEFAULT_GRACE_HOURS };
  }
  if (contentType !== "application/json") {
    return { ok: false, response: apiErrorWithRequestId(415, "expected_json", "Send application/json.", requestId) };
  }
  const body = await readSmallJson(req, 1024).catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, response: apiErrorWithRequestId(400, "invalid_request", "Provide a JSON object with optional grace_hours.", requestId) };
  }
  if (Object.keys(body).some((key) => key !== "grace_hours")) {
    return { ok: false, response: apiErrorWithRequestId(400, "invalid_request", "Only grace_hours is supported.", requestId) };
  }
  const raw = (body as { grace_hours?: unknown }).grace_hours;
  if (raw === undefined) {
    return { ok: true, graceHours: DEFAULT_GRACE_HOURS };
  }
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < MIN_GRACE_HOURS || raw > MAX_GRACE_HOURS) {
    return {
      ok: false,
      response: apiErrorWithRequestId(422, "invalid_grace_hours", "grace_hours must be a number between 0 and 168.", requestId),
    };
  }
  return { ok: true, graceHours: raw };
}

async function rotateKey(req: Request, ctx: { params: Promise<{ id: string }> }, requestId: string): Promise<Response> {
  if (!sameOrigin(req)) return apiErrorWithRequestId(403, "invalid_origin", "Request origin is not allowed.", requestId);
  const { id } = await ctx.params;
  if (!ID.test(id)) return apiErrorWithRequestId(404, "not_found", "API key not found.", requestId);
  const limited = await limitOr429(req, "apiV1Keys");
  if (limited) return limited;

  const parsed = await parseGraceHours(req, requestId);
  if (!parsed.ok) return parsed.response;

  try {
    const identity = await sessionIdentity();
    if (!identity) return apiErrorWithRequestId(401, "sign_in_required", "Sign in to rotate an API key.", requestId);

    const sql = apiDatabase();
    const expiresAt = new Date(Date.now() + parsed.graceHours * 3_600_000).toISOString();
    const nextKey = newApiKey();
    const rows = (await sql`
      with expired as (
        update public.api_v1_keys
        set expires_at = ${expiresAt}::timestamptz
        where id = ${id} and owner_id = ${identity.ownerId} and revoked_at is null and (expires_at is null or expires_at > now())
        returning id, name, scopes, monthly_cap
      ),
      replacement as (
        insert into public.api_v1_keys (id, owner_id, name, key_hash, prefix, scopes, monthly_cap, rotated_from)
        select ${nextKey.id}, ${identity.ownerId}, expired.name, ${nextKey.hash}, ${nextKey.prefix}, expired.scopes, expired.monthly_cap, expired.id
        from expired
        returning id, name, prefix, created_at, rotated_from
      )
      select replacement.id, replacement.name, replacement.prefix, replacement.created_at, replacement.rotated_from, expired.id as previous_key_id
      from replacement cross join expired
    `) as unknown as { id: string; name: string; prefix: string; created_at: string; rotated_from: string; previous_key_id: string }[];
    const created = rows[0];
    if (!created) return apiErrorWithRequestId(404, "not_found", "API key not found.", requestId);

    return Response.json(
      {
        id: created.id,
        name: created.name,
        prefix: created.prefix,
        created_at: created.created_at,
        rotated_from: created.rotated_from,
        previous_key_id: created.previous_key_id,
        previous_expires_at: expiresAt,
        key: nextKey.token,
      },
      { status: 201, headers: { "cache-control": "no-store" } },
    );
  } catch {
    return apiErrorWithRequestId(503, "api_unavailable", "API key management is temporarily unavailable.", requestId);
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withApiRequestId((requestId) => rotateKey(req, ctx, requestId), req);
}
