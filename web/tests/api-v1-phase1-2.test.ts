import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { neonMock, getSessionMock, limitOr429Mock } = vi.hoisted(() => ({
  neonMock: vi.fn(),
  getSessionMock: vi.fn(),
  limitOr429Mock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@neondatabase/serverless", () => ({ neon: neonMock }));
vi.mock("@/lib/auth/server", () => ({
  getAuth: () => ({ getSession: getSessionMock }),
}));
vi.mock("@/lib/site", () => ({ siteUrl: { origin: "https://example.com" } }));
vi.mock("@/lib/server/limiter", () => ({ limitOr429: limitOr429Mock }));

import {
  API_V1_SCOPES,
  apiError,
  apiErrorWithRequestId,
  extractObLiveKeyIds,
  hasScope,
  withApiRequestId,
} from "@/lib/server/api-v1";
import { POST as rotatePost } from "@/app/api/v1/keys/[id]/rotate/route";
import { POST as secretScanPost } from "@/app/api/v1/internal/secret-scan/route";

const VALID_ID = "0123456789abcdef0123456789abcdef";
const OTHER_ID = "fedcba9876543210fedcba9876543210";
const VALID_SECRET_HEX = "a".repeat(64);
const VALID_TOKEN = `ob_live_${VALID_ID}_${VALID_SECRET_HEX}`;
const VALID_TOKEN_HASH = createHash("sha256").update(VALID_TOKEN).digest("hex");

const ORIGINAL_DB_URL = process.env.DATABASE_URL;
const ORIGINAL_SCAN_TOKEN = process.env.OPENBOOKS_SECRET_SCAN_TOKEN;

beforeEach(() => {
  process.env.DATABASE_URL = "postgres://example.test/db";
  process.env.OPENBOOKS_SECRET_SCAN_TOKEN = "scan-secret-token";
  limitOr429Mock.mockResolvedValue(null);
  getSessionMock.mockResolvedValue({ data: { user: { id: "user-123" } } });
  neonMock.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
  if (ORIGINAL_DB_URL === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = ORIGINAL_DB_URL;
  if (ORIGINAL_SCAN_TOKEN === undefined) delete process.env.OPENBOOKS_SECRET_SCAN_TOKEN;
  else process.env.OPENBOOKS_SECRET_SCAN_TOKEN = ORIGINAL_SCAN_TOKEN;
});

describe("api-v1 Phase 1 & 2 helpers", () => {
  it("preserves valid caller-supplied x-request-id", async () => {
    const req = new Request("https://example.com/api/v1/test", {
      headers: { "x-request-id": "req_123.abc-456" },
    });
    const res = await withApiRequestId(async (rid) => Response.json({ rid }), req);
    expect(res.headers.get("request-id")).toBe("req_123.abc-456");
    expect(res.headers.get("x-request-id")).toBe("req_123.abc-456");
    expect(await res.json()).toEqual({ rid: "req_123.abc-456" });
  });

  it("replaces invalid caller-supplied x-request-id with generated UUID", async () => {
    const req = new Request("https://example.com/api/v1/test", {
      headers: { "x-request-id": "bad id with spaces!" },
    });
    const res = await withApiRequestId(async (rid) => Response.json({ rid }), req);
    const rid = res.headers.get("request-id");
    expect(rid).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.headers.get("x-request-id")).toBe(rid);
  });

  it("replaces overly long caller-supplied x-request-id", async () => {
    const req = new Request("https://example.com/api/v1/test", {
      headers: { "x-request-id": "a".repeat(129) },
    });
    const res = await withApiRequestId(async () => Response.json({ ok: true }), req);
    expect(res.headers.get("request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("keeps apiError shape backward compatible and includes request_id only when passed", async () => {
    const legacy = await apiError(400, "bad_request", "Nope").json();
    expect(legacy).toEqual({ error: "bad_request", message: "Nope" });
    expect("request_id" in legacy).toBe(false);

    const withId = await apiErrorWithRequestId(404, "not_found", "Missing", "req-1").json();
    expect(withId).toEqual({ error: "not_found", message: "Missing", request_id: "req-1" });
  });

  it("exports API_V1_SCOPES and evaluates hasScope safely", () => {
    expect(API_V1_SCOPES).toEqual(["runs:write", "usage:read", "keys:manage"]);
    expect(hasScope(["runs:write", "usage:read"], "runs:write")).toBe(true);
    expect(hasScope(["runs:write"], "keys:manage")).toBe(false);
    expect(hasScope(null, "usage:read")).toBe(false);
    expect(hasScope(undefined, "usage:read")).toBe(false);
  });

  it("extracts and deduplicates valid ob_live key IDs", () => {
    const otherToken = `ob_live_${OTHER_ID}_${"b".repeat(64)}`;
    const malformed = `ob_live_${VALID_ID}_short`;
    const text = `prefix ${VALID_TOKEN} dup ${VALID_TOKEN} bad ${malformed} second ${otherToken}`;
    expect(extractObLiveKeyIds(text)).toEqual([VALID_ID, OTHER_ID]);
    expect(extractObLiveKeyIds("")).toEqual([]);
  });
});

describe("POST /api/v1/keys/[id]/rotate", () => {
  it("rejects cross-origin requests with request-id", async () => {
    const req = new Request(`https://example.com/api/v1/keys/${VALID_ID}/rotate`, {
      method: "POST",
      headers: { origin: "https://evil.example", "x-request-id": "rot-origin-1" },
    });
    const res = await rotatePost(req, { params: Promise.resolve({ id: VALID_ID }) });
    expect(res.status).toBe(403);
    expect(res.headers.get("request-id")).toBe("rot-origin-1");
    expect((await res.json()).request_id).toBe("rot-origin-1");
  });

  it("rejects invalid key IDs", async () => {
    const req = new Request("https://example.com/api/v1/keys/not-hex/rotate", {
      method: "POST",
      headers: { origin: "https://example.com" },
    });
    const res = await rotatePost(req, { params: Promise.resolve({ id: "not-hex" }) });
    expect(res.status).toBe(404);
  });

  it("rejects unauthenticated requests", async () => {
    getSessionMock.mockResolvedValue({ data: null });
    const req = new Request(`https://example.com/api/v1/keys/${VALID_ID}/rotate`, {
      method: "POST",
      headers: { origin: "https://example.com" },
    });
    const res = await rotatePost(req, { params: Promise.resolve({ id: VALID_ID }) });
    expect(res.status).toBe(401);
  });

  it("rejects out-of-range grace_hours", async () => {
    const req = new Request(`https://example.com/api/v1/keys/${VALID_ID}/rotate`, {
      method: "POST",
      headers: { origin: "https://example.com", "content-type": "application/json" },
      body: JSON.stringify({ grace_hours: 169 }),
    });
    const res = await rotatePost(req, { params: Promise.resolve({ id: VALID_ID }) });
    expect(res.status).toBe(422);
    expect((await res.json()).error).toBe("invalid_grace_hours");
  });

  it("rotates an existing key with custom grace_hours and references rotated_from", async () => {
    const sqlMock = vi
      .fn()
      .mockResolvedValueOnce([
        { id: VALID_ID, name: "Production", scopes: ["runs:write", "usage:read"], monthly_cap: 50 },
      ])
      .mockResolvedValueOnce([
        {
          id: OTHER_ID,
          name: "Production",
          prefix: `ob_live_${OTHER_ID.slice(0, 8)}`,
          created_at: "2026-12-22T12:00:00.000Z",
          rotated_from: VALID_ID,
        },
      ]);
    neonMock.mockReturnValue(sqlMock);

    const req = new Request(`https://example.com/api/v1/keys/${VALID_ID}/rotate`, {
      method: "POST",
      headers: {
        origin: "https://example.com",
        "content-type": "application/json",
        "x-request-id": "rot-ok-1",
      },
      body: JSON.stringify({ grace_hours: 48 }),
    });
    const res = await rotatePost(req, { params: Promise.resolve({ id: VALID_ID }) });
    expect(res.status).toBe(201);
    expect(res.headers.get("request-id")).toBe("rot-ok-1");
    const json = await res.json();
    expect(json.rotated_from).toBe(VALID_ID);
    expect(json.previous_key_id).toBe(VALID_ID);
    expect(typeof json.previous_expires_at).toBe("string");
    expect(json.key).toMatch(/^ob_live_[a-f0-9]{32}_[a-f0-9]{64}$/);
    expect(sqlMock).toHaveBeenCalledTimes(2);
  });

  it("returns 404 when the key to rotate does not exist", async () => {
    neonMock.mockReturnValue(vi.fn().mockResolvedValueOnce([]));
    const req = new Request(`https://example.com/api/v1/keys/${VALID_ID}/rotate`, {
      method: "POST",
      headers: { origin: "https://example.com" },
    });
    const res = await rotatePost(req, { params: Promise.resolve({ id: VALID_ID }) });
    expect(res.status).toBe(404);
  });
});

describe("POST /api/v1/internal/secret-scan", () => {
  it("returns 503 when OPENBOOKS_SECRET_SCAN_TOKEN is not configured", async () => {
    delete process.env.OPENBOOKS_SECRET_SCAN_TOKEN;
    const req = new Request("https://example.com/api/v1/internal/secret-scan", {
      method: "POST",
      headers: { authorization: "Bearer anything", "content-type": "application/json" },
      body: JSON.stringify({ tokens: [] }),
    });
    const res = await secretScanPost(req);
    expect(res.status).toBe(503);
  });

  it("returns 401 when bearer token is invalid", async () => {
    const req = new Request("https://example.com/api/v1/internal/secret-scan", {
      method: "POST",
      headers: { authorization: "Bearer wrong-token", "content-type": "application/json" },
      body: JSON.stringify({ tokens: [] }),
    });
    const res = await secretScanPost(req);
    expect(res.status).toBe(401);
  });

  it("returns 400 when tokens array is missing or malformed", async () => {
    const req = new Request("https://example.com/api/v1/internal/secret-scan", {
      method: "POST",
      headers: { authorization: "Bearer scan-secret-token", "content-type": "application/json" },
      body: JSON.stringify({ tokens: [123] }),
    });
    const res = await secretScanPost(req);
    expect(res.status).toBe(400);
  });

  it("returns revoked: 0 without querying db when no valid ob_live tokens are found", async () => {
    const sqlMock = vi.fn();
    neonMock.mockReturnValue(sqlMock);
    const req = new Request("https://example.com/api/v1/internal/secret-scan", {
      method: "POST",
      headers: {
        authorization: "Bearer scan-secret-token",
        "content-type": "application/json",
        "x-request-id": "scan-empty-1",
      },
      body: JSON.stringify({ tokens: ["not-a-key", "ob_live_bad"] }),
    });
    const res = await secretScanPost(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("request-id")).toBe("scan-empty-1");
    expect(await res.json()).toEqual({ revoked: 0 });
    expect(sqlMock).not.toHaveBeenCalled();
  });

  it("verifies SHA-256 hash before revoking and never echoes secrets", async () => {
    const badSecretToken = `ob_live_${OTHER_ID}_${"c".repeat(64)}`;
    const wrongStoredHash = createHash("sha256").update("different-secret").digest("hex");

    const sqlMock = vi
      .fn()
      // lookup for VALID_ID -> matches
      .mockResolvedValueOnce([{ id: VALID_ID, key_hash: VALID_TOKEN_HASH }])
      // update for VALID_ID -> revoked
      .mockResolvedValueOnce([{ id: VALID_ID }])
      // lookup for OTHER_ID -> hash mismatch
      .mockResolvedValueOnce([{ id: OTHER_ID, key_hash: wrongStoredHash }]);
    neonMock.mockReturnValue(sqlMock);

    const req = new Request("https://example.com/api/v1/internal/secret-scan", {
      method: "POST",
      headers: {
        authorization: "Bearer scan-secret-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({ tokens: [VALID_TOKEN, badSecretToken] }),
    });
    const res = await secretScanPost(req);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ revoked: 1 });
    expect(text).not.toContain(VALID_TOKEN);
    expect(text).not.toContain(badSecretToken);
    expect(text).not.toContain(VALID_ID);
    expect(text).not.toContain(OTHER_ID);
    expect(sqlMock).toHaveBeenCalledTimes(3);
  });
});
