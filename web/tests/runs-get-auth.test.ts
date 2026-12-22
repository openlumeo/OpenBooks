import { beforeEach, describe, expect, it, vi } from "vitest";

const { getSessionMock, proxyJobStatusMock } = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
  proxyJobStatusMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/server", () => ({ getAuth: () => ({ getSession: getSessionMock }) }));
vi.mock("@/lib/server/limiter", () => ({ limitOr429: async () => null }));
vi.mock("@/lib/server/engine", () => ({
  proxyJobStatus: proxyJobStatusMock,
  proxyUpload: vi.fn(),
}));

import { GET } from "@/app/api/runs/route";

beforeEach(() => {
  getSessionMock.mockReset();
  proxyJobStatusMock.mockReset().mockResolvedValue(Response.json({ status: "ok" }));
});

describe("GET /api/runs", () => {
  it("returns 401 JSON without proxying when there is no session", async () => {
    getSessionMock.mockResolvedValue({ data: null });
    const res = await GET(new Request("https://example.com/api/runs?id=abc"));
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ error: "Unauthorized" });
    expect(proxyJobStatusMock).not.toHaveBeenCalled();
  });

  it("proxies job status for a signed-in user", async () => {
    getSessionMock.mockResolvedValue({ data: { user: { id: "user-1" } } });
    const res = await GET(new Request("https://example.com/api/runs?id=abc"));
    expect(res.status).toBe(200);
    expect(proxyJobStatusMock).toHaveBeenCalledWith(expect.any(Request), "/v1/runs");
  });
});
