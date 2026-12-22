import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as listKeys, POST as createKey } from "@/app/api/v1/keys/route";
import { DELETE as revokeKey } from "@/app/api/v1/keys/[id]/route";

/**
 * Deterministic seeded PRNG (mulberry32) so every Monte Carlo trial is
 * reproducible across runs and machines.
 */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)]!;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SECRET_RE = /ob_live_[a-f0-9]{32}_[a-f0-9]{64}/;
const ORIGIN = "https://books.openlumeo.com";
const KEYS_URL = `${ORIGIN}/api/v1/keys`;
const MAX_KEYS_PER_OWNER = 10;

let db: PGlite;
let currentOwner: string | null = "firm-a";
let forceRateLimit = false;
let forceDbError = false;

vi.mock("server-only", () => ({}));
vi.mock("@/lib/site", () => ({ siteUrl: new URL("https://books.openlumeo.com") }));
vi.mock("@/lib/auth/server", () => ({
  getAuth: () => ({
    getSession: async () =>
      currentOwner ? { data: { user: { id: currentOwner } } } : { data: null },
  }),
}));
vi.mock("@/lib/server/limiter", () => ({
  limitOr429: async () =>
    forceRateLimit
      ? Response.json({ error: "rate_limited", message: "Too many requests." }, { status: 429 })
      : null,
}));
vi.mock("@neondatabase/serverless", () => ({
  neon: () => async (parts: TemplateStringsArray, ...params: unknown[]) => {
    if (forceDbError) throw new Error("Simulated DB outage secret=ob_live_deadbeef");
    const sql = parts.reduce((text, part, i) => text + "$" + i + part);
    return (await db.query(sql, params)).rows;
  },
}));

afterEach(() => {
  vi.restoreAllMocks();
});

function assertRequestId(res: Response) {
  const rid = res.headers.get("request-id");
  const xrid = res.headers.get("x-request-id");
  expect(rid, "missing request-id header").toMatch(UUID_RE);
  expect(xrid, "x-request-id should match request-id").toBe(rid);
}

