import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadSnapshot, isDownloadCount, roundedDownloads } from "@/lib/package-downloads";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("GET /api/package-downloads", () => {
  it("returns the live npm count for the fixed package URL", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ downloads: 61234, start: "2025-12-19", end: "2026-12-18", package: "@lumeo_hq/openbooks" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { GET } = await import("@/app/api/package-downloads/route");

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ downloads: 61234, start: "2025-12-19", end: "2026-12-18", live: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.npmjs.org/downloads/point/last-year/@lumeo_hq/openbooks",
      expect.objectContaining({ signal: expect.any(AbortSignal), cache: "no-store" }),
    );
  });

  it("falls back to the dated snapshot when npm fails or returns nonsense", async () => {
    for (const reply of [new Response("unavailable", { status: 503 }), Response.json({ downloads: -1, start: "x", end: "y" })]) {
      vi.resetModules();
      vi.stubGlobal("fetch", vi.fn(async () => reply));
      const { GET } = await import("@/app/api/package-downloads/route");
      expect(await (await GET()).json()).toEqual(downloadSnapshot);
    }
  });

  it("caches a live count instead of calling npm on every request", async () => {
    const fetchMock = vi.fn(async () => Response.json({ downloads: 70000, start: "2025-12-19", end: "2026-12-18" }));
    vi.stubGlobal("fetch", fetchMock);
    const { GET } = await import("@/app/api/package-downloads/route");
    await GET();
    await GET();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("download count helpers", () => {
  it("rounds down so the page never shows more than npm reports", () => {
    expect(roundedDownloads(60757)).toBe("60,000+");
    expect(roundedDownloads(54999)).toBe("50,000+");
    expect(roundedDownloads(4321)).toBe("4,000+");
    expect(roundedDownloads(999)).toBe("999");
  });

  it("accepts only well-formed counts from the API", () => {
    expect(isDownloadCount(downloadSnapshot)).toBe(true);
    expect(isDownloadCount({ downloads: 1.5, start: "2025-12-19", end: "2026-12-18", live: true })).toBe(false);
    expect(isDownloadCount({ downloads: 10, start: "2025-12-19", end: "2026-12-18" })).toBe(false);
  });
});
