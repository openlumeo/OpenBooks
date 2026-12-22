import { createHash, timingSafeEqual } from "node:crypto";
import { readSmallJson } from "@/lib/guards";
import {
  apiDatabase,
  apiErrorWithRequestId,
  extractObLiveKeyIds,
  withApiRequestId,
} from "@/lib/server/api-v1";
import { limitOr429 } from "@/lib/server/limiter";

export const dynamic = "force-dynamic";

const TOKEN_GLOBAL = /ob_live_([a-f0-9]{32})_([a-f0-9]{64})/g;
const MAX_KEY_IDS = 50;

function matchesAnyToken(storedHashHex: string, tokens: Set<string> | undefined): boolean {
  if (!tokens) return false;
  const expected = Buffer.from(storedHashHex, "hex");
  for (const token of tokens) {
    const actual = createHash("sha256").update(token).digest();
    if (expected.length === actual.length && timingSafeEqual(expected, actual)) return true;
  }
  return false;
}

function verifyBearerSecret(req: Request, expectedSecret: string): boolean {
  const authorization = req.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return false;
  const provided = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(expectedSecret);
  if (provided.length !== expected.length || provided.length === 0) return false;
  return timingSafeEqual(provided, expected);
}

async function secretScan(req: Request, requestId: string): Promise<Response> {
  const limited = await limitOr429(req, "apiV1Keys");
  if (limited) return limited;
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
  if (candidates.size > MAX_KEY_IDS) {
    return apiErrorWithRequestId(400, "too_many_key_ids", `Provide at most ${MAX_KEY_IDS} distinct key tokens per request.`, requestId);
  }

  try {
    const sql = apiDatabase();
    const ids = Array.from(candidates.keys());
    const rows = (await sql`
      select id, key_hash
      from public.api_v1_keys
      where id = any(${ids}) and revoked_at is null
    `) as unknown as { id: string; key_hash: string }[];

    const matchedIds = rows.filter((row) => matchesAnyToken(row.key_hash, candidates.get(row.id))).map((row) => row.id);
    if (matchedIds.length === 0) {
      return Response.json({ revoked: 0 }, { headers: { "cache-control": "no-store" } });
    }

    const updated = (await sql`
      update public.api_v1_keys
      set revoked_at = now(), revoked_reason = 'secret_scan'
      where id = any(${matchedIds}) and revoked_at is null
      returning id
    `) as unknown as { id: string }[];

    return Response.json({ revoked: updated.length }, { headers: { "cache-control": "no-store" } });
  } catch {
    return apiErrorWithRequestId(503, "api_unavailable", "Secret scan revocation is temporarily unavailable.", requestId);
  }
}

export async function POST(req: Request) {
  return withApiRequestId((requestId) => secretScan(req, requestId), req);
}
