import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), "utf8");

describe("evidence field button focus", () => {
  it("keeps a visible focus outline on the field button class", () => {
    const css = read("../app/styles/app.css");
    expect(css).toMatch(/\.evidence-field-button:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--accent\)/);
  });

  it("does not strip the button outline with an inline all: unset", () => {
    const source = read("../components/workspace/run-card/evidence-tab.tsx");
    expect(source).not.toContain('all: "unset"');
  });
});
