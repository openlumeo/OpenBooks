import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EvidenceTab } from "@/components/workspace/run-card/evidence-tab";
import { ReadingProgress } from "@/components/workspace/run-card/model-reading";
import { StageTrail } from "@/components/workspace/run-card/stage-trail";
import type { Evidence, FileRun, ReleasedDoc } from "@/lib/types";

const fileRun = (overrides: Partial<FileRun>) =>
  ({ index: 0, name: "a.pdf", size: 1, stages: [], state: "queued", params: {}, ...overrides }) as unknown as FileRun;

const hintOf = (markup: string, stageId: string): string => {
  const id = new RegExp(`aria-describedby="([^"]+-${stageId})"`).exec(markup)?.[1];
  if (!id) throw new Error(`no aria-describedby for ${stageId}`);
  const match = new RegExp(`id="${id}"[^>]*>([^<]*)<`).exec(markup);
  return match?.[1] ?? "";
};

describe("StageTrail accessibility and copy", () => {
  it("links each stage to a screen-reader hint that matches the stage hint", () => {
    const markup = renderToStaticMarkup(createElement(StageTrail, { file: fileRun({ state: "queued" }) }));
    expect(hintOf(markup, "detect")).toBe(
      "Format and layout version. Unknown layouts are refused, never guessed.",
    );
  });

  it("reads each stage state without a leading colon", () => {
    const markup = renderToStaticMarkup(
      createElement(StageTrail, { file: fileRun({ state: "done", stages: ["detect", "parse", "normalise", "balance"] }) }),
    );
    expect(markup).toContain('<span class="sr-only"> passed</span>');
    expect(markup).not.toContain(": passed");
  });

  it("states that a finished file without a result has no result", () => {
    const markup = renderToStaticMarkup(createElement(StageTrail, { file: fileRun({ state: "done", stages: [] }) }));
    expect(markup).toContain("This file finished without a result.");
  });
});

const evidence: Record<string, Evidence> = {
  "r1.total": { page: 1, bbox: [10, 20, 110, 60], row: 2, raw_text: "100.00", method: "pdf_text", confidence: 0.99 },
};

const doc = (ev: Record<string, Evidence>) =>
  ({ file: { sha256: "abcdef0123456789" }, evidence: ev }) as unknown as ReleasedDoc;

describe("EvidenceTab accessibility", () => {
  it("marks the selected field with aria-current instead of aria-selected on the row", () => {
    const markup = renderToStaticMarkup(
      createElement(EvidenceTab, { doc: doc(evidence), record: "r1", onRecord: () => {} }),
    );
    expect(markup).toContain('aria-current="true"');
    expect(markup).not.toContain("aria-selected");
  });

  it("uses a class for the field button instead of an inline all: unset reset", () => {
    const markup = renderToStaticMarkup(
      createElement(EvidenceTab, { doc: doc(evidence), record: "r1", onRecord: () => {} }),
    );
    expect(markup).toContain('class="evidence-field-button"');
  });

  it("shows an explicit empty state when the record has no fields", () => {
    const markup = renderToStaticMarkup(
      createElement(EvidenceTab, { doc: doc({}), record: "", onRecord: () => {} }),
    );
    expect(markup).toContain("No evidence recorded for this record.");
  });

  it("hides the bounding-box SVG from assistive technology", () => {
    const markup = renderToStaticMarkup(
      createElement(EvidenceTab, { doc: doc(evidence), record: "r1", onRecord: () => {} }),
    );
    expect(markup).toMatch(/<svg[^>]*aria-hidden="true"/);
  });
});

describe("ReadingProgress", () => {
  it("shows a Cancel button while a model reading is running", () => {
    const markup = renderToStaticMarkup(createElement(ReadingProgress, { onCancel: () => {} }));
    expect(markup).toContain(">Cancel reading</button>");
    expect(markup).toContain('role="status"');
  });
});
