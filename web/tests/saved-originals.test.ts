import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchOriginal, fmtExpiry, loadSavedOriginals } from "@/lib/workspace/saved-originals";

const ID = "a".repeat(32);
const ITEM = { id: ID, name: "report.pdf", size: 7, expires_at: "2030-01-01T00:00:00+00:00" };

function respond(response: Response) {
  const mock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", mock);
  return mock;
}

afterEach(() => vi.unstubAllGlobals());

describe("saved originals", () => {
  it("returns well-formed items and drops anything with a non-opaque id", async () => {
    respond(Response.json({ items: [ITEM, { ...ITEM, id: "../secret" }, null] }));
    expect(await loadSavedOriginals()).toEqual({ state: "ready", items: [ITEM] });
  });

  it("reports empty, signed-out, unavailable and failed states", async () => {
    respond(Response.json({ items: [] }));
    expect(await loadSavedOriginals()).toEqual({ state: "ready", items: [] });
    for (const [status, state] of [[401, "signed-out"], [503, "unavailable"], [429, "failed"], [502, "failed"]] as const) {
      respond(new Response("{}", { status }));
      expect((await loadSavedOriginals()).state).toBe(state);
    }
    respond(Response.json({ nope: true }));
    expect((await loadSavedOriginals()).state).toBe("failed");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    expect((await loadSavedOriginals()).state).toBe("failed");
  });

  it("downloads by opaque id and explains failures", async () => {
    const mock = respond(new Response("original"));
    expect(await (await fetchOriginal(ID)).text()).toBe("original");
    expect(mock.mock.calls[0]?.[0]).toBe(`/api/retained-originals/${ID}`);
    respond(new Response("", { status: 404 }));
    await expect(fetchOriginal(ID)).rejects.toThrow("no longer available");
    const unused = respond(new Response("never"));
    await expect(fetchOriginal("not-an-id")).rejects.toThrow("download failed");
    expect(unused).not.toHaveBeenCalled();
  });

  it("shows expiry and tolerates a bad timestamp", () => {
    expect(fmtExpiry(ITEM.expires_at)).toMatch(/^Expires .*2030/);
    expect(fmtExpiry("soon")).toBe("Expiry unknown");
  });
});
