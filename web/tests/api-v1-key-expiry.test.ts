import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as rotate } from "@/app/api/v1/keys/[id]/rotate/route";
import { bearerIdentity, newApiKey } from "@/lib/server/api-v1";

let db: PGlite;
const origin = "https://books.example";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/server", () => ({
  getAuth: () => ({ getSession: async () => ({ data: { user: { id: "owner-a" } } }) }),
}));
vi.mock("@/lib/server/limiter", () => ({ limitOr429: async () => null }));
vi.mock("@neondatabase/serverless", () => ({
  neon: () => async (parts: TemplateStringsArray, ...params: unknown[]) => {
    const sql = parts.reduce((text, part, i) => text + "$" + i + part);
    return (await db.query(sql, params)).rows;
  },
}));

async function seedKey(expiresAt: string | null): Promise<{ id: string; token: string; hash: string; prefix: string }> {
  const key = newApiKey();
  await db.query(
    "insert into public.api_v1_keys (id, owner_id, name, key_hash, prefix, expires_at) values ($1, 'owner-a', 'Seed', $2, $3, $4::timestamptz)",
    [key.id, key.hash, key.prefix, expiresAt],
  );
  return key;
}

function bearer(token: string): Request {
  return new Request(`${origin}/api/v1/runs`, { headers: { authorization: `Bearer ${token}` } });
}

function rotateRequest(id: string): Request {
  return new Request(`${origin}/api/v1/keys/${id}/rotate`, { method: "POST", headers: { origin } });
}

async function expiresAtOf(id: string): Promise<string | null> {
  const rows = (await db.query<{ expires_at: string | null }>("select expires_at::text from public.api_v1_keys where id = $1", [id])).rows;
  return rows[0]?.expires_at ?? null;
}

beforeAll(async () => {
  db = new PGlite();
  vi.stubEnv("DATABASE_URL", "postgres://isolated");
  await db.exec(await readFile(new URL("../migrations/005_api_v1.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../migrations/006_api_v1_phase1_phase2.sql", import.meta.url), "utf8"));
}, 60_000);

beforeEach(async () => {
  await db.exec(`
    drop trigger if exists refuse_api_v1_key_insert on public.api_v1_keys;
    drop function if exists refuse_insert();
    delete from public.api_v1_keys;
  `);
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await db.close();
});

describe("bearer key expiry", () => {
  it("rejects a key whose grace period has ended", async () => {
    const key = await seedKey("2000-01-01T00:00:00Z");
    expect(await bearerIdentity(bearer(key.token))).toBeNull();
  });

  it("accepts a key inside its grace period and returns its scopes", async () => {
    const key = await seedKey("2999-01-01T00:00:00Z");
    expect(await bearerIdentity(bearer(key.token))).toEqual({
      ownerId: "owner-a",
      keyId: key.id,
      scopes: ["runs:write", "usage:read"],
    });
  });

  it("accepts a key that has no expiry", async () => {
    const key = await seedKey(null);
    expect(await bearerIdentity(bearer(key.token))).toMatchObject({ ownerId: "owner-a", keyId: key.id });
  });
});

describe("key rotation", () => {
  it("expires the old key and issues a replacement that authenticates", async () => {
    const old = await seedKey(null);
    const response = await rotate(rotateRequest(old.id), { params: Promise.resolve({ id: old.id }) });
    expect(response.status).toBe(201);
    const body = (await response.json()) as { id: string; key: string; previous_key_id: string };
    expect(body.previous_key_id).toBe(old.id);
    expect(await expiresAtOf(old.id)).not.toBeNull();
    expect(await bearerIdentity(bearer(body.key))).toMatchObject({ ownerId: "owner-a", keyId: body.id });
    expect(await bearerIdentity(bearer(old.token))).toMatchObject({ keyId: old.id });
  });

  it("does not extend a key whose grace period has already ended", async () => {
    const old = await seedKey("2000-01-01T00:00:00Z");
    const before = await expiresAtOf(old.id);
    const response = await rotate(rotateRequest(old.id), { params: Promise.resolve({ id: old.id }) });
    expect(response.status).toBe(404);
    expect(await expiresAtOf(old.id)).toBe(before);
    expect((await db.query("select id from public.api_v1_keys")).rows).toHaveLength(1);
  });

  it("leaves the old key untouched when the replacement insert fails", async () => {
    const old = await seedKey(null);
    await db.exec(`
      create function refuse_insert() returns trigger language plpgsql as $$ begin raise exception 'insert refused'; end $$;
      create trigger refuse_api_v1_key_insert before insert on public.api_v1_keys for each row execute function refuse_insert();
    `);
    const response = await rotate(rotateRequest(old.id), { params: Promise.resolve({ id: old.id }) });
    expect(response.status).toBe(503);
    expect(await expiresAtOf(old.id)).toBeNull();
    expect(await bearerIdentity(bearer(old.token))).toMatchObject({ keyId: old.id });
  });
});
