import { describe, expect, it } from "vitest";
import { keysAfterCreate } from "@/app/app/settings/api/key-list";

type Item = { id: string; name: string };

const existing: Item = { id: "k1", name: "Existing" };
const created: Item = { id: "k2", name: "Created" };

describe("keysAfterCreate", () => {
  it("does not mark the key list as loaded when the initial load failed", () => {
    const next = keysAfterCreate({ keys: [], keysLoaded: false }, created);
    expect(next.keysLoaded).toBe(false);
  });

  it("does not show the created key as a list when the initial load failed", () => {
    const next = keysAfterCreate({ keys: [], keysLoaded: false }, created);
    expect(next.keys).toEqual([]);
  });

  it("keeps previously loaded keys unchanged as loaded when the initial load failed", () => {
    const next = keysAfterCreate({ keys: [existing], keysLoaded: false }, created);
    expect(next).toEqual({ keys: [existing], keysLoaded: false });
  });

  it("prepends the created key to a loaded list and stays loaded", () => {
    const next = keysAfterCreate({ keys: [existing], keysLoaded: true }, created);
    expect(next).toEqual({ keys: [created, existing], keysLoaded: true });
  });

  it("does not list a key twice when the created id is already present", () => {
    const next = keysAfterCreate({ keys: [created, existing], keysLoaded: true }, created);
    expect(next.keys.map((k) => k.id)).toEqual(["k2", "k1"]);
  });
});
