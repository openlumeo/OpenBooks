import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@neondatabase/serverless", () => ({ neon: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ getAuth: vi.fn() }));
vi.mock("@/lib/site", () => ({ siteUrl: { origin: "https://example.com" } }));
vi.mock("@/lib/server/limiter", () => ({ limitOr429: vi.fn() }));

import { withApiRequestId } from "@/lib/server/api-v1";

afterEach(() => vi.restoreAllMocks());

describe("API v1 request logging", () => {
  it("logs only status and generated request id for handled failures", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await withApiRequestId(async () => Response.json({ error: "conflict" }, { status: 409 }));
    const requestId = response.headers.get("request-id");
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(warn).toHaveBeenCalledExactlyOnceWith("api_v1_handled_failure", { status: 409, requestId });
    expect(error).not.toHaveBeenCalled();
  });

  it("logs unexpected failures once without a duplicate handled-failure entry", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await withApiRequestId(async () => { throw new Error("sensitive detail"); });
    const requestId = response.headers.get("request-id");
    expect(response.status).toBe(500);
    expect(warn).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledExactlyOnceWith("api_v1_unhandled_error", { status: 500, requestId });
  });

  it("does not log successful responses", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await withApiRequestId(async () => Response.json({ ok: true }));
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });
});
