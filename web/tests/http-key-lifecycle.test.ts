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
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await db.close();
  }
}, 30_000);
