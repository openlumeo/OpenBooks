import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({
  bearerIdentity: vi.fn(),
  reserveCall: vi.fn(),
  settleCall: vi.fn(),
  reserveIdempotency: vi.fn(),
  acceptIdempotency: vi.fn(),
  releaseIdempotency: vi.fn(),
  hashIdempotencyKey: vi.fn((value: string) => `hash:${value}`),
  withApiRequestId: vi.fn(async (handler: (id: string) => Promise<Response>) => {
    const id = "123e4567-e89b-42d3-a456-426614174000";
    const response = await handler(id);
    const headers = new Headers(response.headers);
    headers.set("request-id", id);
    headers.set("x-request-id", id);
    return new Response(response.body, { status: response.status, headers });
  }),
  limitOr429: vi.fn(),
  engineFetch: vi.fn(),
  relay: vi.fn((upstream: Response, extra: Record<string, string> = {}) => {
    const headers = new Headers(upstream.headers);
    for (const [key, value] of Object.entries(extra)) headers.set(key, value);
    return new Response(upstream.body, { status: upstream.status, headers });
  }),
}));

vi.mock("@/lib/server/api-v1", () => ({
  apiError: (status: number, error: string, message: string) => Response.json({ error, message }, { status }),
  hasScope: (granted: readonly string[] | null | undefined, required: string) => Array.isArray(granted) && granted.includes(required),
  bearerIdentity: state.bearerIdentity,
  reserveCall: state.reserveCall,
  settleCall: state.settleCall,
  reserveIdempotency: state.reserveIdempotency,
  acceptIdempotency: state.acceptIdempotency,
  releaseIdempotency: state.releaseIdempotency,
  hashIdempotencyKey: state.hashIdempotencyKey,
  withApiRequestId: state.withApiRequestId,
}));
vi.mock("@/lib/server/limiter", () => ({ limitOr429: state.limitOr429 }));
vi.mock("@/lib/server/engine", () => ({
  engineFetch: state.engineFetch,
  engineDown: () => Response.json({ error: "engine_unreachable" }, { status: 502 }),
  relay: state.relay,
}));

import { POST } from "@/app/api/v1/runs/route";

beforeEach(() => {
  state.bearerIdentity.mockReset().mockResolvedValue({ ownerId: "account-1", keyId: "a".repeat(32), scopes: ["runs:write", "usage:read"] });
  state.reserveCall.mockReset().mockResolvedValue("b".repeat(32));
  state.settleCall.mockReset().mockResolvedValue(undefined);
  state.reserveIdempotency.mockReset().mockResolvedValue("reserved");
  state.acceptIdempotency.mockReset().mockResolvedValue(undefined);
  state.releaseIdempotency.mockReset().mockResolvedValue(undefined);
  state.hashIdempotencyKey.mockClear();
  state.limitOr429.mockReset().mockResolvedValue(null);
  state.engineFetch.mockReset().mockResolvedValue(new Response("event: run.done\ndata: {}\n\n", { headers: { "content-type": "text/event-stream" } }));
  state.relay.mockClear();
});

afterEach(() => vi.restoreAllMocks());

async function multipartRequest(extraHeaders: Record<string, string> = {}, fileText = "statement") {
  const form = new FormData();
  form.append("files", new File([fileText], "statement.csv", { type: "text/csv" }));
  form.append("params", JSON.stringify({}));
  const draft = new Request("http://localhost/api/v1/runs", { method: "POST", body: form });
  const body = await draft.arrayBuffer();
  const headers = new Headers(draft.headers);
  headers.set("content-length", String(body.byteLength));
  headers.set("authorization", "Bearer ob_live_private-token");
  for (const [key, value] of Object.entries(extraHeaders)) headers.set(key, value);
  return new Request("http://localhost/api/v1/runs", { method: "POST", headers, body });
}

