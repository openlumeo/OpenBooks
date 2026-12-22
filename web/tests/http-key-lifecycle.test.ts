import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { expect, it, vi } from "vitest";
import { POST as create, GET as list } from "@/app/api/v1/keys/route";
import { DELETE as revoke } from "@/app/api/v1/keys/[id]/route";
import { GET as billing } from "@/app/api/v1/billing/route";
import { GET as usage } from "@/app/api/v1/usage/route";
import { POST as run } from "@/app/api/v1/runs/route";

let db: PGlite;
let owner = "firm-a";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/server", () => ({
  getAuth: () => ({ getSession: async () => ({ data: { user: { id: owner } } }) }),
}));
vi.mock("@/lib/server/limiter", () => ({ limitOr429: async () => null }));
vi.mock("@neondatabase/serverless", () => ({
  neon: () => async (parts: TemplateStringsArray, ...params: unknown[]) => {
    const sql = parts.reduce((text, part, i) => text + "$" + i + part);
    return (await db.query(sql, params)).rows;
  },
}));

it("isolates owners and meters an authenticated statement through revocation", async () => {
  db = new PGlite();
  vi.stubEnv("DATABASE_URL", "postgres://isolated");
  const upstream = vi.fn(async (_url: string, _options: RequestInit) => Response.json({ status: "ok" }));
  vi.stubGlobal("fetch", upstream);
  try {
    await db.exec(await readFile(new URL("../migrations/005_api_v1.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../migrations/006_api_v1_phase1_phase2.sql", import.meta.url), "utf8"));
    const origin = "https://books.openlumeo.com";
    const url = origin + "/api/v1/keys";
    expect((await create(new Request(url, { method: "POST", headers: { origin: "https://other.example" } }))).status).toBe(403);
    const created = await create(new Request(url, {
      method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ name: "Close" }),
    }));
    expect(created.status).toBe(201);
    const { id, key } = await created.json();
    const headers = { authorization: "Bearer " + key };
    const get = (path: string) => new Request(origin + "/api/v1/" + path, { headers });
    expect(await (await list(new Request(url))).text()).not.toContain(key);
    expect(JSON.stringify((await db.query("select * from api_v1_keys")).rows)).not.toContain(key);
    const remove = () => revoke(new Request(url + "/" + id, { method: "DELETE", headers: { origin } }), { params: Promise.resolve({ id }) });
    owner = "firm-b";
    expect((await remove()).status).toBe(404);
    expect(await (await list(new Request(url))).json()).toEqual({ keys: [] });
    const body = new FormData();
    body.append("files", new Blob(["Date,Amount\n2026-01-01,25"]), "sample.csv");
    const upload = new Request(origin + "/api/v1/runs", { method: "POST", headers, body });
    upload.headers.set("content-length", String((await upload.clone().arrayBuffer()).byteLength));
    expect((await run(upload)).status).toBe(200);
    expect(new Headers(upstream.mock.calls[0]?.[1].headers).has("authorization")).toBe(false);
    expect(await (await billing(get("billing"))).json()).toMatchObject({ calls: 1, charges: 0 });
    expect(await (await usage(new Request(origin + "/api/v1/usage"))).json()).toMatchObject({ calls: 0 });
    owner = "firm-a";
    expect((await remove()).status).toBe(200);
    expect((await usage(get("usage"))).status).toBe(401);
    const reserve = (n: number) => db.query<{ allowed: boolean }>(
      "select public.reserve_api_v1_call('quota-test', '2026-12-01', 1, $1) as allowed",
      [String(n).padStart(32, "0")],
    );
    expect((await reserve(1)).rows[0]?.allowed).toBe(true);
    expect((await reserve(2)).rows[0]?.allowed).toBe(false);

    const keyHash = "c".repeat(64);
    const fingerprint = "d".repeat(64);
    const reserveIdempotency = (ownerId: string, bodyFingerprint: string, reservationId: string) => db.query<{ result: string }>(
      "select public.reserve_api_v1_idempotency($1, $2, $3, $4) as result",
      [ownerId, keyHash, bodyFingerprint, reservationId],
    );
    expect((await reserveIdempotency("firm-a", fingerprint, "1".repeat(32))).rows[0]?.result).toBe("reserved");
    expect((await reserveIdempotency("firm-a", fingerprint, "2".repeat(32))).rows[0]?.result).toBe("pending");
    expect((await reserveIdempotency("firm-a", "e".repeat(64), "3".repeat(32))).rows[0]?.result).toBe("conflict");
    expect((await reserveIdempotency("firm-b", fingerprint, "4".repeat(32))).rows[0]?.result).toBe("reserved");
    await db.query("select public.accept_api_v1_idempotency($1, $2, $3, $4)", ["firm-a", keyHash, fingerprint, "1".repeat(32)]);
    expect((await reserveIdempotency("firm-a", fingerprint, "5".repeat(32))).rows[0]?.result).toBe("accepted");
    await db.query("update public.api_v1_idempotency set expires_at = now() - interval '1 second' where owner_id = 'firm-b'");
    expect((await reserveIdempotency("firm-b", fingerprint, "6".repeat(32))).rows[0]?.result).toBe("reserved");
    await db.query("select public.release_api_v1_idempotency($1, $2, $3)", ["firm-b", keyHash, "4".repeat(32)]);
    expect((await db.query<{ status: string }>("select status from public.api_v1_idempotency where owner_id = 'firm-b'")).rows[0]?.status).toBe("pending");
    await db.query(`
      insert into public.api_v1_idempotency (owner_id, key_hash, fingerprint, reservation_id, status, expires_at)
      select 'expired-unrelated', md5(n::text) || md5('key' || n::text), md5('body' || n::text) || md5('body2' || n::text),
        md5('reservation' || n::text), 'accepted', now() - interval '1 second'
      from generate_series(1, 125) n
    `);
    expect((await reserveIdempotency("cleanup-trigger", "f".repeat(64), "7".repeat(32))).rows[0]?.result).toBe("reserved");
    expect((await db.query<{ count: number }>("select count(*)::int as count from public.api_v1_idempotency where owner_id = 'expired-unrelated' and expires_at <= now()")).rows[0]?.count).toBe(25);
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await db.close();
  }
}, 30_000);
