import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({
  user: { id: "user-123" } as { id: string } | null,
  engineFetch: vi.fn(),
  engineDown: vi.fn(() => Response.json({ error: "engine_unreachable" }, { status: 502 })),
  relay: vi.fn((upstream: Response, extra: Record<string, string> = {}) => {
    const headers = new Headers(upstream.headers);
    for (const [name, value] of Object.entries(extra)) headers.set(name, value);
    return new Response(upstream.body, { status: upstream.status, headers });
  }),
  limitOr429: vi.fn(),
}));
vi.mock("@/lib/auth/server", () => ({
  getAuth: () => ({ getSession: async () => ({ data: state.user ? { user: state.user } : null }) }),
}));
vi.mock("@/lib/server/engine", () => ({
  engineFetch: state.engineFetch,
  engineDown: state.engineDown,
  relay: state.relay,
}));
vi.mock("@/lib/server/limiter", () => ({ limitOr429: state.limitOr429 }));

import { GET as listOriginals } from "@/app/api/retained-originals/route";
import { GET as downloadOriginal } from "@/app/api/retained-originals/[id]/route";

beforeEach(() => {
  state.user = { id: "user-123" };
  state.engineFetch.mockReset();
  state.engineFetch.mockResolvedValue(Response.json({ items: [] }));
  state.engineDown.mockClear();
  state.relay.mockClear();
  state.limitOr429.mockReset();
  state.limitOr429.mockResolvedValue(null);
  vi.stubEnv("OPENBOOKS_RETENTION_ENABLED", "1");
});

afterEach(() => vi.unstubAllEnvs());

describe("retained original APIs", () => {
  it("derives the owner from the signed-in session for listing", async () => {
    const res = await listOriginals(new Request("http://localhost/api/retained-originals"));
    const [path, init] = state.engineFetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/v1/retained-originals");
    expect(new Headers(init.headers).get("x-openbooks-retain-owner")).toBe(
      createHash("sha256").update("user-123").digest("hex"),
    );
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("requires a session and rejects malformed download IDs", async () => {
    state.user = null;
    expect((await listOriginals(new Request("http://localhost/api/retained-originals"))).status).toBe(401);
    const malformed = await downloadOriginal(new Request("http://localhost/api/retained-originals/not-an-id"), {
      params: Promise.resolve({ id: "not-an-id" }),
    });
    expect(malformed.status).toBe(404);
    expect(state.engineFetch).not.toHaveBeenCalled();
  });

  it("forwards only the validated identifier and session-derived owner", async () => {
    state.engineFetch.mockResolvedValueOnce(new Response("encrypted source", {
      headers: { "content-type": "application/octet-stream", "content-disposition": "attachment; filename=report.pdf" },
    }));
    const id = "a".repeat(32);
    const res = await downloadOriginal(new Request(`http://localhost/api/retained-originals/${id}`), {
      params: Promise.resolve({ id }),
    });
    const [path, init] = state.engineFetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe(`/v1/retained-originals/${id}`);
    expect(new Headers(init.headers).get("x-openbooks-retain-owner")).toBe(
      createHash("sha256").update("user-123").digest("hex"),
    );
    expect(res.headers.get("content-disposition")).toBe("attachment; filename=report.pdf");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
