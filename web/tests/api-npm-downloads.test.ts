import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

function makeRequest(ip = "203.0.113.10"): Request {
  return new Request("http://localhost/api/npm-downloads", {
    headers: { "cf-connecting-ip": ip },
  });
}

function makeWeekResponse(pkg: string) {
  return {
    package: pkg,
    start: "2026-12-16",
    end: "2026-12-22",
    downloads: [
      { day: "2026-12-16", downloads: 100 },
      { day: "2026-12-17", downloads: 200 },
      { day: "2026-12-18", downloads: 300 },
      { day: "2026-12-19", downloads: 400 },
      { day: "2026-12-20", downloads: 500 },
      { day: "2026-12-21", downloads: 600 },
      { day: "2026-12-22", downloads: 700 },
    ],
  };
}

function mockNpmFetch() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/range/last-week/@lumeo_hq/openbooks")) {
      return Response.json(makeWeekResponse("@lumeo_hq/openbooks"));
    }
    if (url.endsWith("/range/last-week/@lumeo_hq/openbooks-mcp")) {
      return Response.json(makeWeekResponse("@lumeo_hq/openbooks-mcp"));
    }
    if (url.endsWith("/point/2026-11-18:2026-12-22/@lumeo_hq/openbooks")) {
      return Response.json({
        package: "@lumeo_hq/openbooks",
        start: "2026-11-18",
        end: "2026-12-22",
        downloads: 80478,
      });
    }
    if (url.endsWith("/point/2026-11-24:2026-12-22/@lumeo_hq/openbooks-mcp")) {
      return Response.json({
        package: "@lumeo_hq/openbooks-mcp",
        start: "2026-11-24",
        end: "2026-12-22",
        downloads: 41268,
      });
    }
    return new Response("not found", { status: 404 });
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.resetModules();
});

describe("GET /api/npm-downloads", () => {
  it("returns live counts in production even when DATABASE_URL is unset", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DATABASE_URL", "");
    const fetchMock = mockNpmFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { GET } = await import("@/app/api/npm-downloads/route");
    const response = await GET(makeRequest("203.0.113.11"));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("s-maxage=300");
    const body = await response.json();
    expect(body).toEqual([
      {
        start: "2026-12-16",
        end: "2026-12-22",
        daily: [100, 200, 300, 400, 500, 600, 700],
        total: 80478,
      },
      {
        start: "2026-12-16",
        end: "2026-12-22",
        daily: [100, 200, 300, 400, 500, 600, 700],
        total: 41268,
      },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("caches complete responses in memory for 5 minutes and falls back to stale cache on upstream error", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-23T12:00:00Z"));
    const fetchMock = mockNpmFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { GET } = await import("@/app/api/npm-downloads/route");
    const first = await GET(makeRequest("203.0.113.12"));
    expect(first.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(4);

    // Second request inside the 5-minute TTL hits RAM cache.
    const second = await GET(makeRequest("203.0.113.13"));
    expect(second.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(4);

    // Advance past 5-minute TTL and simulate upstream failure -> returns last known good counts.
    vi.advanceTimersByTime(5 * 60 * 1000 + 1000);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("upstream down", { status: 503 })));
    const third = await GET(makeRequest("203.0.113.14"));
    expect(third.status).toBe(200);
    const body = await third.json();
    expect(body[0]?.total).toBe(80478);
    expect(body[1]?.total).toBe(41268);
  });

  it("rate-limits abusive bursts with 429 and retry-after", async () => {
    const fetchMock = mockNpmFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { GET } = await import("@/app/api/npm-downloads/route");
    const ip = "203.0.113.99";
    for (let i = 0; i < 30; i += 1) {
      const res = await GET(makeRequest(ip));
      expect(res.status).toBe(200);
    }
    const blocked = await GET(makeRequest(ip));
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await blocked.json()).toMatchObject({ error: "rate_limited" });
  });
});
