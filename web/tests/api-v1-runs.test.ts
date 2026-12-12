import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({
  bearerIdentity: vi.fn(),
  reserveCall: vi.fn(),
  settleCall: vi.fn(),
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
  bearerIdentity: state.bearerIdentity,
  reserveCall: state.reserveCall,
  settleCall: state.settleCall,
}));
vi.mock("@/lib/server/limiter", () => ({ limitOr429: state.limitOr429 }));
vi.mock("@/lib/server/engine", () => ({
  engineFetch: state.engineFetch,
  engineDown: () => Response.json({ error: "engine_unreachable" }, { status: 502 }),
  relay: state.relay,
}));

import { POST } from "@/app/api/v1/runs/route";

beforeEach(() => {
  state.bearerIdentity.mockReset().mockResolvedValue({ ownerId: "account-1", keyId: "a".repeat(32) });
  state.reserveCall.mockReset().mockResolvedValue("b".repeat(32));
  state.settleCall.mockReset().mockResolvedValue(undefined);
  state.limitOr429.mockReset().mockResolvedValue(null);
  state.engineFetch.mockReset().mockResolvedValue(new Response("event: run.done\ndata: {}\n\n", { headers: { "content-type": "text/event-stream" } }));
  state.relay.mockClear();
});

afterEach(() => vi.restoreAllMocks());

async function multipartRequest(extraHeaders: Record<string, string> = {}) {
  const form = new FormData();
  form.append("files", new File(["statement"], "statement.csv", { type: "text/csv" }));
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
  it("keeps the reservation when the acceptance write is uncertain", async () => {
    state.settleCall.mockRejectedValueOnce(new Error("database unavailable"));
    expect((await POST(await multipartRequest())).status).toBe(503);
    expect(state.settleCall).toHaveBeenCalledTimes(1);
  });

  it("rejects over-quota runs before inference", async () => {
    state.reserveCall.mockResolvedValueOnce(null);
    expect((await POST(await multipartRequest())).status).toBe(429);
    expect(state.engineFetch).not.toHaveBeenCalled();
  });
  it("validates bounded multipart, strips bearer auth upstream, and meters accepted streams", async () => {
    const response = await POST(await multipartRequest());
    expect(response.status).toBe(200);
    expect(response.headers.get("x-accel-buffering")).toBe("no");
    const [path, init] = state.engineFetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/v1/runs");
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
});
