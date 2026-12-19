import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { getAuth } from "@/lib/auth/server";
import { siteUrl } from "@/lib/site";
import { limitOr429 } from "@/lib/server/limiter";

const TOKEN = /^ob_live_([a-f0-9]{32})_([a-f0-9]{64})$/;
export const API_V1_MONTHLY_QUOTA = 100;

export type ApiIdentity = { ownerId: string; keyId?: string };
export type ApiIdempotencyResult = "reserved" | "pending" | "accepted" | "conflict";

export async function withApiRequestId(handler: (requestId: string) => Promise<Response>): Promise<Response> {
  const requestId = crypto.randomUUID();
  let response: Response;
  let unexpected = false;
  try {
    response = await handler(requestId);
  } catch {
    unexpected = true;
    response = apiError(500, "internal_error", "The request could not be completed.");
  }
  if (unexpected) console.error("api_v1_unhandled_error", { status: response.status, requestId });
  else if (response.status >= 400) console.warn("api_v1_handled_failure", { status: response.status, requestId });
  const headers = new Headers(response.headers);
  headers.set("request-id", requestId);
  headers.set("x-request-id", requestId);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
export function apiDatabase() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("API database is not configured");
  return neon(url);
}

export function apiError(status: number, error: string, message: string): Response {
  return Response.json({ error, message }, { status, headers: { "cache-control": "no-store" } });
}

export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    return parsed.origin === origin && (origin === new URL(req.url).origin || origin === siteUrl.origin);
  } catch { return false; }
}

export async function sessionIdentity(): Promise<ApiIdentity | null> {
  const { data: session } = await getAuth().getSession();
  return session?.user ? { ownerId: session.user.id } : null;
}

export async function bearerIdentity(req: Request): Promise<ApiIdentity | null> {
  const authorization = req.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return null;
  const token = authorization.slice(7);
  const match = TOKEN.exec(token);
  if (!match) return null;
  const sql = apiDatabase();
  const rows = await sql`select id, owner_id, key_hash from public.api_v1_keys where id = ${match[1]} and revoked_at is null` as unknown as { id: string; owner_id: string; key_hash: string }[];
  const row = rows[0];
  if (!row) return null;
  const actual = createHash("sha256").update(token).digest();
  const expected = Buffer.from(row.key_hash, "hex");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return { ownerId: row.owner_id, keyId: row.id };
}

export function newApiKey() {
  const id = randomBytes(16).toString("hex");
  const token = `ob_live_${id}_${randomBytes(32).toString("hex")}`;
  return { id, token, hash: createHash("sha256").update(token).digest("hex"), prefix: token.slice(0, 16) };
}

export function currentMonth(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

export function nextMonthStart(month = currentMonth()): string {
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  return new Date(Date.UTC(year, mon, 1)).toISOString();
}

export async function usageSnapshot(ownerId: string) {
  const month = currentMonth();
  const sql = apiDatabase();
  const rows = await sql`select count(*)::int as calls from public.api_v1_usage where owner_id = ${ownerId} and month = ${month}::date and status = 'succeeded'` as unknown as { calls?: number }[];
  const calls = Number(rows[0]?.calls);
  if (!Number.isSafeInteger(calls) || calls < 0) throw new Error("Invalid API usage count");
  return { month: month.slice(0, 7), calls, quota: API_V1_MONTHLY_QUOTA, remaining: Math.max(0, API_V1_MONTHLY_QUOTA - calls), resets_at: nextMonthStart(month) };
}

export async function readUsage(req: Request, includeBilling = false): Promise<Response> {
  const limited = await limitOr429(req, "apiV1Read");
  if (limited) return limited;
  try {
    const identity = req.headers.has("authorization") ? await bearerIdentity(req) : await sessionIdentity();
    if (!identity) return apiError(401, "unauthorized", "Sign in or provide a valid bearer API key.");
    const usage = await usageSnapshot(identity.ownerId);
    if (identity.keyId) await markKeyUsed(identity.keyId);
    return Response.json(includeBilling ? { ...usage, charges: 0, currency: null } : usage, { headers: { "cache-control": "no-store" } });
  } catch { return apiError(503, "api_unavailable", includeBilling ? "Billing data is temporarily unavailable." : "Usage data is temporarily unavailable."); }
}

export async function reserveCall(ownerId: string): Promise<string | null> {
  const sql = apiDatabase();
  const id = randomBytes(16).toString("hex");
  const rows = await sql`select public.reserve_api_v1_call(${ownerId}, ${currentMonth()}::date, ${API_V1_MONTHLY_QUOTA}, ${id}) as allowed` as unknown as { allowed?: boolean }[];
  if (rows[0]?.allowed !== true) return null;
  return id;
}

export function hashIdempotencyKey(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export async function reserveIdempotency(ownerId: string, keyHash: string, fingerprint: string, reservationId: string): Promise<ApiIdempotencyResult> {
  const sql = apiDatabase();
  const rows = await sql`select public.reserve_api_v1_idempotency(${ownerId}, ${keyHash}, ${fingerprint}, ${reservationId}) as result` as unknown as { result?: ApiIdempotencyResult }[];
  const result = rows[0]?.result;
  if (result !== "reserved" && result !== "pending" && result !== "accepted" && result !== "conflict") throw new Error("Invalid API idempotency result");
  return result;
}

export async function acceptIdempotency(ownerId: string, keyHash: string, fingerprint: string, reservationId: string): Promise<void> {
  const sql = apiDatabase();
  await sql`select public.accept_api_v1_idempotency(${ownerId}, ${keyHash}, ${fingerprint}, ${reservationId})`;
}

export async function releaseIdempotency(ownerId: string, keyHash: string, reservationId: string): Promise<void> {
  const sql = apiDatabase();
  await sql`select public.release_api_v1_idempotency(${ownerId}, ${keyHash}, ${reservationId})`;
}

export async function settleCall(id: string, keyId: string, success: boolean): Promise<void> {
  const sql = apiDatabase();
  await sql`select public.settle_api_v1_call(${id}, ${keyId}, ${success})`;
}

export async function markKeyUsed(id: string): Promise<void> {
  const sql = apiDatabase();
  await sql`update public.api_v1_keys set last_used_at = now() where id = ${id} and revoked_at is null`;
}
