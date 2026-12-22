import { createHash, timingSafeEqual } from "node:crypto";
import { readSmallJson } from "@/lib/guards";
import {
  apiDatabase,
  apiErrorWithRequestId,
  extractObLiveKeyIds,
  withApiRequestId,
} from "@/lib/server/api-v1";

export const dynamic = "force-dynamic";

const TOKEN_GLOBAL = /ob_live_([a-f0-9]{32})_([a-f0-9]{64})/g;

function verifyBearerSecret(req: Request, expectedSecret: string): boolean {
  const authorization = req.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return false;
  const provided = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(expectedSecret);
  if (provided.length !== expected.length || provided.length === 0) return false;
  return timingSafeEqual(provided, expected);
}

async function secretScan(req: Request, requestId: string): Promise<Response> {
  const configuredToken = process.env.OPENBOOKS_SECRET_SCAN_TOKEN;
  if (!configuredToken) {
    return apiErrorWithRequestId(503, "not_configured", "Secret scanning is not configured.", requestId);
  }
  if (!verifyBearerSecret(req, configuredToken)) {
    return apiErrorWithRequestId(401, "unauthorized", "Invalid bearer token.", requestId);
  }
  if (req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    return apiErrorWithRequestId(415, "expected_json", "Send application/json.", requestId);
  }
  const body = await readSmallJson(req, 65536).catch(() => null);
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    !Array.isArray((body as { tokens?: unknown }).tokens) ||
    (body as { tokens: unknown[] }).tokens.some((item) => typeof item !== "string")
  ) {
    return apiErrorWithRequestId(400, "invalid_request", "Provide a JSON object with a tokens string array.", requestId);
  }

  const candidates = new Map<string, Set<string>>();
  for (const entry of (body as { tokens: string[] }).tokens) {
    const ids = extractObLiveKeyIds(entry);
    if (!ids.length) continue;
    for (const match of entry.matchAll(TOKEN_GLOBAL)) {
      const token = match[0];
      const id = match[1];
      if (!id) continue;
      let set = candidates.get(id);
      if (!set) {
        set = new Set<string>();
        candidates.set(id, set);
      }
      set.add(token);
    }
  }

  if (candidates.size === 0) {
    return Response.json({ revoked: 0 }, { headers: { "cache-control": "no-store" } });
  }

  try {
    const sql = apiDatabase();
    let revoked = 0;

    for (const [id, tokens] of candidates) {
      const rows = (await sql`
        select id, key_hash
        from public.api_v1_keys
        where id = ${id} and revoked_at is null
      `) as unknown as { id: string; key_hash: string }[];
      const row = rows[0];
      if (!row) continue;

      const expectedHash = Buffer.from(row.key_hash, "hex");
      let matched = false;
      for (const token of tokens) {
        const actualHash = createHash("sha256").update(token).digest();
        if (expectedHash.length === actualHash.length && timingSafeEqual(expectedHash, actualHash)) {
          matched = true;
          break;
        }
      }
      if (!matched) continue;

      const updated = (await sql`
        update public.api_v1_keys
        set revoked_at = now(), revoked_reason = 'secret_scan'
        where id = ${id} and revoked_at is null
        returning id
      `) as unknown as { id: string }[];
      if (updated.length > 0) revoked += 1;
    }

    return Response.json({ revoked }, { headers: { "cache-control": "no-store" } });
  } catch {
    return apiErrorWithRequestId(503, "api_unavailable", "Secret scan revocation is temporarily unavailable.", requestId);
  }
}

export async function POST(req: Request) {
  return withApiRequestId((requestId) => secretScan(req, requestId), req);
}
