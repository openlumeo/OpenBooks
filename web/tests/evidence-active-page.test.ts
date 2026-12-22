import { describe, expect, it } from "vitest";
import { buildCoordinateFrame, pageOptionsFor, resolveActivePage } from "@/components/workspace/run-card/evidence-tab";
import type { Evidence } from "@/lib/types";

const ev = (overrides: Partial<Evidence> = {}): Evidence => ({
  page: 1,
  bbox: [10, 20, 110, 60],
  row: 2,
  raw_text: "100.00",
  method: "pdf_text",
  ...overrides,
});

describe("resolveActivePage", () => {
  it("uses the selected field's page when it has no valid bbox, not the first page with boxes", () => {
    const activePage = resolveActivePage({
      overridePage: null,
      selectedPage: 3,
      hasSelection: true,
      boxPages: [1, 2],
    });
    expect(activePage).toBe(3);
  });

  it("returns null when the selected field has no page, instead of drawing the first box page", () => {
    const activePage = resolveActivePage({
      overridePage: null,
      selectedPage: null,
      hasSelection: true,
      boxPages: [1, 2],
    });
    expect(activePage).toBeNull();
  });

  it("falls back to the first page with boxes only when nothing is selected", () => {
    const activePage = resolveActivePage({
      overridePage: null,
      selectedPage: undefined,
      hasSelection: false,
      boxPages: [2, 4],
    });
    expect(activePage).toBe(2);
  });

  it("honours a user page override that has boxes", () => {
    const activePage = resolveActivePage({
      overridePage: 4,
      selectedPage: 1,
      hasSelection: true,
      boxPages: [2, 4],
    });
    expect(activePage).toBe(4);
  });

  it("ignores a user page override that has no boxes", () => {
    const activePage = resolveActivePage({
      overridePage: 9,
      selectedPage: 1,
      hasSelection: true,
      boxPages: [2, 4],
    });
    expect(activePage).toBe(1);
  });

  it("builds the drawn frame on the same page it reports", () => {
    const evidence: Record<string, Evidence> = {
      "r1.a": ev({ page: 1 }),
      "r1.b": ev({ page: 2 }),
      "r1.c": ev({ page: 3, bbox: null }),
    };
    const boxPages = [1, 2];
    const activePage = resolveActivePage({
      overridePage: null,
      selectedPage: evidence["r1.c"]!.page,
      hasSelection: true,
      boxPages,
    });
    const frame = buildCoordinateFrame(evidence, activePage);
    expect(frame.page).toBe(3);
    expect(frame.boxes).toEqual([]);
  });
});

describe("pageOptionsFor", () => {
  it("adds the active page to the options when it has no boxes of its own", () => {
    expect(pageOptionsFor([1, 2], 3)).toEqual([1, 2, 3]);
  });

  it("keeps the box pages unchanged when the active page already has boxes", () => {
    expect(pageOptionsFor([1, 2], 2)).toEqual([1, 2]);
  });

  it("keeps the box pages unchanged when there is no active page", () => {
    expect(pageOptionsFor([1, 2], null)).toEqual([1, 2]);
  });
});
