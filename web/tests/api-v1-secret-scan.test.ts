import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { neonMock, limitOr429Mock } = vi.hoisted(() => ({
  neonMock: vi.fn(),
  limitOr429Mock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@neondatabase/serverless", () => ({ neon: neonMock }));
vi.mock("@/lib/auth/server", () => ({ getAuth: () => ({ getSession: async () => ({ data: null }) }) }));
vi.mock("@/lib/site", () => ({ siteUrl: { origin: "https://example.com" } }));
vi.mock("@/lib/server/limiter", () => ({ limitOr429: limitOr429Mock }));

import { POST as secretScanPost } from "@/app/api/v1/internal/secret-scan/route";

const SCAN_TOKEN = "scan-secret-token";

function keyId(index: number): string {
  return index.toString(16).padStart(32, "0");
}

function tokenFor(index: number): string {
  return `ob_live_${keyId(index)}_${"e".repeat(64)}`;
}

function storedHashFor(index: number): string {
  return createHash("sha256").update(tokenFor(index)).digest("hex");
}

function scanRequest(tokens: string[]): Request {
  return new Request("https://example.com/api/v1/internal/secret-scan", {
    method: "POST",
    headers: { authorization: `Bearer ${SCAN_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ tokens }),
  });
}

function updateCallsWith(sqlMock: ReturnType<typeof vi.fn>, fragment: string): unknown[][] {
  return (sqlMock.mock.calls as unknown[][]).filter((call) => (call[0] as TemplateStringsArray).join("?").includes(fragment));
}

function statementsContaining(sqlMock: ReturnType<typeof vi.fn>, fragment: string): number {
  return updateCallsWith(sqlMock, fragment).length;
}

beforeEach(() => {
  process.env.DATABASE_URL = "postgres://example.test/db";
  process.env.OPENBOOKS_SECRET_SCAN_TOKEN = SCAN_TOKEN;
  limitOr429Mock.mockReset().mockResolvedValue(null);
  neonMock.mockReset();
});

describe("POST /api/v1/internal/secret-scan batching and limits", () => {
  it("rejects more than 50 distinct key ids without touching the database", async () => {
    const sqlMock = vi.fn();
    neonMock.mockReturnValue(sqlMock);
    const tokens = Array.from({ length: 51 }, (_, index) => tokenFor(index + 1));
    const res = await secretScanPost(scanRequest(tokens));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "too_many_key_ids" });
    expect(sqlMock).not.toHaveBeenCalled();
  });

  it("accepts exactly 50 distinct key ids in one batched lookup", async () => {
    const sqlMock = vi.fn().mockResolvedValueOnce([]);
    neonMock.mockReturnValue(sqlMock);
    const tokens = Array.from({ length: 50 }, (_, index) => tokenFor(index + 1));
    const res = await secretScanPost(scanRequest(tokens));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ revoked: 0 });
    expect(sqlMock).toHaveBeenCalledTimes(1);
    expect(statementsContaining(sqlMock, "= any(")).toBe(1);
  });

  it("returns 429 from the limiter before reading tokens", async () => {
    limitOr429Mock.mockResolvedValueOnce(Response.json({ error: "rate_limited" }, { status: 429 }));
    const sqlMock = vi.fn();
    neonMock.mockReturnValue(sqlMock);
    const res = await secretScanPost(scanRequest([tokenFor(1)]));
    expect(res.status).toBe(429);
    expect(sqlMock).not.toHaveBeenCalled();
  });

  it("revokes all matched keys with a single update and reports the count", async () => {
    const sqlMock = vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join("?");
      if (text.includes("select id, key_hash")) {
        return [
          { id: keyId(1), key_hash: storedHashFor(1) },
          { id: keyId(2), key_hash: storedHashFor(2) },
          { id: keyId(3), key_hash: storedHashFor(99) },
        ];
      }
      if (text.includes("update public.api_v1_keys")) {
        return (values[0] as string[]).map((id) => ({ id }));
      }
      return [];
    });
    neonMock.mockReturnValue(sqlMock);
    const res = await secretScanPost(scanRequest([tokenFor(1), tokenFor(2), tokenFor(3)]));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ revoked: 2 });
    expect(statementsContaining(sqlMock, "update public.api_v1_keys")).toBe(1);
  });

  it("returns 503 without a revoked count when the revocation statement fails", async () => {
    const sqlMock = vi.fn(async (strings: TemplateStringsArray) => {
      const text = strings.join("?");
      if (text.includes("select id, key_hash")) {
        return [
          { id: keyId(1), key_hash: storedHashFor(1) },
          { id: keyId(2), key_hash: storedHashFor(2) },
        ];
      }
      throw new Error("connection reset");
    });
    neonMock.mockReturnValue(sqlMock);
    const res = await secretScanPost(scanRequest([tokenFor(1), tokenFor(2)]));
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(text).not.toContain("revoked");
    const updateCalls = updateCallsWith(sqlMock, "update public.api_v1_keys");
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0]?.[1]).toEqual([keyId(1), keyId(2)]);
  });
});
