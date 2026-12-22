import { describe, expect, it } from "vitest";
import {
  LOW_CONFIDENCE_THRESHOLD,
  buildCoordinateFrame,
  evidenceFlags,
  listEvidenceRecords,
  pagesWithBoxes,
  recordIdForKey,
} from "@/components/workspace/run-card/evidence-tab";
import type { Evidence } from "@/lib/types";

const ev = (overrides: Partial<Evidence> = {}): Evidence => ({
  page: 1,
  bbox: [10, 20, 110, 60],
  row: 2,
  raw_text: "100.00",
  method: "pdf_text",
  ...overrides,
});

describe("evidenceFlags", () => {
  it("flags low confidence strictly below the threshold without inventing missing scores", () => {
    expect(evidenceFlags(ev({ confidence: LOW_CONFIDENCE_THRESHOLD - 0.01 }))).toEqual(["low_confidence"]);
    expect(evidenceFlags(ev({ confidence: LOW_CONFIDENCE_THRESHOLD }))).toEqual([]);
    expect(evidenceFlags(ev({ confidence: undefined }))).toEqual([]);
  });

  it("flags missing provenance only when page, row, and bbox are all absent", () => {
    expect(evidenceFlags(ev({ page: null, row: null, bbox: null }))).toEqual(["missing_provenance"]);
    expect(evidenceFlags(ev({ page: 1, row: null, bbox: null }))).toEqual([]);
    expect(evidenceFlags(ev({ page: null, row: 4, bbox: null }))).toEqual([]);
    expect(evidenceFlags(ev({ page: null, row: null, bbox: [0, 0, 10, 10] }))).toEqual([]);
  });

  it("reports both flags when confidence is low and provenance is missing", () => {
    expect(evidenceFlags(ev({ page: null, row: null, bbox: null, confidence: 0.42 }))).toEqual([
      "low_confidence",
      "missing_provenance",
    ]);
  });
});

describe("listEvidenceRecords", () => {
  it("sorts batch records before other records and handles keys without a dot", () => {
    expect(recordIdForKey("tx-2.amount")).toBe("tx-2");
    expect(recordIdForKey("batch-1")).toBe("batch-1");
    expect(
      listEvidenceRecords({
        "tx-2.amount": ev(),
        "batch-2.opening": ev(),
        "tx-1.date": ev(),
        "batch-1.closing": ev(),
      }),
    ).toEqual(["batch-1", "batch-2", "tx-1", "tx-2"]);
  });
});

describe("buildCoordinateFrame & pagesWithBoxes", () => {
  it("lists only sorted pages that contain finite bounding boxes", () => {
    expect(
      pagesWithBoxes({
        "a.x": ev({ page: 2, bbox: [0, 0, 10, 10] }),
        "b.x": ev({ page: 1, bbox: [0, 0, 10, 10] }),
        "c.x": ev({ page: 3, bbox: null }),
        "d.x": ev({ page: null, bbox: [0, 0, 10, 10] }),
      }),
    ).toEqual([1, 2]);
  });

  it("scopes boxes strictly to the requested page and computes proportional extents", () => {
    const frame = buildCoordinateFrame(
      {
        "batch-1.opening": ev({ page: 1, bbox: [20, 40, 200, 100], confidence: 0.65 }),
        "tx-1.amount": ev({ page: 1, bbox: [500, 180, 400, 120], confidence: 0.95 }),
        "tx-2.amount": ev({ page: 2, bbox: [999, 999, 1200, 1200] }),
      },
      1,
    );

    expect(frame.page).toBe(1);
    expect(frame.width).toBe(500);
    expect(frame.height).toBe(180);
    expect(frame.boxes).toHaveLength(2);

    expect(frame.boxes[0]).toMatchObject({
      key: "batch-1.opening",
      record: "batch-1",
      field: "opening",
      x: 20,
      y: 40,
      w: 180,
      h: 60,
      lowConfidence: true,
    });
    expect(frame.boxes[1]).toMatchObject({
      key: "tx-1.amount",
      record: "tx-1",
      field: "amount",
      x: 400,
      y: 120,
      w: 100,
      h: 60,
      lowConfidence: false,
    });
  });

  it("returns safe non-zero frame dimensions when no boxes exist on the page", () => {
    const frame = buildCoordinateFrame({ "tx-1.date": ev({ page: 1, bbox: null }) }, 1);
    expect(frame.boxes).toEqual([]);
    expect(frame.width).toBe(1);
    expect(frame.height).toBe(1);
  });
});
