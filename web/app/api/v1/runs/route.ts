import { jsonError, NO_STORE_HEADERS } from "@/lib/http";
import { limitOr429 } from "@/lib/server/limiter";
import { createHash, randomBytes } from "node:crypto";
import { acceptIdempotency, apiError, bearerIdentity, hasScope, hashIdempotencyKey, releaseIdempotency, reserveCall, reserveIdempotency, settleCall, withApiRequestId } from "@/lib/server/api-v1";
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

async function multipartFingerprint(form: FormData): Promise<string> {
  const hash = createHash("sha256");
  const encoder = new TextEncoder();
  const add = (bytes: Uint8Array) => {
    const length = new Uint8Array(4);
    new DataView(length.buffer).setUint32(0, bytes.byteLength);
    hash.update(length).update(bytes);
  };
  for (const [name, value] of form.entries()) {
    add(encoder.encode(name));
    if (typeof value === "string") {
      add(encoder.encode("text"));
      add(encoder.encode(value));
    } else {
      add(encoder.encode("file"));
      add(encoder.encode(value.name));
      add(encoder.encode(value.type));
      add(new Uint8Array(await value.arrayBuffer()));
    }
  }
  return hash.digest("hex");
}

function idempotencyError(result: "pending" | "accepted" | "conflict"): Response {
  const details = {
    pending: ["idempotency_in_progress", "A request with this Idempotency-Key is still in progress."],
    accepted: ["idempotency_replayed", "A request with this Idempotency-Key was already accepted."],
    conflict: ["idempotency_key_reused", "This Idempotency-Key was already used with different request contents."],
  } as const;
  const [error, message] = details[result];
  return apiError(409, error, message);
}

async function postRun(req: Request, requestId: string): Promise<Response> {
  const limited = await limitOr429(req, "apiV1Runs");
  if (limited) return limited;
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.split(";")[0]?.trim().toLowerCase() !== "multipart/form-data" || !/;\s*boundary=/i.test(contentType)) {
    return jsonError(415, "expected_multipart", "Send a multipart statement upload.", NO_STORE_HEADERS);
  }
  let identity;
  try { identity = await bearerIdentity(req); } catch { return apiError(503, "api_unavailable", "API authentication is temporarily unavailable."); }
  if (!identity?.keyId) return apiError(401, "unauthorized", "Provide a valid bearer API key.");
  if (!hasScope(identity.scopes, "runs:write")) return apiError(403, "insufficient_scope", "This API key does not have the runs:write scope.");
  const raw = await readBounded(req);
  if (raw instanceof Response) return raw;
  const form = await validateForm(req, raw, contentType);
  if (!form) return apiError(400, "invalid_multipart", "Upload one or more files using files, with optional JSON params and file_params.");

  const idempotencyValue = req.headers.get("idempotency-key");
  let idempotencyKeyHash: string | null = null;
  let idempotencyReservationId: string | null = null;
  let fingerprint: string | null = null;
  if (idempotencyValue !== null) {
    if (!idempotencyValue.trim() || idempotencyValue.length > 255 || /[\u0000-\u001f\u007f]/.test(idempotencyValue)) {
      return apiError(400, "invalid_idempotency_key", "Idempotency-Key must be 1 to 255 printable characters.");
    }
    try {
      idempotencyKeyHash = hashIdempotencyKey(idempotencyValue);
      idempotencyReservationId = randomBytes(16).toString("hex");
      fingerprint = await multipartFingerprint(form);
      const result = await reserveIdempotency(identity.ownerId, idempotencyKeyHash, fingerprint, idempotencyReservationId);
      if (result !== "reserved") return idempotencyError(result);
    } catch {
      return apiError(503, "idempotency_unavailable", "Idempotency protection is temporarily unavailable.");
    }
  }

  let reservation: string | null;
  try { reservation = await reserveCall(identity.ownerId); } catch {
    if (idempotencyKeyHash && idempotencyReservationId) await releaseIdempotency(identity.ownerId, idempotencyKeyHash, idempotencyReservationId).catch(() => undefined);
    return apiError(503, "usage_unavailable", "Usage limits are temporarily unavailable.");
  }
  if (!reservation) {
    if (idempotencyKeyHash && idempotencyReservationId) await releaseIdempotency(identity.ownerId, idempotencyKeyHash, idempotencyReservationId).catch(() => undefined);
    return apiError(429, "monthly_quota_exceeded", "The monthly API run quota has been reached.");
  }

  let upstream: Response;
  try {
    upstream = await engineFetch("/v1/runs", { method: "POST", body: form, signal: req.signal, headers: { "x-request-id": requestId } });
  } catch {
    await settleCall(reservation, identity.keyId, false).catch(() => undefined);
    // A transport failure can occur after the engine accepted the request; retain the key during uncertainty.
    if (req.signal.aborted) return new Response(null, { status: 499 });
    return engineDown();
  }
  try {
    await settleCall(reservation, identity.keyId, upstream.ok);
    if (upstream.ok && idempotencyKeyHash && idempotencyReservationId && fingerprint) await acceptIdempotency(identity.ownerId, idempotencyKeyHash, fingerprint, idempotencyReservationId);
    if (!upstream.ok && idempotencyKeyHash && idempotencyReservationId) await releaseIdempotency(identity.ownerId, idempotencyKeyHash, idempotencyReservationId);
  } catch {
    await upstream.body?.cancel().catch(() => undefined);
    return apiError(503, "metering_unavailable", "Run status is uncertain. Check usage before retrying.");
  }
  return relay(upstream, { ...NO_STORE_HEADERS, "x-accel-buffering": "no" });
}

export async function POST(req: Request): Promise<Response> {
  return withApiRequestId((requestId) => postRun(req, requestId));
}