describe("API v1 keys deterministic Monte Carlo simulation", () => {
  it("passes 260 seeded lifecycle, security, and fault-injection trials", async () => {
    db = new PGlite();
    vi.stubEnv("DATABASE_URL", "postgres://monte-carlo-isolated");

    const logLines: string[] = [];
    const capture = (kind: string) => (...args: unknown[]) => {
      logLines.push(`${kind}:${JSON.stringify(args)}`);
    };
    vi.spyOn(console, "warn").mockImplementation(capture("warn"));
    vi.spyOn(console, "error").mockImplementation(capture("error"));
    vi.spyOn(console, "log").mockImplementation(capture("log"));

    const issuedSecrets = new Set<string>();
    const activeByOwner = new Map<string, Set<string>>();
    const revokedIds = new Set<string>();
    const owners = ["firm-a", "firm-b", "firm-c"] as const;
    for (const o of owners) activeByOwner.set(o, new Set());

    const rng = mulberry32(0x2026c0de);

    const nameCandidates: { label: string; send: boolean; value: unknown; expectedValid: boolean; hitsPgNulBug?: boolean }[] = [
      { label: "omitted", send: false, value: undefined, expectedValid: true },
      { label: "empty", send: true, value: "", expectedValid: false },
      { label: "spaces", send: true, value: "   \t\n  ", expectedValid: false },
      { label: "len1", send: true, value: "a", expectedValid: true },
      { label: "len64", send: true, value: "k".repeat(64), expectedValid: true },
      { label: "len65", send: true, value: "k".repeat(65), expectedValid: false },
      { label: "unicode", send: true, value: "Clôture € 日本語 🔑", expectedValid: true },
      { label: "control_chars_nul", send: true, value: "key\x00\x07\x1bname", expectedValid: false },
      { label: "control_chars_bell_esc", send: true, value: "key\x07\x1bname", expectedValid: false },
      { label: "xss", send: true, value: "<script>alert('xss')</script>", expectedValid: true },
      { label: "padded_valid", send: true, value: "  Close Q4  ", expectedValid: true },
      { label: "number", send: true, value: 42, expectedValid: false },
      { label: "null", send: true, value: null, expectedValid: false },
      { label: "boolean", send: true, value: true, expectedValid: false },
      { label: "array", send: true, value: ["a"], expectedValid: false },
      { label: "object", send: true, value: { nested: "a" }, expectedValid: false },
      { label: "sql_injection", send: true, value: "'; DROP TABLE api_v1_keys; --", expectedValid: true },
    ];

    const originCandidates: { header: string | null; valid: boolean }[] = [
      { header: ORIGIN, valid: true },
      { header: "https://evil.example", valid: false },
      { header: null, valid: false },
      { header: "not-a-valid-url", valid: false },
      { header: `${ORIGIN}/extra`, valid: false },
      { header: `${ORIGIN}/`, valid: false },
      { header: "http://books.openlumeo.com", valid: false },
    ];

    const contentTypeCandidates: { header: string | null; valid: boolean }[] = [
      { header: "application/json", valid: true },
      { header: "application/json; charset=utf-8", valid: true },
      { header: "text/plain", valid: false },
      { header: "multipart/form-data; boundary=abc", valid: false },
      { header: "application/xml", valid: false },
      { header: null, valid: false },
    ];

    const counts = {
      total: 0,
      post: 0,
      get: 0,
      delete: 0,
      created201: 0,
      ok200: 0,
      badRequest400: 0,
      unauth401: 0,
      forbidden403: 0,
      notFound404: 0,
      keyLimit409: 0,
      unsupported415: 0,
      invalidName422: 0,
      rateLimit429: 0,
      dbError503: 0,
      crossOwnerBlocked: 0,
    };

    try {
      await db.exec(await readFile(new URL("../migrations/005_api_v1.sql", import.meta.url), "utf8"));

      // Deterministic trial budget: 260 trials across POST, GET, DELETE
      const TRIALS = 260;
      for (let i = 0; i < TRIALS; i++) {
        counts.total++;
        const roll = rng();
        const op: "POST" | "GET" | "DELETE" = roll < 0.55 ? "POST" : roll < 0.78 ? "GET" : "DELETE";
        const owner = pick(rng, owners);
        const signedIn = rng() > 0.08;
        currentOwner = signedIn ? owner : null;
        forceRateLimit = rng() < 0.06;
        forceDbError = rng() < 0.06;

        if (op === "GET") {
          counts.get++;
          const res = await listKeys(new Request(KEYS_URL, { method: "GET" }));
          assertRequestId(res);
          const text = await res.text();
          for (const secret of issuedSecrets) {
            expect(text, "secret leaked in GET /api/v1/keys").not.toContain(secret);
          }

          let expected: number;
          if (forceRateLimit) expected = 429;
          else if (!signedIn) expected = 401;
          else if (forceDbError) expected = 503;
          else expected = 200;

          expect(res.status, `trial ${i} GET status`).toBe(expected);
          if (res.status === 200) {
            counts.ok200++;
            const parsed = JSON.parse(text) as { keys: { id: string }[] };
            expect(parsed.keys.length).toBe(activeByOwner.get(owner)!.size);
          } else if (res.status === 401) counts.unauth401++;
          else if (res.status === 429) counts.rateLimit429++;
          else if (res.status === 503) counts.dbError503++;
        } else if (op === "POST") {
          counts.post++;
          const originSpec = rng() < 0.68 ? originCandidates[0]! : pick(rng, originCandidates.slice(1));
          const ctSpec = rng() < 0.72 ? pick(rng, contentTypeCandidates.slice(0, 2)) : pick(rng, contentTypeCandidates.slice(2));
          const sendExtraField = rng() < 0.06;
          const sendMalformedJson = !sendExtraField && rng() < 0.05;
          const validNames = nameCandidates.filter((n) => n.expectedValid);
          const invalidNames = nameCandidates.filter((n) => !n.expectedValid);
          const nameSpec = rng() < 0.72 ? pick(rng, validNames) : pick(rng, invalidNames);

          const headers: Record<string, string> = {};
          if (originSpec.header !== null) headers.origin = originSpec.header;
          if (ctSpec.header !== null) headers["content-type"] = ctSpec.header;

          let body: string;
          if (sendMalformedJson) {
            body = "{not-json";
          } else if (sendExtraField) {
            body = JSON.stringify({ name: "Extra", unexpected: true });
          } else if (!nameSpec.send) {
            body = JSON.stringify({});
          } else {
            body = JSON.stringify({ name: nameSpec.value });
          }

          const res = await createKey(new Request(KEYS_URL, { method: "POST", headers, body }));
          assertRequestId(res);
          const payload = (await res.json()) as Record<string, unknown>;

          let expected: number;
          if (!originSpec.valid) expected = 403;
          else if (forceRateLimit) expected = 429;
          else if (!ctSpec.valid) expected = 415;
          else if (sendMalformedJson || sendExtraField) expected = 400;
          else if (!nameSpec.expectedValid) expected = 422;
          else if (!signedIn) expected = 401;
          else if (forceDbError) expected = 503;
          else if (activeByOwner.get(owner)!.size >= MAX_KEYS_PER_OWNER) expected = 409;
          else expected = 201;

          expect(res.status, `trial ${i} POST status (name=${nameSpec.label}, origin=${originSpec.header}, ct=${ctSpec.header})`).toBe(expected);

          if (res.status === 201) {
            counts.created201++;
            const id = String(payload.id);
            const key = String(payload.key);
            expect(id).toMatch(/^[a-f0-9]{32}$/);
            expect(key).toMatch(SECRET_RE);
            expect(issuedSecrets.has(key)).toBe(false);
            issuedSecrets.add(key);
            activeByOwner.get(owner)!.add(id);
          } else if (res.status === 400) counts.badRequest400++;
          else if (res.status === 401) counts.unauth401++;
          else if (res.status === 403) counts.forbidden403++;
          else if (res.status === 409) counts.keyLimit409++;
          else if (res.status === 415) counts.unsupported415++;
          else if (res.status === 422) counts.invalidName422++;
          else if (res.status === 429) counts.rateLimit429++;
          else if (res.status === 503) counts.dbError503++;
        } else {
          counts.delete++;
          const originSpec = rng() < 0.75 ? originCandidates[0]! : pick(rng, originCandidates.slice(1));
          const idMode = rng();
          let targetId: string;
          let isOwnActive = false;
          let isCrossOwner = false;

          const ownActive = Array.from(activeByOwner.get(owner)!);
          const otherActive = owners
            .filter((o) => o !== owner)
            .flatMap((o) => Array.from(activeByOwner.get(o)!));
          const revokedList = Array.from(revokedIds);

          if (idMode < 0.35 && ownActive.length > 0) {
            targetId = pick(rng, ownActive);
            isOwnActive = true;
          } else if (idMode < 0.6 && otherActive.length > 0) {
            targetId = pick(rng, otherActive);
            isCrossOwner = true;
          } else if (idMode < 0.72 && revokedList.length > 0) {
            targetId = pick(rng, revokedList);
          } else if (idMode < 0.85) {
            targetId = "f".repeat(32); // valid format, nonexistent
          } else {
            targetId = pick(rng, ["short", "A".repeat(32), "1234;drop", "../keys", ""]);
          }

          const idFormatValid = /^[a-f0-9]{32}$/.test(targetId);
          const headers: Record<string, string> = {};
          if (originSpec.header !== null) headers.origin = originSpec.header;

          const res = await revokeKey(
            new Request(`${KEYS_URL}/${encodeURIComponent(targetId)}`, { method: "DELETE", headers }),
            { params: Promise.resolve({ id: targetId }) },
          );
          assertRequestId(res);

          let expected: number;
          if (!originSpec.valid) expected = 403;
          else if (!idFormatValid) expected = 404;
          else if (forceRateLimit) expected = 429;
          else if (!signedIn) expected = 401;
          else if (forceDbError) expected = 503;
          else if (isOwnActive) expected = 200;
          else expected = 404;

          expect(res.status, `trial ${i} DELETE status (id=${targetId})`).toBe(expected);

          if (res.status === 200) {
            counts.ok200++;
            activeByOwner.get(owner)!.delete(targetId);
            revokedIds.add(targetId);
          } else if (res.status === 401) counts.unauth401++;
          else if (res.status === 403) counts.forbidden403++;
          else if (res.status === 404) {
            counts.notFound404++;
            if (isCrossOwner) counts.crossOwnerBlocked++;
          } else if (res.status === 429) counts.rateLimit429++;
          else if (res.status === 503) counts.dbError503++;
        }
      }

      // Deterministic check: explicitly drive one owner to key_limit (409)
      forceRateLimit = false;
      forceDbError = false;
      currentOwner = "firm-limit-test";
      const limitActive = new Set<string>();
      for (let k = 0; k < MAX_KEYS_PER_OWNER; k++) {
        const res = await createKey(
          new Request(KEYS_URL, {
            method: "POST",
            headers: { origin: ORIGIN, "content-type": "application/json" },
            body: JSON.stringify({ name: `Limit key ${k}` }),
          }),
        );
        assertRequestId(res);
        expect(res.status).toBe(201);
        const body = (await res.json()) as { id: string; key: string };
        issuedSecrets.add(body.key);
        limitActive.add(body.id);
      }
      const overflowRes = await createKey(
        new Request(KEYS_URL, {
          method: "POST",
          headers: { origin: ORIGIN, "content-type": "application/json" },
          body: JSON.stringify({ name: "Overflow key" }),
        }),
      );
      assertRequestId(overflowRes);
      expect(overflowRes.status).toBe(409);
      expect((await overflowRes.json()).error).toBe("key_limit");
      counts.keyLimit409++;

      // Ensure NO secret ever appeared in console logs
      const allLogs = logLines.join("\n");
      expect(allLogs).not.toMatch(SECRET_RE);
      for (const secret of issuedSecrets) {
        expect(allLogs, "secret leaked in console logs").not.toContain(secret);
      }

      // Ensure NO secret was stored plaintext in DB
      const dbDump = JSON.stringify((await db.query("select * from public.api_v1_keys")).rows);
      expect(dbDump).not.toMatch(SECRET_RE);
      for (const secret of issuedSecrets) {
        expect(dbDump, "secret stored plaintext in DB").not.toContain(secret);
      }

      // Report exact Monte Carlo summary to test stdout for inspection
      process.stdout.write(`API_V1_MONTE_CARLO_SUMMARY=${JSON.stringify({ ...counts, uniqueSecretsIssued: issuedSecrets.size, logEntries: logLines.length })}\n`);
      expect(counts.created201).toBeGreaterThan(0);
      expect(counts.crossOwnerBlocked).toBeGreaterThan(0);
      expect(counts.keyLimit409).toBeGreaterThan(0);
      expect(counts.notFound404).toBeGreaterThan(0);
      expect(counts.forbidden403).toBeGreaterThan(0);
      expect(counts.unsupported415).toBeGreaterThan(0);
      expect(counts.invalidName422).toBeGreaterThan(0);
      expect(counts.unauth401).toBeGreaterThan(0);
      expect(counts.rateLimit429).toBeGreaterThan(0);
      expect(counts.dbError503).toBeGreaterThan(0);
    } finally {
      forceRateLimit = false;
      forceDbError = false;
      currentOwner = "firm-a";
      vi.unstubAllEnvs();
      await db.close();
    }
  }, 60_000);
});