describe("v1 statement runs", () => {
  it("rejects bearer keys without the runs:write scope before reserving quota or calling the engine", async () => {
    state.bearerIdentity.mockResolvedValueOnce({ ownerId: "account-1", keyId: "a".repeat(32), scopes: ["usage:read", "keys:manage"] });
    const response = await POST(await multipartRequest());
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: "insufficient_scope" });
    expect(state.reserveCall).not.toHaveBeenCalled();
    expect(state.engineFetch).not.toHaveBeenCalled();
  });

  it("keeps the reservation when the acceptance write is uncertain", async () => {
    state.settleCall.mockRejectedValueOnce(new Error("database unavailable"));
    expect((await POST(await multipartRequest())).status).toBe(503);
    expect(state.settleCall).toHaveBeenCalledTimes(1);
  });

  it("rejects over-quota runs before inference", async () => {
    state.reserveCall.mockResolvedValueOnce(null);
    const response = await POST(await multipartRequest({ "idempotency-key": "quota-limited" }));
    expect(response.status).toBe(429);
    expect(response.headers.get("request-id")).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.headers.get("x-request-id")).toBe(response.headers.get("request-id"));
    expect(state.engineFetch).not.toHaveBeenCalled();
    expect(state.releaseIdempotency).toHaveBeenCalledTimes(1);
  });
  it("releases the idempotency reservation when quota reservation fails before inference", async () => {
    state.reserveCall.mockRejectedValueOnce(new Error("usage database unavailable"));
    const response = await POST(await multipartRequest({ "idempotency-key": "quota-unavailable" }));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: "usage_unavailable" });
    expect(state.releaseIdempotency).toHaveBeenCalledTimes(1);
    expect(state.engineFetch).not.toHaveBeenCalled();
  });
  it("validates bounded multipart, strips bearer auth upstream, and meters accepted streams", async () => {
    const response = await POST(await multipartRequest());
    expect(response.status).toBe(200);
    expect(response.headers.get("x-accel-buffering")).toBe("no");
    const [path, init] = state.engineFetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/v1/runs");
    expect(response.headers.get("request-id")).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Headers(init.headers).get("x-request-id")).toBe(response.headers.get("request-id"));
    expect(new Headers(init.headers).has("authorization")).toBe(false);
    expect(new Headers(init.headers).has("x-openbooks-key")).toBe(false);
    expect((init.body as FormData).get("files")).toBeInstanceOf(File);
    expect(state.settleCall).toHaveBeenCalledWith("b".repeat(32), "a".repeat(32), true);
  });

  it("rejects oversized requests before reading the multipart body", async () => {
    const request = new Request("http://localhost/api/v1/runs", {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=x", "content-length": String(4 * 1024 * 1024 + 1) },
      body: "unused",
    });
    const response = await POST(request);
    expect(response.status).toBe(413);
    expect(state.engineFetch).not.toHaveBeenCalled();
    expect(state.reserveCall).not.toHaveBeenCalled();
  });

  it("releases quota reservations when the engine rejects a call", async () => {
    state.engineFetch.mockResolvedValueOnce(new Response("bad statement", { status: 422, headers: { "content-type": "application/json" } }));
    const response = await POST(await multipartRequest());
    expect(response.status).toBe(422);
    expect(state.settleCall).toHaveBeenCalledWith("b".repeat(32), "a".repeat(32), false);
  });

  it("accepts an idempotency key only once and rejects pending duplicates before reserving quota", async () => {
    state.reserveIdempotency.mockResolvedValueOnce("reserved").mockResolvedValueOnce("pending");
    const first = await POST(await multipartRequest({ "idempotency-key": "request-1" }));
    const duplicate = await POST(await multipartRequest({ "idempotency-key": "request-1" }));
    expect(first.status).toBe(200);
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({ error: "idempotency_in_progress" });
    expect(state.reserveCall).toHaveBeenCalledTimes(1);
    const firstFingerprint = state.reserveIdempotency.mock.calls[0]?.[2];
    const duplicateFingerprint = state.reserveIdempotency.mock.calls[1]?.[2];
    expect(firstFingerprint).toBe(duplicateFingerprint);
    expect(state.acceptIdempotency).toHaveBeenCalledTimes(1);
  });

  it("returns distinct conflicts for accepted replays and changed contents", async () => {
    state.reserveIdempotency.mockResolvedValueOnce("accepted").mockResolvedValueOnce("conflict");
    const accepted = await POST(await multipartRequest({ "idempotency-key": "request-2" }));
    const conflict = await POST(await multipartRequest({ "idempotency-key": "request-2" }, "different statement"));
    expect(accepted.status).toBe(409);
    expect(await accepted.json()).toMatchObject({ error: "idempotency_replayed" });
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ error: "idempotency_key_reused" });
    expect(state.reserveCall).not.toHaveBeenCalled();
    expect(state.engineFetch).not.toHaveBeenCalled();
    expect(state.reserveIdempotency.mock.calls[0]?.[2]).not.toBe(state.reserveIdempotency.mock.calls[1]?.[2]);
  });
});
