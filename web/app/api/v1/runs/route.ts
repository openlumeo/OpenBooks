import { jsonError, NO_STORE_HEADERS } from "@/lib/http";
import { limitOr429 } from "@/lib/server/limiter";
import { apiError, bearerIdentity, reserveCall, settleCall } from "@/lib/server/api-v1";
import { engineDown, engineFetch, relay } from "@/lib/server/engine";

export const dynamic = "force-dynamic";
const MAX_MULTIPART_BYTES = 4 * 1024 * 1024;
const MAX_FILES = 10;
const ALLOWED_FIELDS = new Set(["files", "params", "file_params"]);

async function readBounded(req: Request): Promise<Uint8Array<ArrayBuffer> | Response> {
  const rawLength = req.headers.get("content-length");
  if (!rawLength || !/^\d+$/.test(rawLength)) return jsonError(411, "length_required", "Content-Length is required.", NO_STORE_HEADERS);
  if (Number(rawLength) > MAX_MULTIPART_BYTES) return jsonError(413, "payload_too_large", "Multipart uploads are limited to 4 MiB.", NO_STORE_HEADERS);
  const reader = req.body?.getReader();
  if (!reader) return jsonError(400, "empty_body", "Upload body is required.", NO_STORE_HEADERS);
  const bytes = new Uint8Array(Number(rawLength));
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_MULTIPART_BYTES) {
        void reader.cancel().catch(() => undefined);
        return jsonError(413, "payload_too_large", "Multipart uploads are limited to 4 MiB.", NO_STORE_HEADERS);
      }
      if (size > bytes.length) {
        void reader.cancel().catch(() => undefined);
        return apiError(400, "content_length_mismatch", "Content-Length does not match the upload body.");
      }
      bytes.set(value, size - value.byteLength);
    }
  } catch {
    return apiError(400, "incomplete_upload", "The connection closed before the upload completed.");
  } finally { reader.releaseLock(); }
  if (size !== Number(rawLength)) return jsonError(400, "content_length_mismatch", "Content-Length does not match the upload body.", NO_STORE_HEADERS);
  return bytes;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

async function validateForm(req: Request, bytes: Uint8Array<ArrayBuffer>, contentType: string): Promise<FormData | null> {
  try {
    const body = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(body).set(bytes);
    const request = new Request(req.url, { method: "POST", headers: { "content-type": contentType }, body });
    const form = await request.formData();
    let files = 0;
    for (const [name, value] of form.entries()) {
      if (!ALLOWED_FIELDS.has(name)) return null;
      if (name === "files") {
        if (!(value instanceof File) || !value.name.trim() || /[\u0000-\u001f/\\]/.test(value.name) || value.size < 1) return null;
        files += 1;
        if (files > MAX_FILES) return null;
      } else if (typeof value !== "string" || value.length > 16_384) return null;
    }
    if (!files) return null;
    for (const field of ["params", "file_params"] as const) {
      const values = form.getAll(field);
      if (values.length > 1) return null;
      if (values.length) {
        const parsed: unknown = JSON.parse(values[0] as string);
        if (!isRecord(parsed)) return null;
      }
    }
    return form;
  } catch { return null; }
}

export async function POST(req: Request): Promise<Response> {
  const limited = await limitOr429(req, "apiV1Runs");
  if (limited) return limited;
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.split(";")[0]?.trim().toLowerCase() !== "multipart/form-data" || !/;\s*boundary=/i.test(contentType)) {
    return jsonError(415, "expected_multipart", "Send a multipart statement upload.", NO_STORE_HEADERS);
  }
  let identity;
  try { identity = await bearerIdentity(req); } catch { return apiError(503, "api_unavailable", "API authentication is temporarily unavailable."); }
  if (!identity?.keyId) return apiError(401, "unauthorized", "Provide a valid bearer API key.");
  const raw = await readBounded(req);
  if (raw instanceof Response) return raw;
  const form = await validateForm(req, raw, contentType);
  if (!form) return apiError(400, "invalid_multipart", "Upload one or more files using files, with optional JSON params and file_params.");

  let reservation: string | null;
  try { reservation = await reserveCall(identity.ownerId); } catch { return apiError(503, "usage_unavailable", "Usage limits are temporarily unavailable."); }
  if (!reservation) return apiError(429, "monthly_quota_exceeded", "The monthly API run quota has been reached.");

  let upstream: Response;
  try {
    upstream = await engineFetch("/v1/runs", { method: "POST", body: form, signal: req.signal });
  } catch {
    await settleCall(reservation, identity.keyId, false).catch(() => console.error("api_reservation_release_failed"));
    if (req.signal.aborted) return new Response(null, { status: 499 });
    return engineDown();
  }
  try {
    await settleCall(reservation, identity.keyId, upstream.ok);
  } catch {
    await upstream.body?.cancel().catch(() => undefined);
    console.error("api_metering_failed");
    return apiError(503, "metering_unavailable", "Run status is uncertain. Check usage before retrying.");
  }
  return relay(upstream, { ...NO_STORE_HEADERS, "x-accel-buffering": "no" });
}
