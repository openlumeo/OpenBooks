import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("GET /api/package-downloads", () => {
  it("fetches fixed npm package URLs and returns independently available validated counts", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/openbooks")) {
        return Response.json({ downloads: 39621 });
      }
      if (url.endsWith("/openbooks-mcp")) {
        return new Response("unavailable", { status: 503 });
      }
      throw new Error(`Unexpected npm URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const { GET } = await import("@/app/api/package-downloads/route");

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      openbooks: { count: 39621, period: "last-year" },
      mcp: { count: 19134, period: "2025-12-13:2026-12-12" },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.npmjs.org/downloads/point/last-year/@lumeo_hq/openbooks",
      expect.objectContaining({ signal: expect.any(AbortSignal), cache: "no-store" }),
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("rejects invalid npm counts without hiding the other package's count", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) =>
      String(input).endsWith("/openbooks")
        ? Response.json({ downloads: -1 })
        : Response.json({ downloads: 19134 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { GET } = await import("@/app/api/package-downloads/route");

    expect(await (await GET()).json()).toEqual({
      openbooks: { count: 39621, period: "2025-12-13:2026-12-12" },
      mcp: { count: 19134, period: "last-year" },
    });
  });
});
